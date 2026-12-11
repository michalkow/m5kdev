---
sidebar_label: Agents and conversations
---

# Run an Agent and continue a conversation

Choose a managed Agent when several calls share instructions, when the model
needs tools, or when the next turn needs earlier messages. For a single typed
response, start with [structured generation](./index.md#write-a-prompt).

## Register an Agent

Put the instructions in the app's `assistant.prompt.ts` so they can be
reviewed alongside the model choice.

```ts
import { defineAgentPrompt } from "@m5kdev/backend/modules/ai/ai.prompt";

export const createAssistantPrompt = defineAgentPrompt(() => ({
  task: "chat",
  instructions: "Help the reader turn meeting notes into a short action list.",
}));
```

In the server composition root, use the app's configured OpenRouter provider.
Register this module alongside Auth, with the AI tables in the app schema.
The key in `agents` is the id the service and HTTP client will use.

```ts
import { createManagedAgent } from "@m5kdev/backend/modules/ai/ai.mastra";
import { AIModule } from "@m5kdev/backend/modules/ai/ai.module";
import { Mastra } from "@mastra/core";
import { createAssistantPrompt } from "./assistant.prompt";

const aiModule = new AIModule({
  libs: {
    openrouter,
    mastra: (models) => {
      const notes = createManagedAgent(models, { id: "notes", name: "Notes" }, createAssistantPrompt());
      return new Mastra({ agents: { notes } });
    },
  },
});
```

## Run one turn from a service

Use the authenticated actor to attribute the operation. Read the text from the
native Agent result. A direct `generateText` call returns the string itself.

```ts
const reply = await this.service.ai.agentGenerate("notes", meetingNotes, {
  kind: "user", userId: actor.userId, organizationId: actor.organizationId,
});
if (reply.isErr()) return reply;
const actionList = reply.value.text;
```

Use `agentObject` to validate the answer against a schema. It also accepts
a managed Agent instance when you construct tools with permissions specific
to this request. Supply trusted user and organization ids at execution.

## Keep the next turn in the same Thread

The Agent above has no Memory. To retain history, attach a native `Memory`
when constructing the Agent and configure storage on Mastra. This is the
corresponding part of the factory in an app with Conversation persistence:

```ts
import { managedMemoryOptions } from "@m5kdev/backend/modules/ai/ai.mastra";
import { Memory } from "@mastra/memory";

const memory = new Memory(managedMemoryOptions(models, {
  embeddingModel: embedding.model,
  memory: { storage: persistence.storage, vector: persistence.vector, options: { semanticRecall: true } },
}));
const notes = createManagedAgent(models, { id: "notes", name: "Notes", memory }, createAssistantPrompt());
return new Mastra({ storage: persistence.storage, agents: { notes } });
```

Here `persistence` is the app's initialized Memory storage and vector store,
and `embedding.model` is the model used to build its index. Run the app's
`mastra:init` with the direct PostgreSQL connection before startup. The
Starter implementation lives in `apps/starter/server/src/modules/conversation/`.
To customize what Memory keeps, pass `observation` and `reflection` from the
prompt factory to `managedMemoryOptions`. Each takes a task and an additional
`instruction`.

## Connect a chat screen

Mount `AiConversation` or configure `useAiStream` with your app's chat
transport. For each conversation, keep a stable Thread id and use the registered
Agent id in both routes. The server derives the Memory resource from the session.

In a web route under the app providers, pass the saved Thread id to the
component. Reopening the same route can then hydrate the same conversation.

```tsx
import { AiConversation } from "@m5kdev/web-ui/modules/ai/components/AiConversation";

export function NotesChat({ threadId }: { threadId: string }) {
  return <AiConversation agentId="notes" threadId={threadId} />;
}
```

| When | Authenticated request | What the screen receives |
| --- | --- | --- |
| Open an existing conversation | `GET /ai/chat/notes/threads/:threadId` | `{ messages, memory }`. An Agent without Memory returns an empty list and `memory: false`. |
| Send a turn | `POST /ai/chat/notes` with `{ messages, threadId }` | A UI message stream. Send AI SDK UI messages, including their parts. |

A disconnected client cancels its foreground stream. Reload the Thread to read
persisted history. The component drops a failed draft by default. Use
`preservePartial` when you want the reader to see incomplete output.
