---
sidebar_label: Operation status
---

# Track long-running work

Use Workflow to show the status of a queued task.

Read a run by id with `workflow.read`, or list runs with `workflow.list`.
Display the persisted status as the run moves from queued to running and then
to completed or failed. A web client can refresh the relevant query when it
receives a server event from the job.

The frontend `modules/operations` directory reserves space for future hooks.
The current public APIs are [Workflow](../workflow/index.md) and
[Server events](../server-events/index.md).
