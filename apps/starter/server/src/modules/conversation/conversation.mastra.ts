import { createManagedAgent, managedMemoryOptions } from "@m5kdev/backend/modules/ai/ai.mastra";
import type { createMemoryPersistence } from "@m5kdev/backend/modules/ai/ai.persistence";
import type { ManagedModels } from "@m5kdev/backend/modules/ai/ai.runtime";
import { Mastra } from "@mastra/core";
import { Memory } from "@mastra/memory";
import { STARTER_ASSISTANT_AGENT_ID } from "@starter-app/shared/modules/conversation/conversation.constants";
import { conversationPersistence } from "./conversation.persistence";
import { createConversationPrompt } from "./conversation.prompt";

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
