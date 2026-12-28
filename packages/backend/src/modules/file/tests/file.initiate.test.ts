import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ok } from "neverthrow";
import { fileInventory, fileNotFound, organizationActor, userActor } from "../../../test/jobs.file";
import type { ServerResultAsync } from "../../base/base.dto";
import { defaultFileGrants } from "../file.grants";
import { LocalFileObjectStore } from "../file.local-store";
import { FILE_S3_MOCK_MOUNT } from "../file.object-store";
import type { FileRepository, FileRow } from "../file.repository";
import { FileService, type FileServiceConfig } from "../file.service";

function memoryFileRepository() {
  const inventory = fileInventory({ key: "key" });
  const { rows } = inventory;
  const repo = {
    ...inventory,
    all: () => [...rows.values()],
    async updateStatusById(
      id: string,
      data: { status: FileRow["status"]; etag?: string | null; uploadedAt?: Date | null }
    ): ServerResultAsync<FileRow> {
      const row = rows.get(id);
      if (!row) return fileNotFound();
      const next = {
        ...row,
        status: data.status,
        etag: data.etag === undefined ? row.etag : data.etag,
        uploadedAt: data.uploadedAt === undefined ? row.uploadedAt : data.uploadedAt,
        updatedAt: new Date(),
      };
      rows.set(id, next);
      return ok(next);
    },
    async markFailedById(id: string): ServerResultAsync<FileRow> {
      return repo.updateStatusById(id, { status: "FAILED" });
    },
  };

  return repo;
}

let root: string;

afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

async function setup(fileTypes?: FileServiceConfig["fileTypes"]) {
  root = await mkdtemp(path.join(tmpdir(), "m5kdev-file-upload-"));
  const store = new LocalFileObjectStore({
    root,
    publicBaseUrl: "http://localhost:3000",
    defaultBucket: "app-bucket",
  });
  const files = memoryFileRepository();
  const service = new FileService(
    { file: files as unknown as FileRepository, fileS3: store },
    {},
    defaultFileGrants,
    {
      buckets: ["app-bucket"],
      fileTypes,
    }
  );
  return { store, files, service };
}

describe("FileService.initiate", () => {
  it("creates a PENDING org File and returns a PUT URL against the local S3 adapter", async () => {
    const { files, service } = await setup();

    const result = await service.initiate(
      { contentType: "image/png", originalName: "photo.png" },
      { actor: organizationActor(), user: { id: "user-1" } }
    );

    expect(result.isOk()).toBe(true);
    if (result.isErr()) return;
    expect(result.value.fileId).toEqual(expect.any(String));
    expect(result.value.bucket).toBe("app-bucket");
    expect(result.value.key).toMatch(/org\/org-1\/user\/user-1\/.+\.png$/);
    expect(result.value.url).toBe(
      `http://localhost:3000${FILE_S3_MOCK_MOUNT}/app-bucket/${result.value.key
        .split("/")
        .map(encodeURIComponent)
        .join("/")}`
    );
    expect(files.row(result.value.fileId)?.status).toBe("PENDING");
    expect(files.row(result.value.fileId)?.memberId).toBe("member-1");
    expect(files.row(result.value.fileId)?.organizationId).toBe("org-1");
  });

  it("rejects a MIME type that is not in fileTypes", async () => {
    const { service } = await setup();

    const result = await service.initiate(
      { contentType: "application/pdf", originalName: "doc.pdf" },
      { actor: organizationActor(), user: { id: "user-1" } }
    );

    expect(result.isErr()).toBe(true);
    if (result.isOk()) return;
    expect(result.error.code).toBe("BAD_REQUEST");
  });

  it("accepts a MIME type from FileServiceConfig.fileTypes", async () => {
    const { service } = await setup({
      document: { mimetypes: ["application/pdf"], extensions: ["pdf"] },
    });

    const result = await service.initiate(
      { contentType: "application/pdf", originalName: "doc.pdf" },
      { actor: organizationActor(), user: { id: "user-1" } }
    );

    expect(result.isOk()).toBe(true);
    if (result.isErr()) return;
    expect(result.value.fileId).toEqual(expect.any(String));
  });

  it("rejects a bucket that is not on the allowlist", async () => {
    const { service } = await setup();

    const result = await service.initiate(
      { contentType: "image/png", originalName: "photo.png", bucket: "other-bucket" },
      { actor: organizationActor(), user: { id: "user-1" } }
    );

    expect(result.isErr()).toBe(true);
    if (result.isOk()) return;
    expect(result.error.code).toBe("BAD_REQUEST");
  });

  it("creates a personal PENDING File for a UserActor", async () => {
    const { files, service } = await setup();

    const result = await service.initiate(
      { contentType: "image/jpeg", originalName: "me.jpg" },
      { actor: userActor(), user: { id: "user-1" } }
    );

    expect(result.isOk()).toBe(true);
    if (result.isErr()) return;
    expect(result.value.key).toMatch(/^user\/user-1\/.+\.jpg$/);
    const row = files.row(result.value.fileId);
    expect(row?.organizationId).toBeNull();
    expect(row?.memberId).toBeNull();
    expect(row?.userId).toBe("user-1");
    expect(row?.status).toBe("PENDING");
  });

  it("leaves a FAILED row when the PUT URL cannot be minted", async () => {
    const { store, files, service } = await setup();
    store.getS3UploadUrl = async () => store.error("INTERNAL_SERVER_ERROR", "presign failed");

    const result = await service.initiate(
      { contentType: "image/png", originalName: "photo.png" },
      { actor: organizationActor(), user: { id: "user-1" } }
    );

    expect(result.isErr()).toBe(true);
    expect(files.all().map((row) => row.status)).toEqual(["FAILED"]);
  });
});

