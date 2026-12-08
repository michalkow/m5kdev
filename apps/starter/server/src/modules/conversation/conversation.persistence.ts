import type { MemoryPersistenceConfig } from "@m5kdev/backend/modules/ai/ai.persistence";

export const conversationPersistence = {
  id: "starter-mastra",
  embedding: { model: "openai/text-embedding-3-small", dimension: 1536, metric: "cosine" },
  additionalIndex: "mastra_embeddings",
} as const satisfies MemoryPersistenceConfig;
