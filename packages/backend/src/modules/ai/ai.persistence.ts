import { PgVector, PostgresStore } from "@mastra/pg";

export type MemoryPersistenceConfig = {
  id: string;
  embedding: { model: string; dimension: number; metric: "cosine" | "euclidean" | "dotproduct" };
  additionalIndex?: string;
};
type IndexOptions = Parameters<PgVector["createIndex"]>[0];

class ProvisionedVectors extends PgVector {
  override async createIndex(options: IndexOptions) {
    // Native Memory requests index creation on save/recall. Runtime roles only inspect it.
    const index = await this.describeIndex({ indexName: options.indexName });
    if (index.dimension !== options.dimension || index.metric !== (options.metric ?? "cosine"))
      throw new Error("Provisioned Memory vector dimension or metric differs");
  }
}

function openPersistence(config: MemoryPersistenceConfig, env: NodeJS.ProcessEnv, admin: boolean) {
  const appSchema = env.DATABASE_SCHEMA ?? "app";
  const schema = env.MASTRA_DATABASE_SCHEMA ?? "mastra";
  const vectorSchema = env.VECTOR_DATABASE_SCHEMA ?? "vectors";
  if (new Set([appSchema, schema, vectorSchema]).size !== 3)
    throw new Error("App, Mastra and vector schemas must be distinct");
  const storageUrl = admin
    ? env.MASTRA_DATABASE_DIRECT_URL || env.DATABASE_DIRECT_URL
    : env.MASTRA_DATABASE_URL || env.DATABASE_URL;
  const vectorUrl = admin
    ? env.VECTOR_DATABASE_DIRECT_URL || env.DATABASE_DIRECT_URL
    : env.VECTOR_DATABASE_URL || env.DATABASE_URL;
  if (!storageUrl || !vectorUrl)
    throw new Error(
      admin
        ? "DATABASE_DIRECT_URL is required for initialization"
        : "DATABASE_URL is required for runtime"
    );
  const { dimension, metric, model } = config.embedding;
  if (!model || !Number.isSafeInteger(dimension) || dimension <= 0)
    throw new Error("Specify a valid embedding model and dimension");
  const nativeIndex = dimension === 1536 ? "memory_messages" : `memory_messages_${dimension}`;
  const Vector = admin ? PgVector : ProvisionedVectors;
  const vector = new Vector({
    id: config.id + "-vectors",
    connectionString: vectorUrl,
    schemaName: vectorSchema,
    disableInit: !admin,
  });
  const storage = new PostgresStore({
    id: config.id,
    connectionString: storageUrl,
    schemaName: schema,
    disableInit: !admin,
  });
  async function checkExtension() {
    const found = await vector.pool.query(
      "SELECT 1 FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='vector' AND n.nspname='public'"
    );
    if (!found.rowCount)
      throw new Error("Provision pgvector in public before Mastra initialization");
  }
  async function indexes() {
    for (const indexName of new Set([
      nativeIndex,
      ...(config.additionalIndex ? [config.additionalIndex] : []),
    ])) {
      await vector.createIndex({
        indexName,
        dimension,
        metric,
        buildIndex: false,
        ...(indexName === nativeIndex ? { metadataIndexes: ["thread_id", "resource_id"] } : {}),
      });
    }
  }
  async function ready() {
    const tables = await storage.pool.query(
      "SELECT to_regclass(format('%I.mastra_threads',$1::text)) IS NOT NULL AND to_regclass(format('%I.mastra_messages',$1::text)) IS NOT NULL AS ready",
      [schema]
    );
    if (!tables.rows[0]?.ready) throw new Error("Mastra storage requires explicit initialization");
    await checkExtension();
    await indexes();
  }
  async function close() {
    try {
      await vector.disconnect();
    } finally {
      await storage.close();
    }
  }
  return { storage, vector, ready, close, checkExtension, indexes };
}

export function createMemoryPersistence(config: MemoryPersistenceConfig, env = process.env) {
  const { storage, vector, ready, close } = openPersistence(config, env, false);
  return { storage, vector, ready, close };
}
export async function initializeMemoryPersistence(
  config: MemoryPersistenceConfig,
  env = process.env,
  initializeAdditionalIndexes?: (vector: PgVector) => Promise<void>
) {
  const persistence = openPersistence(config, env, true);
  try {
    await persistence.checkExtension();
    await persistence.storage.init();
    await persistence.indexes();
    await initializeAdditionalIndexes?.(persistence.vector);
  } finally {
    await persistence.close();
  }
}
