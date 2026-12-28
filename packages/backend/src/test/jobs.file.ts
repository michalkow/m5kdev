import { err, ok } from "neverthrow";
import { v4 as uuidv4 } from "uuid";
import type { OrganizationActor, UserActor } from "../base/base.actor";
import type { ServerResultAsync } from "../base/base.dto";
import type { FileRow } from "../modules/file/file.repository";
import { ServerError } from "../utils/errors";

export function organizationActor(overrides: Partial<OrganizationActor> = {}): OrganizationActor {
  return {
    userId: "user-1",
    userRole: "user",
    organizationId: "org-1",
    organizationRole: "member",
    memberId: "member-1",
    teamId: null,
    teamRole: null,
    ...overrides,
  };
}

export function userActor(overrides: Partial<UserActor> = {}): UserActor {
  return {
    userId: "user-1",
    userRole: "user",
    organizationId: null,
    organizationRole: null,
    memberId: null,
    teamId: null,
    teamRole: null,
    ...overrides,
  };
}

export function fileNotFound() {
  return err(
    new ServerError({ code: "NOT_FOUND", layer: "repository", layerName: "FileRepository" })
  );
}

export function fileInventory(defaults: Partial<FileRow> = {}) {
  const rows = new Map<string, FileRow>();

  function seed(data: Partial<FileRow>): FileRow {
    const row = {
      id: data.id ?? defaults.id ?? uuidv4(),
      createdAt: data.createdAt ?? defaults.createdAt ?? new Date(),
      updatedAt: data.updatedAt ?? defaults.updatedAt ?? null,
      deletedAt: data.deletedAt ?? defaults.deletedAt ?? null,
      userId: data.userId ?? defaults.userId ?? null,
      memberId: data.memberId ?? defaults.memberId ?? null,
      organizationId: data.organizationId ?? defaults.organizationId ?? null,
      bucket: data.bucket ?? defaults.bucket ?? "app-bucket",
      key: data.key ?? defaults.key ?? `key-${uuidv4()}`,
      originalName: data.originalName ?? defaults.originalName ?? "file.bin",
      originalExtension: data.originalExtension ?? defaults.originalExtension ?? null,
      contentType: data.contentType ?? defaults.contentType ?? "application/octet-stream",
      sizeBytes: data.sizeBytes ?? defaults.sizeBytes ?? null,
      etag: data.etag ?? defaults.etag ?? null,
      checksumSha256: data.checksumSha256 ?? defaults.checksumSha256 ?? null,
      metadata: data.metadata ?? defaults.metadata ?? null,
      status: data.status ?? defaults.status ?? "PENDING",
      uploadExpiresAt: data.uploadExpiresAt ?? defaults.uploadExpiresAt ?? null,
      sourceKey: data.sourceKey ?? defaults.sourceKey ?? null,
      sealedAt: data.sealedAt ?? defaults.sealedAt ?? null,
      uploadedAt: data.uploadedAt ?? defaults.uploadedAt ?? null,
    } satisfies FileRow;
    rows.set(row.id, row);
    return row;
  }

  return {
    rows,
    seed,
    row: (id: string) => rows.get(id),
    async create(data: Partial<FileRow>) {
      return ok(seed(data));
    },
    async findActiveById(id: string): ServerResultAsync<FileRow | undefined> {
      const row = rows.get(id);
      if (!row || row.deletedAt) return ok(undefined);
      return ok(row);
    },
    async findActiveByBucketAndKey(
      bucket: string,
      key: string
    ): ServerResultAsync<FileRow | undefined> {
      return ok(
        [...rows.values()].find(
          (item) => item.bucket === bucket && item.key === key && !item.deletedAt
        )
      );
    },
  };
}
