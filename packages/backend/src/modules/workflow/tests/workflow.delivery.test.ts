import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

describe("workflow exception delivery", (): void => {
  it("sends one terminal client failure through the real PostHog SDK", (): void => {
    // Run outside Jest so the SDK uses its native transport and process hooks.
    const output = execFileSync(
      process.execPath,
      [
        "--import",
        require.resolve("tsx"),
        "-e",
        `
        const { createServer } = require("node:http");
        const { gunzipSync } = require("node:zlib");
        const { initPosthog, shutdownPosthog } = require("./src/lib/posthog.ts");
        const { ServerError } = require("./src/utils/errors.ts");
        const { WorkflowRegistry } = require("./src/modules/workflow/workflow.registry.ts");
        void (async () => {
          const events = [];
          const collector = createServer((req, res) => {
            const chunks = [];
            req.on("data", chunk => chunks.push(chunk));
            req.on("end", () => {
              let body = Buffer.concat(chunks);
              if (req.headers["content-encoding"] === "gzip") body = gunzipSync(body);
              events.push(...JSON.parse(body).batch);
              res.end("{}");
            });
          });
          await new Promise(resolve => collector.listen(0, "127.0.0.1", resolve));
          try {
            const client = initPosthog({
              apiKey: "phc_workflow_test",
              host: "http://127.0.0.1:" + collector.address().port,
            });
            const listeners = new Map();
            const registry = new WorkflowRegistry({
              _createWorker: () => ({ on: (event, handler) => listeners.set(event, handler) }),
              _getJobSchedulers: async () => [],
              closeWorkers: async () => {},
            });
            registry.register({
              jobName: "import", queueName: "main",
              _config: { workerOptions: {}, timeout: 1000 },
            }, async () => {});
            await registry.start();
            const job = {
              id: "job-1", name: "import", data: { organizationId: "org-1" },
              opts: { attempts: 2 }, attemptsMade: 1,
            };
            const error = new ServerError({
              code: "BAD_REQUEST", message: "KSeF credentials were rejected",
              context: { ksefEnvironment: "integration" },
            });
            listeners.get("failed")(job, error);
            await client.flush();
            const beforeTerminal = events.length;
            listeners.get("failed")({ ...job, attemptsMade: 2, finishedOn: Date.now() }, error);
            await shutdownPosthog();
            await registry.stop();
            console.log(JSON.stringify({ beforeTerminal, events }));
          } finally {
            await new Promise(resolve => collector.close(resolve));
          }
        })().catch(error => { console.error(error); process.exitCode = 1; });
      `,
      ],
      {
        cwd: resolve(__dirname, "../../../.."),
        env: { PATH: process.env.PATH, HOME: process.env.HOME, LOG_LEVEL: "silent" },
        encoding: "utf8",
        timeout: 15_000,
      }
    );
    const delivery = JSON.parse(output);
    expect(delivery.beforeTerminal).toBe(0);
    expect(delivery.events).toHaveLength(1);
    expect(delivery.events[0]).toMatchObject({
      event: "$exception",
      properties: {
        code: "INTERNAL_SERVER_ERROR",
        layer: "workflow",
        "organization.id": "org-1",
        context: {
          queue: "main",
          jobName: "import",
          jobId: "job-1",
          attemptsMade: 2,
          ksefEnvironment: "integration",
        },
        $exception_list: expect.arrayContaining([
          expect.objectContaining({ value: "KSeF credentials were rejected" }),
        ]),
      },
    });
  });
});
