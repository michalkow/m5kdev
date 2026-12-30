---
sidebar_label: Resume paid work
---

# Resume paid work after a failure

Save research before extracting an object so a retry can start with the saved answer.
In the service that owns the job, load the checkpoint for the same run and input revision.
Here `store` is the application's repository and its methods reject on failure.

```ts
import { withSpan } from "@m5kdev/backend/utils/telemetry";

const stage = <T>(name: string, run: () => Promise<T>) =>
  withSpan({ name, attributes: { "workflow.run.id": runId }, captureContent: false }, run);

let notes = await store.loadNotes(runId);
if (notes == null) {
  const result = await stage("research.generate", () =>
    ai.generateText(createResearchPrompt(input), attribution));
  if (result.isErr()) return result;
  notes = result.value;
  await stage("research.save", () => store.saveNotes(runId, result.value));
}
const extraction = createExtractionPrompt(notes);
const assessment = await stage("research.extract", () =>
  ai.generateObject(extraction, attribution));
if (assessment.isErr()) return assessment;
await stage("assessment.save", () => store.complete(runId, assessment.value));
return assessment;
```

If extraction fails, the next invocation skips generation. Check the stage spans by run ID.
For a single AI Operation with shared admission, pass optional awaited callbacks as the
third argument to `generateExtractedObject`. A failed save stops the operation.

```ts
await ai.generateExtractedObject(prompt, attribution, {
  onTextGenerated: async ({ text, metadata }) => store.saveNotes(runId, text, metadata),
  onObjectGenerated: async ({ object }) => store.saveResult(runId, object),
});
```

## Design the checkpoint

1. Authorize the caller and claim one run revision in the repository. Include
   tenant, input revision and prompt version in its identity. Return a completed
   result immediately. Use an expiring lease with a fencing token so a stale
   worker cannot commit after another worker takes over.
2. Commit each result and its next stage together in a short transaction guarded
   by the claim. Keep provider calls outside transactions. Check cancellation
   before dispatch and pass the remaining deadline to all work including repairs.
   A worker timeout alone does not stop an outstanding provider call.
3. Save a dispatch identifier before external work. If a crash leaves payment
   uncertain, reconcile against provider records or pause for review. Use provider
   idempotency keys where supported. Protect stored content like the original input.
4. Distinguish a valid negative decision from missing evidence and a technical
   failure. Count only real negative findings toward business stopping rules.
   Bound paid attempts separately and avoid multiplying AI retries in the worker.

## Follow one run

[Configure OpenTelemetry](../../guides/telemetry-migration.md). Send only IDs in
job payloads and return a small receipt from the worker. Job spans may include
payloads and results. The service example above returns an assessment to its caller.
Use fixed stage names and an opaque run ID across retries and queues. A resumed
job may start a new trace. Query by `workflow.run.id` across traces, order stages
by time and mark reused checkpoints with a boolean attribute on the stage.
Managed language calls add child spans such as `ai.generateObject` and
`ai.attempt`. Compare requested and reported models, retry index, finish reason
and cost where reported. A successful provider span can precede a failed
validation span. The durable checkpoint determines where to resume.

`captureContent: false` omits returned values and exception details on that span.
It does not sanitize explicit attributes, enclosing spans or other exporters.
Keep prompts, URLs, generated content and raw errors out of attributes.

## Test recovery

Interrupt after each save, start a fresh worker with the same run ID and count
provider requests. A crash after saving notes must result in one total research
request. Simulate a failed save and verify extraction never starts. Race two
workers for one revision, then change the input and verify stale results are
ignored. Trace a failed extraction followed by a resume and check both attempts
are discoverable without any private content.
