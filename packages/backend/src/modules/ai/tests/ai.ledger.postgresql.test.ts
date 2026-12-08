import { drizzle } from "drizzle-orm/node-postgres";
import { createServiceActor } from "../../../base/base.actor";
import { prepareExperienceTables } from "../../../test/experience.fixtures";
import { createTestPool } from "../../../test/postgresql";
import { AIAllowanceService } from "../ai.allowances";
import { aiAllowanceOverrides, aiUsage } from "../ai.db";
import { AiUsageRepository } from "../ai.repository";
import type { AIAttribution } from "../ai.runtime";

it("aggregates known prices and late finalization in the dispatch month for each applicable subject", async () => {
  const pool = createTestPool();
  try {
    const schema = { aiUsage, aiAllowanceOverrides };
    await prepareExperienceTables(pool, schema);
    const repo = new AiUsageRepository({ orm: drizzle(pool, { schema }), schema, table: aiUsage });
    const service = new AIAllowanceService(repo, { user: 3, organization: 2, platform: 1 });
    const admin = createServiceActor({ userId: "admin", userRole: "admin" });
    const alice = { kind: "user", userId: "alice", organizationId: "org" } as const;
    const org = { kind: "organization", organizationId: "org" } as const;
    const month = new Date("2026-03-31T23:59:59.999Z");
    async function start(id: string, attribution: AIAttribution, createdAt = month) {
      await repo.start({
        id,
        operationId: id,
        executionId: id,
        attribution,
        feature: "calendar-test",
        model: "fixture",
        createdAt,
      });
    }
    await start("shared", alice);
    await start("unpriced", org);
    await start("platform", { kind: "platform" });
    await start("next", alice, new Date("2026-04-01T00:00:00Z"));
    await repo.finish("next", { status: "succeeded", cost: 9 });
    await repo.finish("platform", { status: "succeeded", cost: 1 });
    await repo.finish("unpriced", { status: "failed", inputTokens: 2, totalTokens: 2 });
    const measurement = { status: "succeeded", cost: 2, inputTokens: 3, totalTokens: 4 } as const;
    await repo.finish("shared", measurement);
    await repo.finish("shared", measurement);
    async function summary(subject: Parameters<typeof service.status>[1]) {
      return (await service.status(admin, subject, month))._unsafeUnwrap();
    }
    const organization = { kind: "organization", id: "org" } as const;
    expect(await summary(organization)).toMatchObject({
      attempts: 2,
      missingCost: 1,
      cost: 2,
      totalTokens: 6,
      reached: true,
      source: "default",
    });
    expect(await summary({ kind: "user", id: "alice" })).toMatchObject({
      attempts: 1,
      missingCost: 0,
      cost: 2,
      reached: false,
    });
    expect(await summary({ kind: "platform" })).toMatchObject({
      attempts: 1,
      cost: 1,
      reached: true,
    });
    (await service.setOverride(admin, organization, null))._unsafeUnwrap();
    expect(await summary(organization)).toMatchObject({
      limit: null,
      reached: false,
      source: "override",
    });
    (await service.setOverride(admin, organization, "inherit"))._unsafeUnwrap();
    expect(await summary(organization)).toMatchObject({
      limit: 2,
      reached: true,
      source: "default",
    });
  } finally {
    await pool.end();
  }
});
