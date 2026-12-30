---
sidebar_label: API reference
---

# AI API reference

Inject `ai` into the service that owns the operation. The managed calls below
return a `ServerResultAsync`. The last column describes its success value.
Pass attribution separately from the prompt: a user with an optional organization,
an organization alone, or the platform. For queued work, resolve attribution
from saved ids with `scheduledAttribution(creatorUserId?, organizationId?)`.

## Module options

For direct generation, pass the configured OpenRouter provider in
`new AIModule({ libs: { openrouter } })`. For Agents, also supply
`libs.mastra` as a factory receiving the managed model runtime.
[Register a working Agent](./agents.md#register-an-agent).

| Option | Use |
| --- | --- |
| `options.taskModels` | Set the ordered model ids per task for this app. A prompt can override the list. |
| `options.allowances` | Set default monthly USD limits by user, organization or platform. An empty object enables enforcement of entity overrides. Omit to record usage without enforcing limits. |
| `vectorStore` | Pass the app's provisioned vector store or a connection configuration. The module closes the store it creates. |
| `libs.replicate`, `enableIdeogram` | Enable the corresponding provider integration when the app needs it. |
| `namespace` | Rename the usage and allowance tRPC router (default `ai`). The chat HTTP prefix is `/ai`. |

## Generation and Agents

| Call | When to use it | Success value |
| --- | --- | --- |
| `generateText(params, attribution)` | A prompt or messages with a task. Set `removeMDash: false` to keep em dashes in the answer. | String. |
| `generateObject(params, attribution)` | A prompt with `safeSchema` and optional local `strictSchema`. | Parsed value typed from the strict schema when present, otherwise the safe schema. |
| `generateExtractedObject(params, attribution, hooks?)` | [Research and extract](./index.md#research-first-then-extract) with one prompt factory. | Parsed value typed from the extractor’s strict schema when present, otherwise its safe schema. |
| `agentGenerate(id, input, attribution, options?)` | A registered Agent with instructions and optional tools or Memory. | Native generation result, including `.text`. |
| `agentStream(id, input, attribution, options?)` | Consume a registered Agent's stream on the server. | Native Mastra stream result. For a browser, use the [chat routes](./agents.md#connect-a-chat-screen). |
| `agentObject(target, input, attribution, policy, options?)` | A registered id or a managed Agent instance with a structured output policy. | Parsed value. |
| `generateImage(params, attribution)` | An image model and image prompt. | AI SDK image generation result. |
| `generateReplicate(model, options)` / `generateTranscript(fileUrl)` | An app with a Replicate client. Transcription takes a readable media URL. | Provider output object or `{ text, metadata }` for a transcript. |
| `generateIdeogram(input)` | An app with the Ideogram service enabled and configured. | Ideogram V3 generation output. |

Use `createExtractedObjectPromptParams` from `@m5kdev/backend/modules/ai/ai.prompt`
to define both stages. `main` takes a task and a prompt or messages, with optional
system instructions. The answer is preserved verbatim by default. `extractor`
takes its own task, required `system` instructions and structured output policy.
The service supplies the answer as the extractor's prompt. Pass `abortSignal`
at the top level to cancel both stages. Main errors stop extraction. Extraction
uses the same validation errors and repair policy as `generateObject`.

### Save stage results and handle failures

Pass optional `onTextGenerated({ text, metadata })` and
`onObjectGenerated({ object, metadata })` callbacks at execution. Each runs once
on successful completion of its stage. The object has passed any strict validation
and transformations. Both callbacks are awaited. Throwing, rejecting or returning
a failed ServerResult stops the operation without retrying the callback. A saved
answer remains available even if extraction fails. See [Resume paid work](../workflow/recovery.md).

Metadata contains `operationId` and the stage's `attempts`, including retries and
repairs. Each carries its ID, execution ID, requested model and status, plus
reported model, provider, finish reason, token counts and USD cost when available.
Treat missing costs as unknown.

```ts
import { classifyAIFailure } from "@m5kdev/backend/modules/ai/ai.failure";

if (result.isErr()) {
  const kind = classifyAIFailure(result.error);
  return store.recordFailure(runId, kind);
}
```

The helper walks the cause chain of an AI error and preserves the original
ServerError. Possible kinds are `timeout`, `cancelled`, `transport`, `provider`,
`authentication`, `rate_limit`, `model_unavailable`, `allowance_exceeded`,
`output_truncated`, `content_filtered`, `safe_validation`, `strict_validation` and `unknown`.
A provider finish reason of length or content filtering fails the attempt,
even if partial text parses. Neither the checkpoint callback for that stage
nor subsequent extraction runs on incomplete output. A truncated structured
response can still use the next configured model. Content filtering is terminal. Inspect
`ai.failure.kind` on failed AI spans without recording the answer.
Only classify failed operations. A valid negative finding belongs in the
application's result. The kind does not grant another retry budget.

### Prompt options

| Option | Behavior |
| --- | --- |
| `task` | Required model list selector: `chat`, `structured` or `research`. |
| `models` | Ordered model ids for this call. Overrides the app's `options.taskModels[task]`, which overrides framework defaults. |
| `primaryRetries`, `adjustForHealth` | Primary transient retries default to one. Each fallback has one attempt. Set health adjustment to false to retain your model order. |
| `safeSchema` | Required for `generateObject`, `agentObject` and the `extractor` in `generateExtractedObject`. Describes the provider-facing shape using permissive field types. |
| `strictSchema` | Optional local validation of the safe result. Use only for constraints the consumer depends on. |
| `maxOutputTokens` | Optional output ceiling for direct generation. [Review production traces](./index.md#review-production-traces) before setting a normal limit. |
| `repairBudget`, `repairModels` | Strict validation allows this many repair requests (default zero), including retries and fallbacks. Repairs use `repairModels` or the original model list. Each model used moves to the end of the repair order for this result. Health adjustment still applies. [Repair example](./index.md#model-selection-and-retries) |

An exhausted structured validation failure returns `BAD_GATEWAY`. The error
context's `stage` distinguishes malformed safe output (`safe`) from a value
that passed the provider schema but failed the downstream invariant (`strict`).
[Structured generation example](./index.md#write-a-prompt)

## Chat HTTP routes

Both routes require a signed-in user. Use the registered Agent id in the
path. For a conversation with Memory, keep the same Thread id across turns.
[Connect a chat screen](./agents.md#connect-a-chat-screen)

| Route | Request | Response |
| --- | --- | --- |
| `GET /ai/chat/:agentId/threads/:threadId` | Agent and Thread ids in the path. | `{ messages, memory }`. Without Memory, expect an empty list and `memory: false`. |
| `POST /ai/chat/:agentId` | JSON `{ messages, threadId? }` with AI SDK UI messages including their parts. | A UI message stream. A missing messages array returns HTTP 400. |

## Embeddings and storage

| Call | Input | Success value |
| --- | --- | --- |
| `embed(text, attribution, model?)` | One string. | `{ embedding: number[] }`. |
| `embedMany(chunks, attribution, model?)` | An array of `{ text }` objects. | `{ embeddings: number[][] }`. |
| `embedDocument(value, attribution, options?, type?, model?)` | Plain text with optional chunking settings. The implementation accepts `"text"`. Other document types return `BAD_REQUEST`. | `{ chunks, embeddings }` in matching order. |
| `upsertEmbedDocument(params)` | `{ attribution, indexName, value, options?, type?, model?, metadata? }`. Requires a configured vector store. | Array of stored vector ids. |

[Embed a document](./embeddings.md) shows how to keep chunks aligned with their vectors.

## Usage and allowances

The default tRPC namespace is `ai`. For reads, `month` is an optional ISO
date such as `"2026-03-01"`. The report covers the UTC calendar month containing
that date and defaults to the current month.

| Procedure | Input | Who can use it |
| --- | --- | --- |
| `ai.myUsage` query | Optional `{ month }`. | Signed-in user, across their organizations. |
| `ai.organizationUsage` query | Selected organization and optional `month`. | Organization owner or platform admin. |
| `ai.usage` query | `{ subject, month? }`, with `{ kind: "user" or "organization", id }` or `{ kind: "platform" }`. | Platform admin. |
| `ai.setAllowance` mutation | `{ subject, limit }` for a user or organization. Use a nonnegative USD amount, `null` for unlimited, or `"inherit"` for the default. | Platform admin. |

A summary includes recorded cost, attempts and tokens, the period boundaries,
the effective `limit`, its `source`, and the `enforced` and `reached` flags.
A new managed operation rejected at admission returns `TOO_MANY_REQUESTS`.
[How monthly allowances work](./index.md#usage-and-monthly-allowances)
