const mockQueueAdd = jest.fn();
const mockQueueAddBulk = jest.fn();
const mockQueues = new Map<string, { name: string; add: jest.Mock; close: jest.Mock }>();
const mockQueueGetJobCounts = jest.fn();
const mockQueueGetJob = jest.fn();
const mockUpsertJobScheduler = jest.fn();
const mockGetJobSchedulers = jest.fn();
const mockRemoveJobScheduler = jest.fn();

const mockEvents = new Map<string, { on: jest.Mock; close: jest.Mock }>();

const mockWaitUntilFinished = jest.fn();

const mockDuplicate = jest.fn().mockReturnValue({});
const mockDisconnect = jest.fn();

/** Per-instance worker.close mocks (see Worker mock below). */
const workerCloseMocks: jest.Mock[] = [];

jest.mock("bullmq", () => ({
  Queue: jest.fn().mockImplementation((name: string) => {
    const queue = {
      name,
      add: jest.fn(mockQueueAdd),
      addBulk: mockQueueAddBulk,
      close: jest.fn().mockResolvedValue(undefined),
      getJobCounts: mockQueueGetJobCounts,
      getJob: mockQueueGetJob,
      getJobs: jest.fn(),
      upsertJobScheduler: mockUpsertJobScheduler,
      getJobSchedulers: mockGetJobSchedulers,
      removeJobScheduler: mockRemoveJobScheduler,
    };
    mockQueues.set(name, queue);
    return queue;
  }),
  QueueEvents: jest.fn().mockImplementation((name: string) => {
    const events = { on: jest.fn(), close: jest.fn().mockResolvedValue(undefined) };
    mockEvents.set(name, events);
    return events;
  }),
  Worker: jest.fn().mockImplementation(() => {
    const close = jest.fn().mockResolvedValue(undefined);
    workerCloseMocks.push(close);
    return {
      on: jest.fn(),
      close,
    };
  }),
}));

const mockBullMQOtelInstance = { tracer: {}, contextManager: {}, meter: {} };

jest.mock("bullmq-otel", () => ({
  BullMQOtel: jest.fn().mockImplementation(() => mockBullMQOtelInstance),
}));

jest.mock("ioredis", () =>
  jest.fn().mockImplementation(() => ({
    duplicate: mockDuplicate,
    disconnect: mockDisconnect,
  }))
);

jest.mock("uuid", () => ({
  v4: jest.fn().mockReturnValue("test-uuid-1234"),
}));

import { Queue, Worker } from "bullmq";
import { BullMQOtel } from "bullmq-otel";
import type IORedis from "ioredis";
import { err, ok } from "neverthrow";
import { z } from "zod";
import { ServerError } from "../../../utils/errors";
import type { WorkflowRepository } from "../workflow.repository";
import { WorkflowService } from "../workflow.service";

type MockedRepo = jest.Mocked<WorkflowRepository>;

const run = {
  id: "77a0f1d0-acab-41bb-bc5e-fce7e9c20526",
  jobId: "j1",
  jobName: "report",
  queueName: "fast",
  userId: "u1",
  status: "queued" as const,
  tags: [],
  input: { month: 1 },
  output: null,
  error: null,
  retries: 0,
  finishedAt: null,
  processedAt: null,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T00:00:00Z"),
};

function createMockRepository(): MockedRepo {
  return {
    statuses: jest.fn(),
    read: jest.fn().mockResolvedValue(ok(run)),
    list: jest.fn().mockResolvedValue(ok([run])),
    added: jest.fn().mockResolvedValue(ok(run)),
    addedMany: jest.fn().mockResolvedValue(ok([run])),
    started: jest.fn().mockResolvedValue(ok(run)),
    completed: jest.fn().mockResolvedValue(ok(run)),
    failed: jest.fn().mockResolvedValue(ok(run)),
  } as unknown as MockedRepo;
}