describe("FileService.finalize", () => {
  async function initiate(service: FileService) {
    return (
      await service.initiate(
        { contentType: "image/png", originalName: "photo.png" },
        { actor: organizationActor(), user: { id: "user-1" } }
      )
    )._unsafeUnwrap();
  }

  async function upload(store: LocalFileObjectStore, initiated: { key: string; bucket: string }) {
    (
      await store.putS3Object(
        initiated.key,
        Buffer.from("png-bytes"),
        "image/png",
        initiated.bucket
      )
    )._unsafeUnwrap();
  }

  it("promotes PENDING to UPLOADED after the object exists", async () => {
    const { store, files, service } = await setup();
    const initiated = await initiate(service);

    await upload(store, initiated);

    const finalized = await service.finalize(
      { fileId: initiated.fileId },
      { actor: organizationActor(), user: { id: "user-1" } }
    );

    expect(finalized.isOk()).toBe(true);
    expect(files.row(initiated.fileId)?.status).toBe("UPLOADED");
  });

  it("succeeds again when the File is already UPLOADED", async () => {
    const { store, files, service } = await setup();
    const initiated = await initiate(service);
    await upload(store, initiated);
    (
      await service.finalize(
        { fileId: initiated.fileId },
        { actor: organizationActor(), user: { id: "user-1" } }
      )
    )._unsafeUnwrap();
    expect(files.row(initiated.fileId)?.status).toBe("UPLOADED");

    const again = await service.finalize(
      { fileId: initiated.fileId },
      { actor: organizationActor(), user: { id: "user-1" } }
    );
    expect(again.isOk()).toBe(true);
  });

  it("marks FAILED when the S3 object is missing", async () => {
    const { files, service } = await setup();
    const initiated = await initiate(service);

    const finalized = await service.finalize(
      { fileId: initiated.fileId },
      { actor: organizationActor(), user: { id: "user-1" } }
    );

    expect(finalized.isErr()).toBe(true);
    expect(files.row(initiated.fileId)?.status).toBe("FAILED");
  });

  it("denies a UserActor finalizing an Organization File", async () => {
    const { store, service } = await setup();
    const initiated = await initiate(service);
    await upload(store, initiated);

    const finalized = await service.finalize(
      { fileId: initiated.fileId },
      { actor: userActor(), user: { id: "user-1" } }
    );

    expect(finalized.isErr()).toBe(true);
    if (finalized.isOk()) return;
    expect(finalized.error.code).toBe("FORBIDDEN");
  });

  it("denies another org member with write: own from finalizing", async () => {
    const { store, service } = await setup();
    const initiated = await initiate(service);
    await upload(store, initiated);

    const otherMember = organizationActor({ userId: "user-2", memberId: "member-2" });
    const finalized = await service.finalize(
      { fileId: initiated.fileId },
      { actor: otherMember, user: { id: "user-2" } }
    );

    expect(finalized.isErr()).toBe(true);
    if (finalized.isOk()) return;
    expect(finalized.error.code).toBe("FORBIDDEN");
  });
});
