import { createManagedAgent, managedMemoryOptions } from "@m5kdev/backend/modules/ai/ai.mastra";
import type {
  createMemoryPersistence,
  MemoryPersistenceConfig,
} from "@m5kdev/backend/modules/ai/ai.persistence";
import type { ManagedModels } from "@m5kdev/backend/modules/ai/ai.runtime";
import { Mastra } from "@mastra/core";
import { Memory } from "@mastra/memory";

// App-owned Agent identity and instructions

import { STARTER_ASSISTANT_AGENT_ID } from "@starter-app/shared/modules/conversation/conversation.constants";
import { createConversationPrompt } from "./prompts/conversation.prompt";

// The standalone mastra:init command imports these settings without starting the app.
export const conversationPersistence = {
  id: "starter-mastra",
  embedding: { model: "openai/text-embedding-3-small", dimension: 1536, metric: "cosine" },
  additionalIndex: "mastra_embeddings",
} as const satisfies MemoryPersistenceConfig;

export function createConversationMastra(
  models: ManagedModels,
  persistence: ReturnType<typeof createMemoryPersistence>
) {
  const prompt = createConversationPrompt();
  const memory = new Memory(
    managedMemoryOptions(models, {
      embeddingModel: conversationPersistence.embedding.model,
      observation: prompt.observation,
      reflection: prompt.reflection,
      memory: {
        storage: persistence.storage,
        vector: persistence.vector,
        options: { semanticRecall: true },
      },
    })
  );
  const assistant = createManagedAgent(
    models,
    { id: STARTER_ASSISTANT_AGENT_ID, name: "Assistant", memory },
    prompt
  );
  return new Mastra({
    storage: persistence.storage,
    agents: { [STARTER_ASSISTANT_AGENT_ID]: assistant },
  });
}