function createService(repo = createMockRepository()) {
  return {
    service: new WorkflowService(repo, {
      connection: {
        duplicate: mockDuplicate,
        disconnect: mockDisconnect,
      } as unknown as IORedis,
      prefix: "m5kdev-test-local",
      queues: {
        slow: { concurrency: 2, defaultJobOptions: { attempts: 7 } },
        fast: { concurrency: 10, defaultJobOptions: { attempts: 3 } },
      },
      defaultQueue: "fast",
      defaults: {
        timeout: 30_000,
        jobOptions: { removeOnComplete: { age: 3600 } },
      },
    }),
    repo,
  };
}

describe("WorkflowService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockQueues.clear();
    mockEvents.clear();
    workerCloseMocks.length = 0;
    mockQueueGetJob.mockResolvedValue({ name: "myJob" });
    mockUpsertJobScheduler.mockResolvedValue({ id: "sched-1" });
    mockGetJobSchedulers.mockResolvedValue([]);
    mockRemoveJobScheduler.mockResolvedValue(true);
    mockQueueAdd.mockResolvedValue({ id: "job-1", waitUntilFinished: mockWaitUntilFinished });
    mockQueueAddBulk.mockResolvedValue([
      { id: "job-1", waitUntilFinished: mockWaitUntilFinished, data: { payload: "a" } },
      { id: "job-2", waitUntilFinished: mockWaitUntilFinished, data: { payload: "b" } },
    ]);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("reports mixed outcomes in request order without scheduling work", async () => {
    const { service, repo } = createService();
    const finishedAt = new Date("2026-12-01T10:00:00Z");
    const rows = (["completed", "failed", "running"] as const).map((status, i) => ({
      jobId: String(i),
      status,
      finishedAt: status === "completed" ? finishedAt : null,
    }));
    jest.mocked(repo.statuses).mockResolvedValue(ok(rows));
    const input = { userId: "owner", jobIds: ["2", "missing", "1", "0", "2"] };
    expect((await service.statuses(input))._unsafeUnwrap()).toEqual([
      rows[2],
      { jobId: "missing", status: "unavailable", finishedAt: null },
      rows[1],
      { jobId: "0", status: "completed", finishedAt },
      rows[2],
    ]);
    expect(repo.statuses).toHaveBeenCalledWith(input);
    expect(mockQueueAdd).not.toHaveBeenCalled();
    expect(mockQueueAddBulk).not.toHaveBeenCalled();
  });

  describe("telemetry", () => {
    it("constructs BullMQOtel with @m5kdev/backend tracer/meter and metrics enabled", () => {
      createService();

      expect(BullMQOtel).toHaveBeenCalledWith({
        tracerName: "@m5kdev/backend",
        meterName: "@m5kdev/backend",
        enableMetrics: true,
      });
    });

    it("passes shared telemetry to Queue constructors", () => {
      createService();

      expect(Queue).toHaveBeenCalledWith(
        "fast",
        expect.objectContaining({ telemetry: mockBullMQOtelInstance })
      );
      expect(Queue).toHaveBeenCalledWith(
        "slow",
        expect.objectContaining({ telemetry: mockBullMQOtelInstance })
      );
    });

    it("passes shared telemetry to Worker constructors", () => {
      const { service } = createService();
      service._createWorker("fast", jest.fn());

      expect(Worker).toHaveBeenCalledWith(
        "fast",
        expect.any(Function),
        expect.objectContaining({ telemetry: mockBullMQOtelInstance })
      );
    });
  });

  describe(".job()", () => {
    it("creates a fire-and-forget job definition with correct metadata", () => {
      const { service } = createService();
      const def = service.job({ name: "testJob", queue: "fast" });

      expect(def.jobName).toBe("testJob");
      expect(def.queueName).toBe("fast");
      expect(def._config.awaitable).toBe(false);
    });

    it("uses the default queue when none is specified", () => {
      const { service } = createService();
      const def = service.job({ name: "testJob" });

      expect(def.queueName).toBe("fast");
    });

    it("throws if the specified queue does not exist", () => {
      const { service } = createService();
      expect(() => service.job({ name: "testJob", queue: "nonexistent" })).toThrow(
        'Queue "nonexistent" is not configured'
      );
    });

    it("maps retries shorthand to attempts when attempts is not set", () => {
      const { service } = createService();
      const def = service.job({ name: "testJob", queue: "slow", retries: 5 });

      expect(def._config.jobOptions.attempts).toBe(5);
    });

    it("does not override explicit attempts with retries shorthand", () => {
      const { service } = createService();
      const def = service.job({
        name: "testJob",
        retries: 5,
        jobOptions: { attempts: 10 },
      });

      expect(def._config.jobOptions.attempts).toBe(10);
    });

    it("creates an awaitable job definition", () => {
      const { service } = createService();
      const def = service.job<{ id: string }>({
        name: "awaitableJob",
        awaitable: true,
      });

      expect(def._config.awaitable).toBe(true);
    });

    it("uses service-level default timeout", () => {
      const { service } = createService();
      const def = service.job({ name: "testJob" });

      expect(def._config.timeout).toBe(30_000);
    });

    it("allows per-job timeout override", () => {
      const { service } = createService();
      const def = service.job({ name: "testJob", timeout: 5_000 });

      expect(def._config.timeout).toBe(5_000);
    });

    it(".handle() stores the handler and returns the same definition", () => {
      const { service } = createService();
      const handler = jest.fn().mockResolvedValue(undefined);
      const def = service.job({ name: "handleJob" });

      const returned = def.handle(handler);

      expect(returned).toBe(def);
      expect(def._handler).toBe(handler);
    });

    it(".handle() preserves trigger after chaining", async () => {
      const { service } = createService();
      const handler = jest.fn().mockResolvedValue(undefined);
      const def = service.job({ name: "chainedJob" }).handle(handler);

      const jobId = await def.trigger({ data: "test" });

      expect(jobId).toBe("job-1");
      expect(mockQueueAdd).toHaveBeenCalledWith(
        "chainedJob",
        { data: "test" },
        expect.objectContaining({ jobId: "test-uuid-1234" })
      );
    });

    it(".input() and .output() return the same definition and store schemas", () => {
      const { service } = createService();
      const inputSchema = z.object({ id: z.string() });
      const outputSchema = z.object({ ok: z.boolean() });
      const def = service.job({ name: "schemaJob" });

      const afterInput = def.input(inputSchema);
      const afterOutput = afterInput.output(outputSchema);

      expect(afterInput).toBe(def);
      expect(afterOutput).toBe(def);
      expect(def._config.inputSchema).toBe(inputSchema);
      expect(def._config.outputSchema).toBe(outputSchema);
      expect(def._config.validateInput).toBe(false);
      expect(def._config.validateOutput).toBe(false);
    });

    it(".input(schema, true) rejects invalid payload.data before the user handler", async () => {
      const { service } = createService();
      const userHandler = jest.fn().mockResolvedValue(undefined);
      const def = service
        .job({ name: "validateInputJob" })
        .input(z.object({ id: z.string() }), true)
        .handle(userHandler);

      await expect(def._handler?.({ data: { id: 123 } } as never)).rejects.toThrow();
      expect(userHandler).not.toHaveBeenCalled();

      await def._handler?.({ data: { id: "abc" } });
      expect(userHandler).toHaveBeenCalledWith({ data: { id: "abc" } });
    });

    it(".output(schema, true) rejects invalid Ok values from the handler", async () => {
      const { service } = createService();
      const def = service
        .job({ name: "validateOutputJob" })
        .output(z.object({ count: z.number() }), true)
        .handle(async () => ok({ count: "nope" as unknown as number }));

      await expect(def._handler?.({})).rejects.toThrow();

      const defOk = service
        .job({ name: "validateOutputJobOk" })
        .output(z.object({ count: z.number() }), true)
        .handle(async () => ok({ count: 3 }));

      const result = await defOk._handler?.({});
      expect(result).toEqual(ok({ count: 3 }));
    });

    it("transforms successful output and preserves handler errors", async () => {
      const { service } = createService();
      const failure = err(new ServerError({ code: "BAD_REQUEST" }));
      const handler = jest
        .fn()
        .mockResolvedValueOnce(ok("  first "))
        .mockResolvedValueOnce(failure)
        .mockResolvedValueOnce("  plain ");
      const def = service.job({ name: "trim" }).output(z.string().trim(), true).handle(handler);
      await expect(def._handler?.({})).resolves.toEqual(ok("first"));
      await expect(def._handler?.({})).resolves.toBe(failure);
      await expect(def._handler?.({})).resolves.toBe("plain");
    });

    it(".output() without validate still stores a Result-returning handler", async () => {
      const { service } = createService();
      const def = service
        .job({ name: "typedOutputJob" })
        .output(z.string())
        .handle(async () => ok("done"));

      const result = await def._handler?.({});
      expect(result).toEqual(ok("done"));
    });
  });

  describe(".cron()", () => {
    it("creates a cron definition with cronName, pattern, and queue", () => {
      const { service } = createService();
      const def = service.cron({ name: "daily", pattern: "0 9 * * *" });

      expect(def.cronName).toBe("daily");
      expect(def.pattern).toBe("0 9 * * *");
      expect(def.queueName).toBe("fast");
    });

    it("throws if the same cron name is defined twice on the service", () => {
      const { service } = createService();
      service.cron({ name: "dup", pattern: "* * * * *" });
      expect(() => service.cron({ name: "dup", pattern: "0 0 * * *" })).toThrow(
        'Cron "dup" is already defined on this WorkflowService'
      );
    });

    it("throws if the queue is not configured", () => {
      const { service } = createService();
      expect(() => service.cron({ name: "x", queue: "missing", pattern: "* * * * *" })).toThrow(
        'Queue "missing" is not configured in WorkflowService'
      );
    });

    it("maps retries to job template attempts when attempts unset", () => {
      const { service } = createService();
      const def = service.cron({ name: "c", pattern: "* * * * *", retries: 4 });
      expect(def._config.jobOptions.attempts).toBe(4);
    });

    it(".handle() stores the handler and returns the same definition", () => {
      const { service } = createService();
      const fn = jest.fn().mockResolvedValue(undefined);
      const def = service.cron({ name: "h", pattern: "* * * * *" });

      const ret = def.handle(fn);

      expect(ret).toBe(def);
      expect(def._handler).toBe(fn);
    });
  });

  describe("scheduler wrappers", () => {
    it("_upsertCronScheduler merges template options and calls upsertJobScheduler", async () => {
      const { service } = createService();
      await service._upsertCronScheduler("fast", "tick", "*/15 * * * *", {
        name: "tick",
        queueName: "fast",
        pattern: "*/15 * * * *",
        timeout: 60_000,
        jobOptions: { priority: 2 },
        workerOptions: {},
      });

      expect(mockUpsertJobScheduler).toHaveBeenCalledWith(
        "tick",
        { pattern: "*/15 * * * *" },
        expect.objectContaining({
          name: "tick",
          data: {},
          opts: expect.objectContaining({
            priority: 2,
            attempts: 3,
          }),
        })
      );
    });

    it("_getJobSchedulers and _removeJobScheduler delegate to the queue", async () => {
      const { service } = createService();
      mockGetJobSchedulers.mockResolvedValueOnce([{ key: "a" }]);
      const listed = await service._getJobSchedulers("slow", 0, 50, true);
      expect(listed).toEqual([{ key: "a" }]);
      expect(mockGetJobSchedulers).toHaveBeenCalledWith(0, 50, true);

      await service._removeJobScheduler("fast", "sched-1");
      expect(mockRemoveJobScheduler).toHaveBeenCalledWith("sched-1");
    });
  });

  describe("trigger()", () => {
    it("adds the job to the correct queue with merged options", async () => {
      const { service } = createService();
      const def = service.job({ name: "myJob", queue: "slow", jobOptions: { priority: 2 } });

      await def.trigger({ data: "test" });

      expect(mockQueues.get("fast")?.add).not.toHaveBeenCalled();
      expect(mockQueues.get("slow")?.add).toHaveBeenCalledTimes(1);
      expect(mockQueues.get("slow")?.add).toHaveBeenCalledWith(
        "myJob",
        { data: "test" },
        expect.objectContaining({
          jobId: "test-uuid-1234",
          attempts: 7,
          priority: 2,
          removeOnComplete: { age: 3600 },
          removeOnFail: { age: 604800 },
        })
      );
    });

    it("logs an added write failure without rejecting the queued job", async () => {
      const { service, repo } = createService();
      const error = new ServerError({ code: "INTERNAL_SERVER_ERROR", message: "insert failed" });
      repo.added.mockResolvedValueOnce(err(error));
      const warn = jest.spyOn(service.logger, "warn").mockImplementation(() => {});
      try {
        expect(await service.job({ name: "persist" }).trigger({})).toBe("job-1");
        expect(warn).toHaveBeenCalledWith(
          { jobId: "job-1", queueName: "fast", event: "added", err: error },
          "Failed to persist job added event"
        );
      } finally {
        warn.mockRestore();
      }
    });

    it("queues resolved user metadata separately from the unchanged handler payload", async () => {
      const { service } = createService();
      const def = service.job({ name: "metadata", meta: () => ({ userId: "meta-user" }) });
      await def.trigger({ userId: "payload-user", value: 42 }, { userId: "override-user" });
      expect(mockQueueAdd).toHaveBeenCalledWith(
        "metadata",
        { userId: "payload-user", value: 42 },
        expect.objectContaining({ m5kdev: { userId: "override-user" } })
      );
      await def.triggerMany([{ userId: "payload-user", value: 43 }]);
      expect(mockQueueAddBulk).toHaveBeenCalledWith([
        expect.objectContaining({
          data: { userId: "payload-user", value: 43 },
          opts: expect.objectContaining({ m5kdev: { userId: "meta-user" } }),
        }),
      ]);
    });

    it("calls repository.added with correct metadata", async () => {
      const { service, repo } = createService();
      const def = service.job<{ userId: string; data: string }>({
        name: "myJob",
        meta: (payload) => ({ userId: payload.userId }),
      });

      await def.trigger({ userId: "user-1", data: "test" });

      expect(repo.added).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "user-1",
          jobId: "job-1",
          jobName: "myJob",
          queueName: "fast",
        })
      );
    });

    it("uses custom id function when provided", async () => {
      const { service } = createService();
      const def = service.job<{ key: string }>({
        name: "dedupJob",
        id: (payload) => `dedup-${payload.key}`,
      });

      await def.trigger({ key: "abc" });

      expect(mockQueueAdd).toHaveBeenCalledWith(
        "dedupJob",
        { key: "abc" },
        expect.objectContaining({ jobId: "dedup-abc" })
      );
    });

    it("resolves meta from TriggerOverrides over meta function", async () => {
      const { service, repo } = createService();
      const def = service.job({
        name: "metaJob",
        meta: () => ({ userId: "from-payload", tags: ["auto"] }),
      });

      await def.trigger({}, { userId: "override-user", tags: ["manual"] });

      expect(repo.added).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "override-user",
          tags: ["manual"],
        })
      );
    });

    it("merges options in correct priority order", async () => {
      const { service } = createService();
      const def = service.job({
        name: "mergeTest",
        queue: "fast",
        jobOptions: { priority: 5 },
      });

      await def.trigger({}, { jobOptions: { priority: 1 } });

      expect(mockQueueAdd).toHaveBeenCalledWith(
        "mergeTest",
        {},
        expect.objectContaining({ priority: 1 })
      );
    });

    it("awaitable trigger calls waitUntilFinished", async () => {
      mockWaitUntilFinished.mockResolvedValue("result-data");

      const { service } = createService();
      const def = service.job<Record<string, never>>({
        name: "awaitJob",
        awaitable: true,
        timeout: 5_000,
      });

      const result = await def.trigger({});

      expect(mockWaitUntilFinished).toHaveBeenCalled();
      expect(result).toBe("result-data");
    });

    it("fire-and-forget trigger returns job id", async () => {
      const { service } = createService();
      const def = service.job({ name: "fireJob" });

      const result = await def.trigger({ data: "test" });

      expect(result).toBe("job-1");
      expect(mockWaitUntilFinished).not.toHaveBeenCalled();
    });
  });

  describe("triggerMany()", () => {
    it("uses addBulk and repository.addedMany for batch inserts", async () => {
      const { service, repo } = createService();
      const def = service.job({ name: "batchJob" });

      const jobIds = await def.triggerMany([{ a: 1 }, { a: 2 }]);

      expect(jobIds).toEqual(["job-1", "job-2"]);
      expect(mockQueueAddBulk).toHaveBeenCalledTimes(1);
      expect(mockQueueAddBulk).toHaveBeenCalledWith([
        expect.objectContaining({ name: "batchJob", data: { a: 1 } }),
        expect.objectContaining({ name: "batchJob", data: { a: 2 } }),
      ]);
      expect(repo.addedMany).toHaveBeenCalledWith(
        [
          expect.objectContaining({ jobName: "batchJob", jobId: "job-1", input: { a: 1 } }),
          expect.objectContaining({ jobName: "batchJob", jobId: "job-2", input: { a: 2 } }),
        ],
        expect.objectContaining({ triggeredAt: expect.any(Date) })
      );
    });

    it("skips only bulk rows whose timestamp predates the trigger", async () => {
      jest.useFakeTimers({ now: 1_800_000_000_000 });
      mockQueueAddBulk.mockResolvedValue([
        { id: "job-1", timestamp: Date.now() - 60_000 },
        { id: "job-2", timestamp: Date.now() },
      ]);
      const { service, repo } = createService();
      const def = service.job({ name: "batchJob" });

      await def.triggerMany([{ a: 1 }, { a: 2 }]);

      expect(repo.addedMany).toHaveBeenCalledWith(
        [expect.objectContaining({ jobId: "job-2" })],
        expect.objectContaining({ triggeredAt: expect.any(Date) })
      );
    });
  });

  describe("dedupe-aware trigger()", () => {
    it("passes triggeredAt to repository.added for fresh jobs", async () => {
      jest.useFakeTimers({ now: 1_800_000_000_000 });
      mockQueueAdd.mockResolvedValue({ id: "job-1", timestamp: Date.now() });
      const { service, repo } = createService();
      const def = service.job({ name: "freshJob" });

      await def.trigger({ data: 1 });

      expect(repo.added).toHaveBeenCalledWith(
        expect.objectContaining({ jobId: "job-1", triggeredAt: new Date() })
      );
    });

    it("skips repository.added for a timestamp older than the trigger", async () => {
      jest.useFakeTimers({ now: 1_800_000_000_000 });
      mockQueueAdd.mockResolvedValue({ id: "job-1", timestamp: Date.now() - 60_000 });
      const { service, repo } = createService();
      const def = service.job<{ key: string }>({
        name: "dedupJob",
        id: (p) => `dedup-${p.key}`,
      });

      const jobId = await def.trigger({ key: "abc" });

      expect(jobId).toBe("job-1");
      expect(repo.added).not.toHaveBeenCalled();
    });
  });

  describe("reconciliation", () => {
    it("defines the reconcile cron by default and skips it when disabled", () => {
      const { service } = createService();
      expect(service.reconcileCron?.cronName).toBe("workflow.reconcile");
      expect(service.reconcileCron?._handler).toBeDefined();

      const repo = createMockRepository();
      const disabled = new WorkflowService(repo, {
        connection: { duplicate: mockDuplicate, disconnect: mockDisconnect } as unknown as IORedis,
        prefix: "m5kdev-test-local",
        queues: { fast: {} },
        defaultQueue: "fast",
        reconcile: { enabled: false },
      });
      expect(disabled.reconcileCron).toBeUndefined();
    });

    it("marks rows failed when the job is missing from Redis", async () => {
      const { service, repo } = createService();
      repo.listStale = jest
        .fn()
        .mockResolvedValue(
          ok([{ ...run, jobId: "gone-1", queueName: "fast", jobName: "lostJob" }])
        );
      mockQueueGetJob.mockResolvedValue(undefined);

      await service.reconcile();

      expect(repo.failed).toHaveBeenCalledWith(
        expect.objectContaining({
          jobId: "gone-1",
          queueName: "fast",
          error: "reconciled: job missing from Redis",
        })
      );
    });

    it("adopts the terminal state from Redis for completed jobs", async () => {
      const { service, repo } = createService();
      repo.listStale = jest
        .fn()
        .mockResolvedValue(
          ok([{ ...run, jobId: "done-1", queueName: "fast", jobName: "slowJob" }])
        );
      mockQueueGetJob.mockResolvedValue({
        name: "slowJob",
        returnvalue: { ok: true },
        getState: jest.fn().mockResolvedValue("completed"),
      });

      await service.reconcile();

      expect(repo.completed).toHaveBeenCalledWith(
        expect.objectContaining({ jobId: "done-1", queueName: "fast", output: { ok: true } })
      );
    });

    it("touches rows whose jobs are still waiting in Redis", async () => {
      const { service, repo } = createService();
      repo.listStale = jest
        .fn()
        .mockResolvedValue(
          ok([{ ...run, jobId: "wait-1", queueName: "fast", jobName: "queuedJob" }])
        );
      repo.touch = jest.fn().mockResolvedValue(ok(undefined));
      mockQueueGetJob.mockResolvedValue({
        name: "queuedJob",
        getState: jest.fn().mockResolvedValue("waiting"),
      });

      await service.reconcile();

      expect(repo.touch).toHaveBeenCalledWith("wait-1", "fast");
    });
  });

  describe("queue inspection", () => {
    it("getQueues returns all configured queue names", () => {
      const { service } = createService();
      expect(service.getQueues()).toEqual(expect.arrayContaining(["fast", "slow"]));
    });

    it("getBullMqQueues returns one Queue per configured name in sorted order", () => {
      const { service } = createService();
      const queues = service.getBullMqQueues();
      expect(queues.map((queue) => queue.name)).toEqual(["fast", "slow"]);
      expect(queues[0]).toBe(mockQueues.get("fast"));
      expect(queues[1]).toBe(mockQueues.get("slow"));
    });

    it("getJobCounts delegates to the queue", async () => {
      mockQueueGetJobCounts.mockResolvedValue({ active: 2, waiting: 5 });
      const { service } = createService();

      const counts = await service.getJobCounts("fast");
      expect(counts).toEqual({ active: 2, waiting: 5 });
    });

    it("getJobCounts throws for unknown queue", async () => {
      const { service } = createService();
      await expect(service.getJobCounts("unknown")).rejects.toThrow();
    });
  });

  describe("read/list", () => {
    it("returns the owned run and propagates a missing run", async () => {
      const { service, repo } = createService();
      const input = { jobId: "j1", userId: "u1" };
      expect((await service.read(input))._unsafeUnwrap()).toEqual(run);
      expect(repo.read).toHaveBeenCalledWith(input);

      const missing = new ServerError({ code: "NOT_FOUND" });
      repo.read.mockResolvedValueOnce(err(missing));
      expect((await service.read({ ...input, userId: "other" }))._unsafeUnwrapErr()).toBe(missing);
      expect(repo.read).toHaveBeenLastCalledWith({ jobId: "j1", userId: "other" });
    });

    it("returns filtered runs and propagates list failures", async () => {
      const { service, repo } = createService();
      const input = { userId: "u1", jobName: "report" };
      expect((await service.list(input))._unsafeUnwrap()).toEqual([run]);
      expect(repo.list).toHaveBeenCalledWith(input);

      const failure = new ServerError({ code: "INTERNAL_SERVER_ERROR" });
      repo.list.mockResolvedValueOnce(err(failure));
      expect((await service.list(input))._unsafeUnwrapErr()).toBe(failure);
    });
  });

  describe("close()", () => {
    function expectClosed() {
      expect(mockDisconnect).toHaveBeenCalledTimes(1);
      for (const name of ["fast", "slow"]) {
        for (const resource of [mockQueues.get(name), mockEvents.get(name)]) {
          expect(resource?.close).toHaveBeenCalledTimes(1);
          expect(resource?.close.mock.invocationCallOrder[0]).toBeLessThan(
            mockDisconnect.mock.invocationCallOrder[0]
          );
        }
      }
    }

    it("closes all queues, events, and disconnects redis", async () => {
      const { service } = createService();
      await service.close();
      expectClosed();
    });

    it("waits for workers before closing queues, events and Redis", async () => {
      const { service } = createService();
      service._createWorker("fast", jest.fn());
      service._createWorker("slow", jest.fn());
      const pending = Promise.withResolvers<void>();
      workerCloseMocks[1].mockReturnValueOnce(pending.promise);
      const closing = service.close();
      try {
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(workerCloseMocks).toHaveLength(2);
        for (const close of workerCloseMocks) expect(close).toHaveBeenCalledTimes(1);
        for (const resource of [...mockQueues.values(), ...mockEvents.values()]) {
          expect(resource.close).not.toHaveBeenCalled();
        }
        expect(mockDisconnect).not.toHaveBeenCalled();
      } finally {
        pending.resolve();
        await closing;
      }
      expectClosed();
    });
  });

  describe("lifecycle listeners", () => {
    it("attaches active/completed/failed listeners to QueueEvents", () => {
      createService();

      const eventNames = mockEvents.get("fast")?.on.mock.calls.map((call: unknown[]) => call[0]);
      expect(eventNames).toContain("active");
      expect(eventNames).toContain("completed");
      expect(eventNames).toContain("failed");
    });

    it("active listener passes userId from job.data to repository.started when present", async () => {
      const { repo } = createService();
      mockQueueGetJob.mockResolvedValue({
        name: "myJob",
        data: { userId: "user-42", x: 1 },
        getState: jest.fn().mockResolvedValue("active"),
      });

      const activeEntry = mockEvents.get("fast")?.on.mock.calls.find((c) => c[0] === "active");
      expect(activeEntry).toBeDefined();
      const activeHandler = activeEntry?.[1] as (ev: { jobId: string }) => void;

      activeHandler({ jobId: "bull-1" });
      await new Promise<void>((resolve) => setImmediate(resolve));

      expect(repo.started).toHaveBeenCalledWith({
        jobId: "bull-1",
        jobName: "myJob",
        queueName: "fast",
        userId: "user-42",
      });
    });

    it("active listener skips started when job is no longer active (race with failed)", async () => {
      const { repo } = createService();
      mockQueueGetJob.mockResolvedValue({
        name: "myJob",
        data: { userId: "user-42" },
        getState: jest.fn().mockResolvedValue("failed"),
      });

      const activeEntry = mockEvents.get("fast")?.on.mock.calls.find((c) => c[0] === "active");
      const activeHandler = activeEntry?.[1] as (ev: { jobId: string }) => void;

      activeHandler({ jobId: "bull-1" });
      await new Promise<void>((resolve) => setImmediate(resolve));

      expect(repo.started).not.toHaveBeenCalled();
    });
  });
});
