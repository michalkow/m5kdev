import { createManagedAgent, managedMemoryOptions } from "@m5kdev/backend/modules/ai/ai.mastra";
import { createMemoryPersistence } from "@m5kdev/backend/modules/ai/ai.persistence";
import type { ManagedModels } from "@m5kdev/backend/modules/ai/ai.runtime";
import { Mastra } from "@mastra/core";
import { Memory } from "@mastra/memory";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { STARTER_ASSISTANT_AGENT_ID } from "@starter-app/shared/modules/conversation/conversation.constants";
import { conversationPersistence } from "./conversation.persistence";
import { createConversationPrompt } from "./conversation.prompt";

export const openrouter = createOpenRouter({ apiKey: process.env.OPENROUTER_API_KEY ?? "" });
export const persistence = createMemoryPersistence(conversationPersistence);
export function createConversationMastra(models: ManagedModels) {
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
