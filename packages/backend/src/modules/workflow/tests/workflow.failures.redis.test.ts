import { UnrecoverableError } from "bullmq";
import IORedis from "ioredis";
import { ok } from "neverthrow";
import { ServerError, setErrorReporter } from "../../../utils/errors";
import { WorkflowRegistry } from "../workflow.registry";
import type { WorkflowRepository } from "../workflow.repository";
import { WorkflowService } from "../workflow.service";

const redisUrl = process.env.TEST_REDIS_URL;
const describeWithRedis = redisUrl ? describe : describe.skip;

describeWithRedis("terminal workflow reporting on real BullMQ", (): void => {
  it.each(["unrecoverable", "discard", "backoff", "exhausted"] as const)(
    "reports a %s failure exactly once",
    async (mode): Promise<void> => {
      const previousReporter = globalThis.m5ErrorReporter;
      const connections: IORedis[] = [];
      function track(connection: IORedis): IORedis {
        const duplicate = connection.duplicate.bind(connection);
        connection.duplicate = (...args: Parameters<IORedis["duplicate"]>): IORedis =>
          track(duplicate(...args));
        connections.push(connection);
        return connection;
      }
      const connection = track(new IORedis(redisUrl, { maxRetriesPerRequest: null }));
      // Persistence is an external boundary; exercise real queues and workers.
      const repository = new Proxy(
        {},
        { get: () => async () => ok(undefined) }
      ) as WorkflowRepository;
      const service = new WorkflowService(repository, {
        connection,
        prefix: `failure-test-${process.pid}-${mode}`,
        queues: { main: { concurrency: 1 } },
        defaultQueue: "main",
        reconcile: { enabled: false },
      });
      const registry = new WorkflowRegistry(service);
      const captures: unknown[] = [];
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const delivered = new Promise<void>((resolve, reject): void => {
        timeout = setTimeout(() => reject(new Error("Missing terminal exception")), 5_000);
        setErrorReporter({
          captureException(error, properties): string {
            captures.push({ error, properties });
            resolve();
            return "terminal-event";
          },
        });
      });
      // Discard is a BullMQ processor decision on that attempt's Job instance.
      const createWorker = service._createWorker.bind(service);
      service._createWorker = (name, processor, options) =>
        createWorker(
          name,
          async (job, token, signal) => {
            if (mode === "discard") job.discard();
            return processor(job, token, signal);
          },
          options
        );
      const failure =
        mode === "unrecoverable"
          ? new UnrecoverableError("terminal failure")
          : new ServerError({ code: "BAD_REQUEST", message: "terminal failure" });
      const definition = service.job<{ organizationId: string }>({
        name: "import",
        retries: 3,
        ...(mode === "backoff"
          ? {
              jobOptions: { backoff: { type: "stop" } },
              workerOptions: { settings: { backoffStrategy: () => -1 } },
            }
          : {}),
      });
      registry.register(definition, async (): Promise<void> => {
        throw failure;
      });
      try {
        await registry.start();
        await definition.trigger({ organizationId: "org-1" });
        await delivered;
        expect(captures).toEqual([
          {
            error: expect.objectContaining({ cause: failure }),
            properties: expect.objectContaining({
              "organization.id": "org-1",
              context: expect.objectContaining({
                queue: "main",
                jobName: "import",
                attemptsMade: mode === "exhausted" ? 3 : 1,
              }),
            }),
          },
        ]);
      } finally {
        if (timeout) clearTimeout(timeout);
        await registry.stop();
        await service.close();
        for (const client of connections) client.disconnect();
        setErrorReporter(previousReporter);
      }
    }
  );
});
