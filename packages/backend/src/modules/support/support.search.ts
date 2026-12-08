import { createHash } from "node:crypto";
import type { PgVector } from "@mastra/pg";
import type {
  SupportDocumentationMatch,
  SupportDocumentationSearch,
  SupportDocumentationSource,
  SupportUsageOwner,
} from "./support.types";

export interface SupportSearchConfig {
  readonly embeddingModel: string;
  readonly indexName: string;
  /** Maximum newly embedded sections per refresh. Existing sections are reused. */
  readonly maxNewChunks: number;
}

export type SupportEmbeddingInput = {
  readonly texts: readonly string[];
  readonly signal: AbortSignal;
} & ({ purpose: "index" } | { purpose: "query"; owner: SupportUsageOwner });

function sections(
  document: SupportDocumentationSource
): readonly { id: string; key: string; text: string }[] {
  const key = createHash("sha256")
    .update(JSON.stringify([document.title, document.locale, document.sha256]))
    .digest("hex");
  const result = [];
  for (let offset = 0; offset < document.text.length; offset += 1600) {
    result.push({ id: `${key}:${offset}`, key, text: document.text.slice(offset, offset + 1800) });
  }
  return result;
}

/** Durable content-addressed sections; each query receives its authorized document set. */
export class PgSupportDocumentationSearch implements SupportDocumentationSearch {
  constructor(
    private readonly config: SupportSearchConfig & {
      readonly vectors: PgVector;
      readonly embed: (input: SupportEmbeddingInput) => Promise<number[][]>;
    }
  ) {}

  async index({
    documents,
    signal,
  }: Parameters<SupportDocumentationSearch["index"]>[0]): Promise<void> {
    signal.throwIfAborted();
    const chunks = [
      ...new Map(
        documents.flatMap((document) =>
          sections(document).map((chunk) => [chunk.id, { ...chunk, title: document.title }])
        )
      ).values(),
    ];
    if (!chunks.length) return;
    if (chunks.length > 4096) throw new Error("Support documentation exceeds the section limit");
    const stats = await this.config.vectors.describeIndex({ indexName: this.config.indexName });
    const existing = await this.config.vectors.query({
      indexName: this.config.indexName,
      filter: {
        embeddingModel: this.config.embeddingModel,
        sourceKey: { $in: [...new Set(chunks.map((chunk) => chunk.key))] },
      },
      topK: chunks.length,
    });
    const ids = new Set(existing.map((row) => row.id));
    const missing = chunks.filter((chunk) => !ids.has(`${this.config.embeddingModel}:${chunk.id}`));
    if (missing.length > this.config.maxNewChunks)
      throw new Error("Support documentation embedding allowance exceeded");
    for (let offset = 0; offset < missing.length; offset += 32) {
      signal.throwIfAborted();
      const batch = missing.slice(offset, offset + 32);
      const vectors = await this.config.embed({
        purpose: "index",
        texts: batch.map((chunk) => `${chunk.title}\n${chunk.text}`),
        signal,
      });
      if (
        vectors.length !== batch.length ||
        vectors.some(
          (vector) =>
            vector.length !== stats.dimension || vector.some((value) => !Number.isFinite(value))
        )
      )
        throw new Error("Invalid Support documentation embeddings");
      signal.throwIfAborted();
      await this.config.vectors.upsert({
        indexName: this.config.indexName,
        vectors,
        ids: batch.map((chunk) => `${this.config.embeddingModel}:${chunk.id}`),
        metadata: batch.map((chunk) => ({
          embeddingModel: this.config.embeddingModel,
          sourceKey: chunk.key,
          text: chunk.text,
        })),
      });
    }
  }

  async search({
    owner,
    query,
    documents,
    signal,
  }: Parameters<SupportDocumentationSearch["search"]>[0]): Promise<
    readonly SupportDocumentationMatch[]
  > {
    signal.throwIfAborted();
    if (!documents.length) return [];
    const scoped = new Map(documents.map((document) => [sections(document)[0]?.key, document]));
    const [vector] = await this.config.embed({ purpose: "query", owner, texts: [query], signal });
    signal.throwIfAborted();
    const matches = await this.config.vectors.query({
      indexName: this.config.indexName,
      queryVector: vector,
      topK: 20,
      filter: {
        embeddingModel: this.config.embeddingModel,
        sourceKey: { $in: [...scoped.keys()].filter((key): key is string => key !== undefined) },
      },
    });
    const terms = query.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    const ranked = new Map<string, { documentId: string; excerpt: string; score: number }>();
    for (const match of matches) {
      const document = scoped.get(match.metadata?.sourceKey);
      if (!document || typeof match.metadata?.text !== "string") continue;
      const text = `${document.title} ${match.metadata.text}`.toLocaleLowerCase();
      const keywordScore =
        terms.filter((term) => text.includes(term)).length / Math.max(terms.length, 1);
      const score = match.score + keywordScore * 0.05;
      if ((ranked.get(document.id)?.score ?? Number.NEGATIVE_INFINITY) < score)
        ranked.set(document.id, { documentId: document.id, excerpt: match.metadata.text, score });
    }
    const semantic = [...ranked.values()].sort((left, right) => right.score - left.score);
    // Keep an independent keyword path for exact names/error codes that vectors miss.
    const keywords = documents
      .map((document) => {
        const text = `${document.title} ${document.text}`.toLocaleLowerCase();
        return {
          documentId: document.id,
          excerpt: document.text.slice(0, 500),
          score: terms.filter((term) => text.includes(term)).length,
        };
      })
      .filter((match) => match.score > 0)
      .sort((left, right) => right.score - left.score)
      .slice(0, 2);
    const combined = [...semantic.slice(0, 3), ...keywords, ...semantic.slice(3)];
    return [...new Map(combined.map((match) => [match.documentId, match])).values()]
      .slice(0, 5)
      .map(({ documentId, excerpt }) => ({ documentId, excerpt }));
  }
}
