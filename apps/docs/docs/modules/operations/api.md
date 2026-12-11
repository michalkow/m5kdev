---
sidebar_label: API reference
---

# Operation status API reference

The [Workflow router](../workflow/api.md#read-a-run) owns operation status.
[Follow an export](./index.md#follow-one-export) to connect the producer's job
id to the screen.

| Call | Input | Result |
| --- | --- | --- |
| `job.trigger(payload, { userId })` | Server-side job definition with the default `awaitable: false`. Use the authenticated user's id. | Promise of the queue job id. |
| `workflow.read` | Signed-in query, `{ jobId }` | One run owned by the caller in this environment. Returns `NOT_FOUND` if no such run is visible. |
| `workflow.list` | Signed-in query, `{ jobName?, status? }`. Pass an array of statuses, or `{}` for all owned runs. | Array of matching runs. |

## Run fields

| Field | How to use it |
| --- | --- |
| `jobId` / `id` | Use `jobId` for the status query. `id` identifies the database row. |
| `jobName`, `queueName`, `tags` | Identify the operation, queue and optional app labels. |
| `status` | `queued`, `running`, `completed` or `failed`. |
| `input` / `output` | Values specific to the job. The shared schema exposes them as `unknown`. |
| `error`, `retries` | Nullable failure text and the recorded retry count. |
| `createdAt`, `updatedAt`, `processedAt`, `finishedAt` | Creation and update dates. Processing and completion dates can be null. |

If a run appears stale, check [queue events and reconciliation](../workflow/jobs.md#diagnose-a-missing-or-stale-run).
