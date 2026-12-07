---
sidebar_position: 6
---

# AI module

Use `AIService.generateText` and `generateObject` for direct OpenRouter calls. For tools, Thread history or Memory, compose a native Mastra Agent with `createManagedAgent`, then use `agentGenerate`, `agentObject` or `agentStream`. The app passes a Mastra factory in `AIModule.libs.mastra`; it receives the runtime after the usage repository exists.

## Write a prompt

Keep one synchronous factory per use case. Review its instructions, model selection, generation parameters and schemas together.

```ts
import { createGeneratePromptParams } from "@m5kdev/backend/modules/ai/ai.prompt";
import { z } from "zod";

const safeSchema = z.object({ source: z.string() });
export const createSourcePrompt = createGeneratePromptParams((topic: string) => ({
  task: "structured",
  prompt: `Return the source URL for ${topic}.`,
  safeSchema,
  strictSchema: safeSchema.extend({ source: z.url() }),
  repairBudget: 1,
}));
```

Pass the options and trusted attribution separately, for example `ai.generateObject(createSourcePrompt(topic), { kind: "user", userId, organizationId })`. Each execution returns a framework Result. A safe schema describes the structure the model can generate. Use strict validation sparingly when downstream code needs an invariant. If a valid structure fails strict validation, the optional repair prompt receives the original task, the safe output and the Zod issues. Each repair dispatch consumes one unit of budget. The default budget is zero.

## Model selection and retries

`options.taskModels` replaces any of the three ordered lists (`chat`, `structured`, `research`). Use prompt-level `models` for an exception. Configure the embedding model separately. The primary gets one retry on transient failures, then each fallback gets one attempt. Set `primaryRetries` in the prompt to change the primary budget. After repeated failures, the runtime tries healthy models first and periodically probes the failed model. Text and structure health histories are independent. Set `adjustForHealth: false` for deliberately pinned order.

## Native Agents, Memory and workflows

Use `defineAgentPrompt` to collect instructions and model settings. Register the native Agent with `createManagedAgent(models, config, prompt)`. Keep app-authored observer and reflector additions in prompt files. Pass the respective policies, embedding model and native storage/vector configuration to `managedMemoryOptions`, then construct native `Memory` with that result. The framework meters actual model dispatches, including cached-dimension misses, embedding batches and asynchronous observation or reflection. Native Memory templates and Thread history belong to Mastra.

For request-specific tools, construct the managed Agent for that request and pass the instance as the first argument to `ai.agentObject`. The Support assistant uses this form so its documentation tools see only the Case's authorized sources. Its `beforeStep` callback reserves the Support budget before each additional model step. The AI service owns attribution, retries, provider metering and structured validation.

For long-running work, queue a minimal BullMQ Workflow payload containing task, creator and Organization IDs. At execution, authorize the task in its owning service and use `ai.scheduledAttribution(creatorUserId, organizationId)` to resolve its provenance. Pass the resulting scope to the AI method. A deleted creator falls back to the Organization, then to platform attribution. Make tool side effects idempotent on job retries. Native buffered Memory work can be lost when a server restarts.

Provision PostgreSQL through `initializeMemoryPersistence` using the administrative direct URL. Runtime `createMemoryPersistence` provides storage, vectors, `ready()` and `close()`. Keep app, Mastra and vector schemas separate and install pgvector in public. The native index for 1536-dimensional semantic recall is `memory_messages`; Starter also verifies its existing `mastra_embeddings` index. Keep the embedding model, dimensions and distance metric consistent with existing stored vectors. A model change that produces a different vector space requires a new index and re-embedding.

## Usage and monthly allowances

A usage row represents one dispatched provider request. A User's total spans all Organizations. A call for a User in an Organization contributes once to each applicable summary. Platform tasks have their own scope. Reports include known USD spending, reported tokens, attempts and a missing-cost count. Historical rows retain the measurements recorded by the old module.

Configure `options.allowances`, for example `{ user: 5, organization: 50, platform: 3 }`, to enable admission limits. Values are USD per UTC calendar month. A product operation admitted below all applicable limits can finish. Concurrent work and Memory maintenance can take spending above a limit. The next independent operation is rejected once a limit is reached. Stored Memory maintenance continues and is metered. Unknown costs stay out of totals. The call start time determines its reporting month.

- `ai.myUsage` returns the signed-in User's monthly status.
- `ai.organizationUsage` returns the selected Organization's status to its owner or a platform admin.
- `ai.usage` lets a platform admin select a User, Organization or platform subject.
- `ai.setAllowance` lets a platform admin set an entity override, pass `null` for unlimited or `"inherit"` to restore the default.

## Streams and Conversation

Server consumers can read the native result from `agentStream`. Conversation uses the v7 Mastra UI stream adapter. Its authenticated GET route hydrates an owned Thread; its POST route derives the resource from the session. A disconnect cancels the foreground stream. Tool effects and persisted Thread history follow native semantics.

`AiConversation` shows live tentative output and removes a failed draft. Pass `preservePartial` to display an incomplete draft. For a custom screen, pass stable AI SDK Chat options to `useAiStream` from `@m5kdev/frontend/modules/ai/hooks/useAiStream`. Supply a transport and use typed data parts or `onData` for structured values and progress. Its optional second argument enables partial preservation.

[Migration guide](/guides/v0.50.0-managed-ai-migration)
