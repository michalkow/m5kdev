---
sidebar_label: Workflow
---

# Run a background job

Use Workflow for work that should continue after a request returns. BullMQ executes jobs on Redis and the app records each run so the client can show its status.

Use [Jobs, retries and schedules](./jobs.md) for awaitable results, repeat
delivery and cron setup. The [Workflow API reference](./api.md) lists builder
methods, queue options and the client status queries.

For multi-stage jobs, [trace and resume paid work](./recovery.md).

## Register a queue {#registration}

Configure Redis at the app root. In an app with Auth and Email, add Workflow
to the existing module array:

```ts
import { WorkflowModule } from "@m5kdev/backend/modules/workflow/workflow.module";

const workflow = new WorkflowModule({
  queues: { main: { concurrency: 5 } },
  defaultQueue: "main",
});
```

## Define and trigger a job {#defining-jobs}

In an app service with Workflow and Auth injected, define a job in the service
constructor. This example tells one user when a background check has finished:

```ts
this.ping = this.service.workflow
  .job<{ userId: string }>({
    name: "demo.ping",
    meta: ({ userId }) => ({ userId }),
  })
  .handle(async ({ userId }) => {
    this.service.auth.userEmit({
      userId, resource: "workflow", id: "demo.ping",
      change: "updated", organizationId: null,
    });
  });
```

Call `await this.ping.trigger({ userId: ctx.actor.userId })` from the
authenticated procedure to get a job id. Queue ids and typed input. Reload
resources and check access in the service that performs the job.

## Read the result {#notifying-the-ui}

The signed-in client calls `workflow.read` or `workflow.list` to read its own
runs. Status moves from queued to running, then completed or failed. Mount a
[Server event handler](../server-events/index.md) to invalidate the relevant
query on completion. Admins can inspect Bull Board under `/admin/queues`.
Set `boardPath` to change the path or `null` to disable it.

## Schedule work for a product or brand {#experience-references-in-delayed-communication}

Workflow remains presentation-neutral. A job that sends branded mail carries the
already validated Experience id with its existing resource ids; other jobs do not
need website context. Never enqueue a request, session, descriptor, role, recipient
profile or Entitlement snapshot.

```ts
import { experienceIdSchema } from "@m5kdev/commons/modules/app/experience.schema";
import { z } from "zod";

const reportInput = z.object({
  userId: z.string().min(1),
  organizationId: z.string().min(1),
  reportId: z.string().min(1),
  experienceId: experienceIdSchema.optional(),
}).strict();
type ReportJob = { data: z.infer<typeof reportInput> };

// Inside the module workflows(ctx) hook:
if (!ctx.workflow) throw new Error("Workflow runtime is required");
const { service: workflow, registry } = ctx.workflow;
const deliver = workflow.job<ReportJob>({ name: "app.report-ready" })
  .input(reportInput, true)
  .handle(async ({ data }) => {
    const sent = await reports.deliverReadyReport(data);
    if (sent.isErr()) throw sent.error;
  });
// Register in the module's workflows hook. Service-owned definitions with
// .handle are discovered by the normal Kernel composition.
registry.registerService({ deliver });

// Request producer: requestContext.experience is an approved descriptor.
await deliver.trigger({ data: reportInput.parse({
  userId, organizationId, reportId, experienceId: requestContext.experience?.id,
}) });
```

With this validation option, `.input(schema, true)` validates **payload.data**
when the worker executes. Parse raw input at enqueue too. A flat payload is
supported for existing jobs that do not use this data-validation shape.

The owning `deliverReadyReport` service reloads the current User, Organization,
Membership, report and saved locale, applies live scope/Grants/Entitlements and
expiry checks, then calls `email.resolveCommunicationExperience`. A bound id
wins over policy but is re-resolved against the worker's current deployment.
Scheduled/admin/webhook handlers without an initiating website construct trusted
communication context from those current resource ids; they do not accept a
browser-provided recipient/brand hint. Use the same resolved descriptor for
related links and the existing send method. See [Email policy](/modules/email).

If an Experience was removed/disabled while work waited, the operation fails;
policy does not replace that explicit reference. Keep referenced ids configured
until pending work is drained or explicitly migrated. An older job with no id
still works in the supported shorthand. Switching that deployment to an explicit
registry requires an app-owned resource/event mapping or those older jobs fail;
there is no first-entry or last-browser fallback. A Result error from a handler
fails the actual BullMQ run and is recorded by Workflow.

## Inspect failed jobs {#failure-reporting}

With PostHog initialized, a job or cron that exhausts its retries reports an
exception, including when its handler returns or throws a 4xx `ServerError`.
Jobs that BullMQ finishes early (unrecoverable errors, discarded jobs, or a
backoff strategy returning `-1`) also report without waiting for unused retries.
Those errors are wrapped as internal workflow failures with their original cause
and context, plus the queue, job name, job ID and attempt count. Intermediate
retry attempts only log warnings. Interactive request error handling is unchanged.

<span id="service-api" />

See the [Workflow API reference](./api.md) for the job builder, trigger return
values, the shape of a persisted run and server-side queue inspection.

## Check progress from an MCP client

Keep the job IDs returned by the operation. Call `workflow_get_status` with
`{ "jobIds": ["job-a", "job-b"] }` to check both jobs. Check again only
for queued or running jobs. For completed jobs, use the originating
operation's result lookup. A failed job needs review before retrying.
The response omits job inputs, outputs and internal error messages.
