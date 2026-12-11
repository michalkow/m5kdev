---
sidebar_label: AI
---

# Generate text and structured data

Use AIService for direct OpenRouter requests. Choose a native Mastra Agent when you need tools, conversation history or Memory.

| I want to… | Start here |
| --- | --- |
| Generate a typed result | [Write a prompt](#write-a-prompt) |
| Give an Agent instructions, tools or history | [Agents and conversations](./agents.md) |
| Index a document for search | [Embed a document](./embeddings.md) |
| Look up a method, option or usage query | [AI API reference](./api.md) |

## Generate a structured result {#write-a-prompt}

In an app with Auth and `AIModule` configured, define one prompt factory per task in a
`.prompt.ts` file. This one asks for a source URL. The provider can return an
ordinary string. Local validation requires it to be a URL.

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

Call it from the owning service with attribution taken from the authenticated actor:

```ts
const result = await ai.generateObject(createSourcePrompt(topic), {
  kind: "user", userId: actor.userId, organizationId: actor.organizationId,
});
if (result.isErr()) return result;
const sourceUrl = result.value.source;
```

Use a permissive `safeSchema` for the provider. Add `strictSchema` only when
the consumer requires a stronger invariant. A repair receives the original
task, safe output and validation issues. Each repair consumes one attempt.
The default repair budget is zero.

## Choose a model and retry policy {#model-selection-and-retries}

Set `options.taskModels` for the app's ordered `chat`, `structured` and
`research` lists. Override `models` on an individual prompt when necessary.
The primary gets one retry on transient errors by default. Each fallback gets
one attempt. Set `primaryRetries` to adjust the budget or
`adjustForHealth: false` to preserve a pinned order. Embeddings use a separate
model. Text and structure failures have separate health histories.

## Use native Agents and Memory {#native-agents-memory-and-workflows}

Pass a Mastra factory in `AIModule.libs.mastra`. It receives the managed model
runtime. Define instructions with `defineAgentPrompt`, register the Agent with
`createManagedAgent`, and call `agentGenerate`, `agentObject` or `agentStream`.
A request-specific Agent instance can carry tools scoped to the current user or Case.

Supply native Memory with `managedMemoryOptions`. Run `mastra:init` with the
direct database connection before startup. Use separate schemas for app data,
Memory and vectors, and keep pgvector in `public`. Keep embedding dimensions,
distance metric and model compatible with the existing index. Moving to a
different vector space requires re-embedding.

For a queued operation, reload and authorize its resources in the worker.
Resolve the creator with `scheduledAttribution(creatorUserId, organizationId)`.
A deleted creator falls back to the organization, then the platform. Metering
also covers embeddings and background observation and reflection.

## Read usage and set monthly allowances {#usage-and-monthly-allowances}

A usage row represents one dispatched provider request. A User's total spans all Organizations. A call for a User in an Organization contributes once to each applicable summary. Platform tasks have their own scope. Reports include known USD spending, reported tokens, attempts and a missing-cost count. Historical rows retain the measurements recorded by the old module.

Configure `options.allowances`, for example `{ user: 5, organization: 50, platform: 3 }`, to enable admission limits. Values are USD per UTC calendar month. A product operation admitted below all applicable limits can finish. Concurrent work and Memory maintenance can take spending above a limit. The next independent operation is rejected once a limit is reached. Stored Memory maintenance continues and is metered. Unknown costs stay out of totals. The call start time determines its reporting month.

- `ai.myUsage` returns the signed-in User's monthly status.
- `ai.organizationUsage` returns the selected Organization's status to its owner or a platform admin.
- `ai.usage` lets a platform admin select a User, Organization or platform subject.
- `ai.setAllowance` lets a platform admin set an entity override, pass `null` for unlimited or `"inherit"` to restore the default.

## Stream a conversation {#streams-and-conversation}

Server consumers can read the native result from `agentStream`. Conversation uses the v7 Mastra UI stream adapter. Its authenticated GET route hydrates an owned Thread; its POST route derives the resource from the session. A disconnect cancels the foreground stream. Tool effects and persisted Thread history follow native semantics.

`AiConversation` shows live tentative output and removes a failed draft. Pass `preservePartial` to display an incomplete draft. For a custom screen, pass stable AI SDK Chat options to `useAiStream` from `@m5kdev/frontend/modules/ai/hooks/useAiStream`. Supply a transport and use typed data parts or `onData` for structured values and progress. Its optional second argument enables partial preservation.

[Migration guide](/guides/v0.50.0-managed-ai-migration)
