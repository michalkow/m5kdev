---
sidebar_label: Operation status
---

# Track long-running work

Use Workflow to show the status of a queued task.

## Follow one export

Use a regular [Workflow job](../workflow/index.md#defining-jobs) so the start
request can return immediately. Associate the job with the signed-in user for
its status to appear in their history. In the service that starts the export,
`exportReport` is the registered job and `reportId` identifies a report the
actor can access.

```ts
const jobId = await this.exportReport.trigger({ reportId }, { userId: ctx.actor.userId });
```

Return that job id to the screen through the app's start operation. Keeping
the id lets the user reopen the screen without starting another export.

## Show progress and recover after reconnecting

With the signed-in client, query the run by its queue job id. To restore a
list of active exports, filter by the name used when defining the job.

```ts
const run = await client.workflow.read.query({ jobId });
const active = await client.workflow.list.query({
  jobName: "reports.export",
  status: ["queued", "running"],
});
```

Show the queued or running state until the work finishes. On completion,
read the typed result expected by your app after validating `run.output`.
On failure, show an actionable message and check the recorded error before
offering another attempt. Refresh the query when a
[server event arrives](../server-events/index.md#shared-contract) and after
a reconnect. [Operation status API reference](./api.md)
