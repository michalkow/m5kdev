import { initializeMemoryPersistence } from "@m5kdev/backend/modules/ai/ai.persistence";
import { conversationPersistence } from "./src/modules/conversation/conversation.mastra";

let addIndexes: Parameters<typeof initializeMemoryPersistence>[2];
// m5k:support:start
if (process.env.SUPPORT_ASSISTANT_MODEL) {
  addIndexes = async (vector) => {
    const dimension = Number(process.env.SUPPORT_EMBEDDING_DIMENSIONS ?? "1536");
    if (!Number.isInteger(dimension) || dimension < 1) {
      throw new Error("SUPPORT_EMBEDDING_DIMENSIONS must be a positive integer");
    }
    await vector.createIndex({
      indexName: "mastra_support_docs",
      dimension,
      metric: "cosine",
      metadataIndexes: ["embeddingModel", "sourceKey"],
      buildIndex: false,
    });
  };
}
// m5k:support:end

void initializeMemoryPersistence(conversationPersistence, process.env, addIndexes).catch(
  (error) => {
    console.error(error);
    process.exitCode = 1;
  }
);
