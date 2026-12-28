import IORedis from "ioredis";
import { stubRepository, trackDuplicates } from "../../../test/jobs.redis";
import type { ModuleServicesContext } from "../../base/base.module";
import { WorkflowModule } from "../workflow.module";
import { WorkflowRegistry } from "../workflow.registry";
import type { WorkflowRepository } from "../workflow.repository";
import type { WorkflowService } from "../workflow.service";

jest.mock("@m5kdev/commons/utils/trpc", () => ({
  transformer: { serialize: (value: unknown) => value, deserialize: (value: unknown) => value },
}));
jest.mock("better-auth/node", () => ({
  toNodeHandler: () => (): void => undefined,
  fromNodeHeaders: (headers: unknown) => headers,
}));

/**
 * Real BullMQ on a real Redis: two Deployment environments sharing one Redis are
 * isolated only by their Environment namespace. Set `TEST_REDIS_URL` to run.
 */
const redisUrl = process.env.TEST_REDIS_URL;
const describeWithRedis = redisUrl ? describe : describe.skip;

describeWithRedis("Workflow Environment namespace on a shared Redis", () => {
  const slug = `m5kdev-test-${process.pid}-${Date.now()}`;
  const connections: IORedis[] = [];
  let redis: IORedis;
  const services: WorkflowService[] = [];
  let canary: Awaited<ReturnType<typeof start>>;
  let production: Awaited<ReturnType<typeof start>>;

  const start = async (environment: "canary" | "production") => {
    const service = new WorkflowModule({
      queues: { main: { concurrency: 1 } },
      defaultQueue: "main",
      boardPath: null,
    }).services({
      repositories: { workflow: stubRepository },
      infra: { redis },
      appConfig: { environment, slug },
    } as unknown as ModuleServicesContext<
      { auth: never },
      { workflow: WorkflowRepository }
    >).workflow;
    services.push(service);
    const processed: string[] = [];
    // Same job name and queue in both environments: only the prefix separates them.
    const ping = service.job<{ id: string; key?: string }>({
      name: "ping",
      id: ({ key, id }) => key ?? id,
    });
    const registry = new WorkflowRegistry(service);
    registry.register(ping, async ({ id }) => {
      processed.push(id);
    });
    await registry.start();
    return { service, processed, ping };
  };

  beforeAll(async () => {
    redis = trackDuplicates(
      new IORedis(redisUrl as string, { maxRetriesPerRequest: null }),
      connections
    );
    canary = await start("canary");
    production = await start("production");
  });

  afterAll(async () => {
    try {
      const closed = await Promise.allSettled(services.map((service) => service.close()));
      const keys = await redis.keys(`${slug}-*`);
      if (keys.length > 0) await redis.del(...keys);
      for (const result of closed) {
        if (result.status === "rejected") throw result.reason;
      }
    } finally {
      for (const connection of connections) connection.disconnect();
    }
  });

  const waitFor = async (condition: () => boolean, timeoutMs = 5_000) => {
    const deadline = Date.now() + timeoutMs;
    while (!condition()) {
      if (Date.now() > deadline) throw new Error("Timed out waiting for the job");
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  };

  it("processes a Canary job only on Canary's worker", async () => {
    await canary.ping.trigger({ id: "from-canary" });
    await waitFor(() => canary.processed.includes("from-canary"));

    expect(production.processed).not.toContain("from-canary");
    expect(await production.service.getJobCounts("main")).toMatchObject({
      waiting: 0,
      active: 0,
      completed: 0,
    });
  });

  it("processes a Production job only on Production's worker", async () => {
    await production.ping.trigger({ id: "from-production" });
    await waitFor(() => production.processed.includes("from-production"));

    expect(canary.processed).not.toContain("from-production");
  });

  it("retains the first payload when single and bulk triggers reuse a job ID", async () => {
    const { ping, service, processed } = canary;
    const key = "retained-ping";
    expect(await ping.trigger({ key, id: "original" })).toBe(key);
    await waitFor(() => processed.includes("original"));
    expect(await ping.trigger({ key, id: "duplicate" })).toBe(key);
    expect(await ping.triggerMany([{ key, id: "bulk-duplicate" }, { id: "next" }])).toEqual([
      key,
      "next",
    ]);
    // This queue has one worker. The next job runs after any earlier enqueues.
    await waitFor(() => processed.includes("next"));
    expect((await service.getJob("main", key))?.data).toEqual({ key, id: "original" });
    expect(processed.filter((id) => id === "original")).toHaveLength(1);
    expect(processed).not.toContain("duplicate");
    expect(processed).not.toContain("bulk-duplicate");
  });

  it("keeps each environment's keys under its own prefix", async () => {
    expect(await redis.keys(`${slug}-canary:main:*`)).not.toEqual([]);
    expect(await redis.keys(`${slug}-production:main:*`)).not.toEqual([]);
  });
});
