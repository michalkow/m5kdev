---
sidebar_label: Jobs, retries and schedules
---

# Choose how a job runs

Use an ordinary job when the caller can continue with a job id. Make a job
awaitable when the caller needs its result before proceeding. Use a cron for
work initiated by the clock. All three need a configured queue and a registered
handler before workers start. [Register a queue](./index.md#registration)

## Wait for a typed result

This example belongs in a service constructor. The job counts words so you can
try the entire round trip without another integration. Store the definition on
the service instance for the Kernel to discover. Define it once at startup.

```ts
import { ok } from "neverthrow";
import { z } from "zod";

const input = z.object({ text: z.string() });
this.countWords = this.service.workflow
  .job<{ data: z.infer<typeof input> }>({
    name: "notes.count-words",
    awaitable: true,
    timeout: 15_000,
  })
  .input(input, true)
  .output(z.object({ words: z.number().int() }), true)
  .handle(async ({ data }) => ok({ words: data.text.match(/\S+/g)?.length ?? 0 }));
```

From a caller holding that service, run
`await notes.countWords.trigger({ data: { text: "release notes" } })`.
It resolves to `{ words: 2 }`. A worker failure or expired wait rejects the
Promise. The timeout bounds the caller's wait. A job already queued can
still finish. For a job that must appear in a user's history, include a
trusted `userId` in the job metadata. [Client status queries](./api.md#read-a-run)

## Retry a job without repeating its side effects

Give an operation a stable id when the producer might enqueue it again.
For example, give each revision of a report its own delivery id:

```ts
const deliveryId = ({ reportId, revision }: { reportId: string; revision: number }) =>
  `report-${reportId}-${revision}`;
```

Pass `id: deliveryId` when defining the job.
BullMQ reuses the id while it retains the earlier job. A later enqueue can
run again after removal. If the run writes a record or sends through a
provider, use the same domain key for that side effect where possible.

Set `jobOptions: { attempts: 3, backoff: { type: "exponential", delay: 1000 } }`
for up to three total attempts with backoff. Returning an error Result from
a typed handler or throwing a service error fails the attempt. For a void
handler, inspect a called service's Result and throw its error before
returning. Otherwise the handler may complete despite a failed operation.

## Register a recurring job

In a module's `workflows(ctx)` hook, define a cron on the injected Workflow
runtime and register the handler. Here `reports.expireDue()` is the app
service that finds and expires due reports.

```ts
if (!ctx.workflow) throw new Error("Report expiry requires Workflow");
const { service: workflow, registry } = ctx.workflow;
const expireReports = workflow.cron({
  name: "reports.expire",
  pattern: "0 * * * *",
}).handle(async () => {
  const expired = await reports.expireDue();
  if (expired.isErr()) throw expired.error;
});
registry.registerService({ expireReports });
```

This schedule runs at the top of each hour. A cron handler receives no
payload. The scheduler uses the deployment's Redis prefix and runs by default
where the environment owns its database. Canary shares Production's database,
so its workers can process explicitly queued jobs while its schedules stay off.

## Diagnose a missing or stale run

| Symptom | What to check |
| --- | --- |
| The enqueue returns an id, but nothing processes it. | Check worker startup, the handler's registration, queue name and Redis prefix. The producer and worker must use the same queue and environment. |
| Bull Board shows a job, but the user's history is empty. | Check the `userId` supplied by `meta(payload)` or the trigger override. The client can read only its own persisted rows. |
| A wait expired, but the work may have succeeded. | Inspect the retained job or persisted run before enqueueing again. |
| The database shows an earlier state after a restart. | Queue events update the row. The default reconciliation cron checks up to 100 stale rows every five minutes, with a 60-second grace period. |

[Queue and job API reference](./api.md)
