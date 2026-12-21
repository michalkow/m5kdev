---
sidebar_label: API reference
---

# Workflow API reference

## Module configuration

Pass these options to `new WorkflowModule(config)` and supply Redis through
`createBackendApp`. Include the `workflows` table in the app schema.

| Option | Meaning |
| --- | --- |
| `queues`, `defaultQueue` | Required map of named queues and the name to use when a job omits `queue`. Set a positive `concurrency` on each worker queue, for example `{ main: { concurrency: 1 } }` for one job at a time. Supply BullMQ job defaults through `defaultJobOptions` and worker settings such as the rate limiter through `defaultWorkerOptions`. |
| `defaults` | Shared `timeout` in milliseconds and `jobOptions`. The built-in wait timeout is 60,000 ms. |
| `namespace`, `boardPath` | tRPC defaults to `workflow`. Admin Bull Board defaults to `/admin/queues`. Set the path to `null` to disable the board. |
| `prefix`, `schedulers` | Redis namespace defaults to the app slug plus a hyphen and environment. Scheduler ownership defaults to the environment that owns the database. |
| `reconcile` | Optional `enabled`, cron `pattern`, `queue`, `graceSeconds` and `batch` for recovering missed state changes. |

## Define and trigger work

| Call or option | Contract |
| --- | --- |
| `workflow.job({ name, queue?, … })` | Define a named job. `queue` must be configured. `id(payload)` supplies a deterministic queue job id. `meta(payload)` supplies optional `userId` and `tags`. |
| `.input(schema, validate?)` | Types the job's `data` property. Passing `true` parses that property inside the worker. Validate untrusted input at the producer as well. |
| `.output(schema, validate?)` | Types a successful handler result. Passing `true` also parses the output at execution. |
| `.handle(fn)` | Attach the worker implementation. A job with an output schema returns a service Result. A job without an output uses an async void handler. |
| `.trigger(payload, overrides?)` | Promise of a job id by default. With `awaitable: true`, resolves to the job output (or `null` for no output). |
| `.triggerMany(payloads, overrides?)` | Bulk enqueue. Returns an array of ids or awaited outputs in input order. `awaitConcurrency` limits concurrent waits, default 10. |
| Trigger overrides | Optional `{ jobOptions, userId, tags }`. Job options override definition, queue and module defaults for this enqueue. |
| `retries`, `jobOptions.attempts` | The job or cron's `retries` sets BullMQ's **total attempts** when the definition omits `jobOptions.attempts`. |
| `workflow.cron({ name, pattern, queue?, … }).handle(fn)` | Define scheduled work with a no-argument handler. Supports job and worker options. |

See [Jobs, retries and schedules](./jobs.md) for a typed result, retry policy and cron example.

## Read a run

| Signed-in query | Input | Success value |
| --- | --- | --- |
| `workflow.read` | `{ jobId }`, the returned queue job id. | One owned run. |
| `workflow.list` | `{}` or `{ jobName?, status? }`. `status` is an array of `queued`, `running`, `completed` or `failed`. | Array of the caller's matching runs. |
| `workflow.statuses` | `{ jobIds: string[] }` with one to 50 nonempty IDs. | One `{ jobId, status, finishedAt }` per ID in request order. |

Only `statuses` is exposed through MCP as `workflow_get_status`. Each ID must
belong to the authenticated User in the current Deployment environment.
The query checks ownership across Organizations. A client with this tool
and a job ID can see the same User's progress and finish time for another
Organization in that environment. If your application restricts a connection
to particular Organizations, exclude this tool from its catalog and invocation
path. Expose a product status query that checks the connection’s current
Organization and Membership permissions instead.

Unknown or inaccessible IDs return `unavailable` with a null finish time.
The stored status may lag the queue. Use a bounded wait between checks.

For `read` and `list`, a run includes `id` (database row id), `jobId`, `jobName`, `queueName`,
`status`, `input`, `output`, `error`, `retries`, `tags` and timestamps.
The transport derives the user id from the actor. On the server, supply
`userId` explicitly when calling `workflow.read` or `workflow.list`.

## Inspect the queue on the server

Use `getQueues()` for names and `getBullMqQueues()` for sorted BullMQ Queue
instances. `getJobCounts(queueName)` returns counts by state.
`getJob(queueName, jobId)` looks up a queue job. Use
`getJobs(queueName, status, start?, end?)` for a range in one queue state
(`active`, `waiting`, `delayed`, `completed` or `failed`). BullMQ's
retention controls availability here. The Kernel closes workers and connections
on shutdown.

[Back to the guide](./index.md)
