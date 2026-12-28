import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ok } from "neverthrow";
import { fileInventory, fileNotFound } from "../../../test/jobs.file";
import type { ServerResultAsync } from "../../base/base.dto";
import { defaultFileGrants } from "../file.grants";
import { LocalFileObjectStore } from "../file.local-store";
import type { FileRepository, FileRow } from "../file.repository";
import { FileService } from "../file.service";

const DAY_MS = 24 * 60 * 60 * 1000;

function memoryFileRepository() {
  const inventory = fileInventory({
    userId: "user-1",
    memberId: "member-1",
    organizationId: "org-1",
    originalName: "shot.png",
    originalExtension: "png",
    contentType: "image/png",
    sizeBytes: 4,
  });
  const { rows } = inventory;
  return {
    ...inventory,
    async listPendingCreatedBefore(before: Date): ServerResultAsync<FileRow[]> {
      return ok(
        [...rows.values()].filter(
          (row) => row.status === "PENDING" && !row.deletedAt && row.createdAt < before
        )
      );
    },
    async listDeletedBefore(before: Date): ServerResultAsync<FileRow[]> {
      return ok(
        [...rows.values()].filter(
          (row) => row.status === "DELETED" && row.deletedAt !== null && row.deletedAt < before
        )
      );
    },
    async markFailedById(id: string): ServerResultAsync<FileRow> {
      const row = rows.get(id);
      if (!row) return fileNotFound();
      const next = { ...row, status: "FAILED" as const, updatedAt: new Date() };
      rows.set(id, next);
      return ok(next);
    },
  };
}

describe("FileService.purgeExpired", () => {
  let root: string;

  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
  });

  async function setup(deleteAfterDays = 30) {
    root = await mkdtemp(path.join(tmpdir(), "m5kdev-file-purge-"));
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
      { buckets: ["app-bucket"], deleteAfterDays, purgeObjectOnDelete: false }
    );
    return { files, store, service };
  }

  it("marks PENDING older than one day FAILED and deletes the S3 object", async () => {
    const { files, store, service } = await setup();
    const created = files.seed({
      status: "PENDING",
      createdAt: new Date(Date.now() - 2 * DAY_MS),
      key: "stale-pending.png",
      bucket: "app-bucket",
    });
    (
      await store.putS3Object(created.key, Buffer.from("old"), "image/png", created.bucket)
    )._unsafeUnwrap();

    (await service.purgeExpired())._unsafeUnwrap();
    expect(files.row(created.id)?.status).toBe("FAILED");

    const head = await store.headS3Object(created.key, created.bucket);
    expect(head._unsafeUnwrap()).toBe(false);
  });

  it("leaves recent PENDING Files and their objects", async () => {
    const { files, store, service } = await setup();
    const created = files.seed({
      status: "PENDING",
      createdAt: new Date(Date.now() - 60 * 60 * 1000),
      key: "fresh-pending.png",
      bucket: "app-bucket",
    });
    (
      await store.putS3Object(created.key, Buffer.from("new"), "image/png", created.bucket)
    )._unsafeUnwrap();

    (await service.purgeExpired())._unsafeUnwrap();
    expect(files.row(created.id)?.status).toBe("PENDING");
    const head = await store.headS3Object(created.key, created.bucket);
    expect(head._unsafeUnwrap()).toBe(true);
  });

  it("deletes S3 for DELETED Files older than deleteAfterDays", async () => {
    const { files, store, service } = await setup(30);
    const created = files.seed({
      status: "DELETED",
      deletedAt: new Date(Date.now() - 31 * DAY_MS),
      createdAt: new Date(Date.now() - 40 * DAY_MS),
      key: "old-deleted.png",
      bucket: "app-bucket",
    });
    (
      await store.putS3Object(created.key, Buffer.from("gone"), "image/png", created.bucket)
    )._unsafeUnwrap();

    (await service.purgeExpired())._unsafeUnwrap();
    const head = await store.headS3Object(created.key, created.bucket);
    expect(head._unsafeUnwrap()).toBe(false);
  });

  it("keeps S3 for DELETED Files still inside deleteAfterDays", async () => {
    const { files, store, service } = await setup(30);
    const created = files.seed({
      status: "DELETED",
      deletedAt: new Date(Date.now() - 2 * DAY_MS),
      createdAt: new Date(Date.now() - 3 * DAY_MS),
      key: "recent-deleted.png",
      bucket: "app-bucket",
    });
    (
      await store.putS3Object(created.key, Buffer.from("keep"), "image/png", created.bucket)
    )._unsafeUnwrap();

    (await service.purgeExpired())._unsafeUnwrap();
    const head = await store.headS3Object(created.key, created.bucket);
    expect(head._unsafeUnwrap()).toBe(true);
  });
});
