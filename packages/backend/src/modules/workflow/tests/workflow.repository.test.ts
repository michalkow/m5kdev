import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle } from "drizzle-orm/node-postgres";
import { prepareWorkflowSchema } from "../../../test/jobs.postgresql";
import { createTestPool } from "../../../test/postgresql";
import { workflows } from "../workflow.db";
import { WorkflowRepository } from "../workflow.repository";

const workflowSchema = { workflows };
type Schema = typeof workflowSchema;
type Orm = NodePgDatabase<Schema>;

describe("WorkflowRepository.started", () => {
  const client = createTestPool();
  const orm = drizzle(client, { schema: workflowSchema }) as Orm;
  const repo = new WorkflowRepository(
    { orm, schema: workflowSchema, environment: "production" },
    {}
  );

  beforeAll(async () => {
    await prepareWorkflowSchema(client);
  });

  afterAll(async () => {
    await client.end();
  });

  it("inserts a row when none exists (cron / no prior added)", async () => {
    const result = await repo.started({
      jobId: "cron-job-1",
      jobName: "daily-sync",
      queueName: "slow",
    });

    expect(result.isOk()).toBe(true);
    const rows = await orm
      .select()
      .from(workflowSchema.workflows)
      .where(eq(workflowSchema.workflows.jobId, "cron-job-1"));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("running");
    expect(rows[0]?.jobName).toBe("daily-sync");
    expect(rows[0]?.userId).toBeNull();
  });

  it("persists userId when provided so read() can find the row", async () => {
    const result = await repo.started({
      jobId: "job-user-1",
      jobName: "task",
      queueName: "fast",
      userId: "user-1",
    });

    expect(result.isOk()).toBe(true);
    const readResult = await repo.read({ jobId: "job-user-1", userId: "user-1" });
    expect(readResult.isOk()).toBe(true);
  });

  it("on conflict, backfills userId when a second started() supplies it", async () => {
    const run = { jobId: "backfill-1", jobName: "n", queueName: "q" };
    const lookup = { jobId: run.jobId, userId: "u1" };
    const first = (await repo.started(run))._unsafeUnwrap();
    expect(first.userId).toBeNull();
    expect(first.id).toEqual(expect.any(String));
    expect((await repo.read(lookup))._unsafeUnwrapErr().code).toBe("NOT_FOUND");

    const second = (await repo.started({ ...run, userId: lookup.userId }))._unsafeUnwrap();
    expect(second).toMatchObject({ id: first.id, userId: lookup.userId });
    expect((await repo.read(lookup))._unsafeUnwrap()).toMatchObject({ id: first.id, ...lookup });
  });

  it("updates to running when row already exists", async () => {
    await orm.insert(workflowSchema.workflows).values({
      id: "wf-1",
      jobId: "existing-1",
      jobName: "myJob",
      queueName: "fast",
      status: "queued",
      retries: 0,
      tags: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await repo.started({
      jobId: "existing-1",
      jobName: "myJob",
      queueName: "fast",
    });

    expect(result.isOk()).toBe(true);
    const [row] = await orm
      .select()
      .from(workflowSchema.workflows)
      .where(eq(workflowSchema.workflows.jobId, "existing-1"));
    expect(row?.status).toBe("running");
    expect(row?.jobName).toBe("myJob");
  });

  it("does not regress completed status on conflict", async () => {
    await orm.insert(workflowSchema.workflows).values({
      id: "wf-done",
      jobId: "done-1",
      jobName: "myJob",
      queueName: "fast",
      status: "completed",
      output: { ok: true },
      retries: 0,
      tags: [],
      createdAt: new Date(),
      updatedAt: new Date(),
      finishedAt: new Date(),
    });

    const result = await repo.started({
      jobId: "done-1",
      jobName: "myJob",
      queueName: "fast",
    });

    expect(result.isOk()).toBe(true);
    const [row] = await orm
      .select()
      .from(workflowSchema.workflows)
      .where(eq(workflowSchema.workflows.jobId, "done-1"));
    expect(row?.status).toBe("completed");
    expect(row?.output).toEqual({ ok: true });
  });
});
