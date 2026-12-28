import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { err, ok } from "neverthrow";
import { fileInventory, organizationActor } from "../../../test/jobs.file";
import { ServerError } from "../../../utils/errors";
import type { MembershipLookup } from "../../base/base.actor";
import { defaultFileGrants } from "../file.grants";
import { LocalFileObjectStore } from "../file.local-store";
import { FILE_S3_MOCK_MOUNT } from "../file.object-store";
import type { FileRepository } from "../file.repository";
import { FileService } from "../file.service";

function membershipsFor(orgId: string, memberId: string): MembershipLookup {
  return {
    findMemberByUserAndOrganization: async ({ userId, organizationId }) => {
      if (organizationId !== orgId) {
        return err(
          new ServerError({
            code: "NOT_FOUND",
            layer: "repository",
            layerName: "MembershipFixture",
            message: "Member not found",
          })
        );
      }
      return ok({ id: memberId, userId, role: "member" });
    },
  };
}

describe("FileService.getDownloadUrl", () => {
  let root: string;

  afterEach(async () => {
    jest.useRealTimers();
    if (root) await rm(root, { recursive: true, force: true });
  });

  async function setup() {
    root = await mkdtemp(path.join(tmpdir(), "m5kdev-file-dl-"));
    const store = new LocalFileObjectStore({
      root,
      publicBaseUrl: "http://localhost:3000",
      defaultBucket: "app-bucket",
    });
    const files = fileInventory({ status: "UPLOADED", contentType: "image/png" });
    const service = new FileService(
      { file: files as unknown as FileRepository, fileS3: store },
      {},
      defaultFileGrants,
      { buckets: ["app-bucket"] }
    );
    return { files, service };
  }

  it("returns a short-lived URL after Grant read", async () => {
    jest.useFakeTimers({ now: new Date("2026-01-01T12:00:00Z") });
    const { files, service } = await setup();
    const created = files.seed({
      status: "UPLOADED",
      userId: "user-1",
      memberId: "member-1",
      organizationId: "org-1",
      bucket: "app-bucket",
      key: "folder/a.png",
    });

    const result = await service.getDownloadUrl(
      { fileId: created.id },
      { actor: organizationActor(), user: { id: "user-1" } }
    );
    expect(result.isOk()).toBe(true);
    if (result.isErr()) return;
    expect(result.value.url).toBe(
      `http://localhost:3000${FILE_S3_MOCK_MOUNT}/app-bucket/folder/a.png`
    );
    expect(result.value.expiresAt).toEqual(new Date("2026-01-01T12:05:00Z"));
  });

  it("accepts a bucket and key locator", async () => {
    const { files, service } = await setup();
    files.seed({
      status: "UPLOADED",
      userId: "user-1",
      memberId: "member-1",
      organizationId: "org-1",
      bucket: "app-bucket",
      key: "b.png",
    });

    const result = await service.getDownloadUrl(
      { bucket: "app-bucket", key: "b.png" },
      { actor: organizationActor(), user: { id: "user-1" } }
    );
    expect(result.isOk()).toBe(true);
    if (result.isErr()) return;
    expect(result.value.url).toContain("b.png");
  });

  it("denies another member with read: own", async () => {
    const { files, service } = await setup();
    const created = files.seed({
      status: "UPLOADED",
      userId: "user-1",
      memberId: "member-1",
      organizationId: "org-1",
    });

    const result = await service.getDownloadUrl(
      { fileId: created.id },
      {
        actor: organizationActor({ userId: "user-2", memberId: "member-2" }),
        user: { id: "user-2" },
      }
    );
    expect(result.isErr()).toBe(true);
    if (result.isOk()) return;
    expect(result.error.code).toBe("FORBIDDEN");
  });

  it("builds OrganizationActor from the File organization, not a session org", async () => {
    const { files, service } = await setup();
    const created = files.seed({
      status: "UPLOADED",
      userId: "user-1",
      memberId: "member-file-org",
      organizationId: "org-file",
      bucket: "app-bucket",
      key: "from-file.png",
    });

    const result = await service.downloadById(created.id, {
      userId: "user-1",
      userRole: "user",
      memberships: membershipsFor("org-file", "member-file-org"),
    });
    expect(result.isOk()).toBe(true);
    if (result.isErr()) return;
    expect(result.value.url).toContain("from-file.png");
  });
});
