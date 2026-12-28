import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ok } from "neverthrow";
import { fileInventory, fileNotFound, organizationActor } from "../../../test/jobs.file";
import type { ServerResultAsync } from "../../base/base.dto";
import { defaultFileGrants } from "../file.grants";
import { LocalFileObjectStore } from "../file.local-store";
import type { FileRepository, FileRow } from "../file.repository";
import { FileService } from "../file.service";

function memoryFileRepository() {
  const inventory = fileInventory({
    userId: "user-1",
    memberId: "member-1",
    organizationId: "org-1",
    key: "stable-key.png",
    originalName: "old.png",
    originalExtension: "png",
    contentType: "image/png",
    sizeBytes: 12,
    status: "UPLOADED",
    uploadedAt: new Date(),
  });
  const { rows } = inventory;
  return {
    ...inventory,
    async updateOriginalNameAndMetadata(
      id: string,
      data: {
        originalName?: string;
        originalExtension?: string | null;
        metadata?: Record<string, unknown> | null;
      }
    ): ServerResultAsync<FileRow> {
      const row = rows.get(id);
      if (!row) return fileNotFound();
      const next = {
        ...row,
        originalName: data.originalName ?? row.originalName,
        originalExtension:
          data.originalExtension === undefined ? row.originalExtension : data.originalExtension,
        metadata: data.metadata === undefined ? row.metadata : data.metadata,
        updatedAt: new Date(),
      };
      rows.set(id, next);
      return ok(next);
    },
  };
}

describe("FileService.update", () => {
  let root: string;

  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
  });

  async function setup() {
    root = await mkdtemp(path.join(tmpdir(), "m5kdev-file-update-"));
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
      }
    );
    return { files, store, service };
  }

  it("updates originalName and metadata without changing key or bytes", async () => {
    const { files, store, service } = await setup();
    const bytes = Buffer.from("sample bytes");
    const created = files.seed({ key: "stable-key.png", sizeBytes: bytes.length });
    (
      await store.putS3Object(created.key, bytes, created.contentType, created.bucket)
    )._unsafeUnwrap();

    const updated = await service.update(
      { fileId: created.id, originalName: "renamed.png", metadata: { alt: "shot" } },
      { actor: organizationActor(), user: { id: "user-1" } }
    );
    expect(updated.isOk()).toBe(true);
    if (updated.isErr()) return;
    expect(updated.value.originalName).toBe("renamed.png");
    expect(updated.value.metadata).toEqual({ alt: "shot" });
    expect(updated.value.key).toBe("stable-key.png");
    expect(updated.value.sizeBytes).toBe(12);
    expect(updated.value.contentType).toBe("image/png");
    expect(updated.value.bucket).toBe("app-bucket");
    const object = (await store.getS3Object(created.key, created.bucket))._unsafeUnwrap();
    expect(object.body).toEqual(bytes);
  });

  it("does not update a PENDING File", async () => {
    const { files, service } = await setup();
    const created = files.seed({ status: "PENDING" });

    const updated = await service.update(
      { fileId: created.id, originalName: "nope.png" },
      { actor: organizationActor(), user: { id: "user-1" } }
    );
    expect(updated.isErr()).toBe(true);
    if (updated.isOk()) return;
    expect(updated.error.code).toBe("NOT_FOUND");
  });

  it("denies another member with write: own", async () => {
    const { files, service } = await setup();
    const created = files.seed({});

    const updated = await service.update(
      { fileId: created.id, originalName: "stolen.png" },
      {
        actor: organizationActor({ userId: "user-2", memberId: "member-2" }),
        user: { id: "user-2" },
      }
    );
    expect(updated.isErr()).toBe(true);
    if (updated.isOk()) return;
    expect(updated.error.code).toBe("FORBIDDEN");
  });

  it("updates originalName by bucket and key", async () => {
    const { files, service } = await setup();
    files.seed({ key: "by-locator.png", sizeBytes: 12 });

    const updated = await service.update(
      { bucket: "app-bucket", key: "by-locator.png", originalName: "located.png" },
      { actor: organizationActor(), user: { id: "user-1" } }
    );
    expect(updated.isOk()).toBe(true);
    if (updated.isErr()) return;
    expect(updated.value.originalName).toBe("located.png");
    expect(updated.value.key).toBe("by-locator.png");
  });
});
