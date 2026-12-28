import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileInventory } from "../../../test/jobs.file";
import { defaultFileGrants } from "../file.grants";
import { LocalFileObjectStore } from "../file.local-store";
import type { FileRepository } from "../file.repository";
import { FileService } from "../file.service";

describe("FileService.putObject and getObject", () => {
  let root: string;

  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
  });

  async function setup() {
    root = await mkdtemp(path.join(tmpdir(), "m5kdev-file-object-"));
    const store = new LocalFileObjectStore({
      root,
      publicBaseUrl: "http://localhost:3000",
      defaultBucket: "app-bucket",
    });
    const files = fileInventory({ key: "key" });
    const service = new FileService(
      { file: files as unknown as FileRepository, fileS3: store },
      {},
      defaultFileGrants,
      { buckets: ["app-bucket"] }
    );
    return { store, files, service };
  }

  it("writes bytes and inserts an UPLOADED File without Grants", async () => {
    const { files, service } = await setup();
    const result = await service.putObject({
      body: Buffer.from("hello"),
      contentType: "image/png",
      originalName: "shot.png",
      userId: "user-1",
      memberId: "member-1",
      organizationId: "org-1",
    });

    expect(result.isOk()).toBe(true);
    if (result.isErr()) return;
    expect(result.value.status).toBe("UPLOADED");
    expect(files.row(result.value.id)?.status).toBe("UPLOADED");

    const got = await service.getObject({ fileId: result.value.id });
    expect(got.isOk()).toBe(true);
    if (got.isErr()) return;
    expect(got.value.body.toString("utf8")).toBe("hello");
    expect(got.value.contentType).toBe("image/png");
  });

  it("rejects putObject without ownership stamps", async () => {
    const { service } = await setup();
    const result = await service.putObject({
      body: Buffer.from("hello"),
      contentType: "image/png",
      originalName: "shot.png",
    });
    expect(result.isErr()).toBe(true);
    if (result.isOk()) return;
    expect(result.error.code).toBe("BAD_REQUEST");
  });

  it("does not return bytes for a PENDING File", async () => {
    const { files, store, service } = await setup();
    const created = files.seed({
      status: "PENDING",
      bucket: "app-bucket",
      key: "pending-key",
      originalName: "pending.png",
      contentType: "image/png",
      userId: "user-1",
    });

    (
      await store.putS3Object(
        created.key,
        Buffer.from("pending"),
        created.contentType,
        created.bucket
      )
    )._unsafeUnwrap();

    const got = await service.getObject({ fileId: created.id });
    expect(got.isErr()).toBe(true);
    if (got.isOk()) return;
    expect(got.error.code).toBe("NOT_FOUND");
  });

  it("loads an UPLOADED File by bucket and key", async () => {
    const { service } = await setup();
    const put = (
      await service.putObject({
        body: Buffer.from("by-key"),
        contentType: "image/jpeg",
        originalName: "cam.jpg",
        userId: "user-1",
      })
    )._unsafeUnwrap();

    const got = await service.getObject({ bucket: put.bucket, key: put.key });
    expect(got.isOk()).toBe(true);
    if (got.isErr()) return;
    expect(got.value.body.toString("utf8")).toBe("by-key");
    expect(got.value.fileId).toBe(put.id);
  });
});
