import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ok } from "neverthrow";
import { fileInventory, fileNotFound, organizationActor } from "../../../test/jobs.file";
import type { ServerResultAsync } from "../../base/base.dto";
import { defaultFileGrants } from "../file.grants";
import { LocalFileObjectStore } from "../file.local-store";
import type { FileRepository } from "../file.repository";
import { FileService } from "../file.service";

function memoryFileRepository() {
  const inventory = fileInventory({
    userId: "user-1",
    memberId: "member-1",
    organizationId: "org-1",
    originalName: "shot.png",
    originalExtension: "png",
    contentType: "image/png",
    sizeBytes: 5,
    status: "UPLOADED",
    uploadedAt: new Date(),
  });
  const { rows } = inventory;
  return {
    ...inventory,
    async softDeleteUploadById(id: string): ServerResultAsync<{ id: string }> {
      const row = rows.get(id);
      if (!row || row.deletedAt) return fileNotFound();
      rows.set(id, {
        ...row,
        status: "DELETED",
        deletedAt: new Date(),
        updatedAt: new Date(),
      });
      return ok({ id });
    },
  };
}

describe("FileService.delete", () => {
  let root: string;

  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
  });

  async function setup(purgeObjectOnDelete = true) {
    root = await mkdtemp(path.join(tmpdir(), "m5kdev-file-del-"));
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
      { buckets: ["app-bucket"], purgeObjectOnDelete }
    );
    return { files, store, service };
  }

  it.each([
    { immediate: true, remains: false },
    { immediate: false, remains: true },
  ])(
    "soft-deletes the File with purgeObjectOnDelete=$immediate",
    async ({ immediate, remains }) => {
      const { files, store, service } = await setup(immediate);
      const put = (
        await service.putObject({
          body: Buffer.from("bye"),
          contentType: "image/png",
          originalName: "bye.png",
          userId: "user-1",
          memberId: "member-1",
          organizationId: "org-1",
        })
      )._unsafeUnwrap();
      const ctx = { actor: organizationActor(), user: { id: "user-1" } };
      const locator = { fileId: put.id };
      expect((await store.headS3Object(put.key, put.bucket))._unsafeUnwrap()).toBe(true);

      expect((await service.delete(locator, ctx))._unsafeUnwrap()).toEqual({ id: put.id });
      expect(files.row(put.id)).toMatchObject({ status: "DELETED", deletedAt: expect.any(Date) });
      expect((await service.get(locator, ctx))._unsafeUnwrapErr().code).toBe("NOT_FOUND");
      expect((await store.headS3Object(put.key, put.bucket))._unsafeUnwrap()).toBe(remains);
    }
  );

  it.each([{ sealedAt: new Date() }, { sourceKey: "inbox/original" }])(
    "denies deletion of shared Support Files even by the owner (%j)",
    async (attributes) => {
      const { files, service } = await setup();
      const file = files.seed(attributes);
      const deleted = await service.delete(
        { fileId: file.id },
        { actor: organizationActor(), user: { id: "user-1" } }
      );
      expect(deleted._unsafeUnwrapErr().code).toBe("FORBIDDEN");
      expect(files.row(file.id)?.deletedAt).toBeNull();
    }
  );

  it("denies another member with delete: own", async () => {
    const { service } = await setup();
    const put = (
      await service.putObject({
        body: Buffer.from("own"),
        contentType: "image/png",
        originalName: "own.png",
        userId: "user-1",
        memberId: "member-1",
        organizationId: "org-1",
      })
    )._unsafeUnwrap();

    const deleted = await service.delete(
      { fileId: put.id },
      {
        actor: organizationActor({ userId: "user-2", memberId: "member-2" }),
        user: { id: "user-2" },
      }
    );
    expect(deleted.isErr()).toBe(true);
    if (deleted.isOk()) return;
    expect(deleted.error.code).toBe("FORBIDDEN");
  });
});
