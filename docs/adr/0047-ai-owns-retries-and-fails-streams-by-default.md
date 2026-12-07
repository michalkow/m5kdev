# AI owns retries and fails streams by default

The framework's managed model-execution layer owns transport retry and ordered fallback. By default retry the primary model once for transient/network/rate-limit failures, then try each remaining declared model once without cycling. Authentication, invalid configuration, cancellation, and allowance rejection are terminal. Prompt factories may explicitly customize policy; native Mastra/SDK retry layers must not multiply it. Structured-output validation and any corrective generations follow the separately declared validation/repair contract in [ADR-0046](0046-ai-separates-safe-and-strict-output-validation.md).

Streaming defaults to a failed operation when generation fails, rather than returning a partial output as a successful answer. Stream live as tentative output; on failure the supported frontend discards the failed assistant draft and displays an error. An explicit partial-preservation option retains the draft visibly marked incomplete. Do not buffer the entire response as the default streaming implementation.

Preserve native Mastra Thread-history semantics and mark the operation failed. Discarding a UI draft does not promise deletion of persisted messages or rollback of completed tool effects. Do not automatically delete Thread records or undo tools on stream failure; bytes already delivered cannot be recalled.

Frontend support covers the existing Conversation integration and a reusable headless stream hook for app-specific screens receiving text, structured data, and progress events. Reuse native SDK transport adapters where possible and apply the same completion/error/partial-output policy. Errors after native stream acquisition use that terminal stream contract rather than a retroactive acquisition `ServerResult`.

## Considered Options

- **Unbounded/cyclic model rotation** — rejected: the ordered model plan has a finite visible execution path.
- **Retries at multiple execution layers** — rejected: native Agent behavior remains available while managed retry policy has one owner.
- **Preserve partial output by default** — rejected: callers should receive failure unless partial preservation was explicitly requested.
- **Buffer every stream until success** — rejected: live display with explicit failed-draft handling preserves progressive streaming.
- **Treat stream failure as a transaction rollback** — rejected: native Memory persistence and committed tool effects have their own semantics.
