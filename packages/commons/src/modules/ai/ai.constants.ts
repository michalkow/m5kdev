// Embedding Models
export const OPENAI_TEXT_EMBEDDING_3_SMALL = "openai/text-embedding-3-small";

export const AI_EMBEDDING_MODELS = [OPENAI_TEXT_EMBEDDING_3_SMALL] as const;

export type AiEmbeddingModel = (typeof AI_EMBEDDING_MODELS)[number];
