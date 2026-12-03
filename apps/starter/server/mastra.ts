import type { PgVector } from "@mastra/pg";
import {
  conversationEmbeddingDimensions,
  conversationEmbeddingIndex,
  conversationEmbeddingMetric,
  createConversationStorage,
  createConversationVectorProvisioner,
} from "./src/modules/conversation/conversation.persistence";

async function initialize(): Promise<void> {
  const storage = createConversationStorage(true);
  let vector: PgVector | undefined;
  try {
    vector = createConversationVectorProvisioner();
    const extension = await vector.pool.query<{ schema: string }>(
      "SELECT n.nspname AS schema FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'vector'"
    );
    if (extension.rows[0]?.schema !== "public") {
      throw new Error(
        "Provision pgvector in the public schema before Mastra initialization (required for transaction pooling)"
      );
    }
    await storage.init();
    await vector.createIndex({
      indexName: conversationEmbeddingIndex,
      dimension: conversationEmbeddingDimensions,
      metric: conversationEmbeddingMetric,
      buildIndex: false,
    });
    // m5k:support:start
    if (process.env.SUPPORT_ASSISTANT_MODEL) {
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
    }
    // m5k:support:end
  } finally {
    try {
      await vector?.disconnect();
    } finally {
      await storage.close();
    }
  }
}

void initialize().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
