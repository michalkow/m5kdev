import type { PgVector } from "@mastra/pg";
import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import { eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { err, ok } from "neverthrow";
import type { ServerResultAsync } from "../base/base.dto";
import { BaseExternaRepository, BaseTableRepository } from "../base/base.repository";
import { users } from "../auth/auth.db";
import type { AIAttribution } from "./ai.runtime";
import { aiUsage } from "./ai.db";
import type { AttemptEnd, AttemptJournal, AttemptStart } from "./ai.runtime";

const schema = { aiUsage };
type Schema = typeof schema;
type Orm = NodePgDatabase<Schema>;

export type AiUsageRow = InferSelectModel<Schema["aiUsage"]>;
export type AiUsageInsert = InferInsertModel<Schema["aiUsage"]>;

export interface CreateAiUsageInput {
  userId?: string;
  memberId?: string | null;
  teamId?: string;
  organizationId?: string;
  feature: string;
  provider: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  cost?: number;
  traceId?: string;
  metadata?: unknown;
}

export class AiUsageRepository
  extends BaseTableRepository<Orm, Schema, Record<string, never>, Schema["aiUsage"]>
  implements AttemptJournal
{
  async scheduledAttribution(creatorUserId?:string | null,organizationId?:string | null):ServerResultAsync<AIAttribution> {
    if(creatorUserId) {
      const match=await this.throwableQuery(()=>this.orm.select({id:users.id}).from(users).where(eq(users.id,creatorUserId)).limit(1));
      if(match.isErr()) return err(match.error);
      if(match.value.length) return ok({kind:"user",userId:creatorUserId,organizationId});
    }
    return ok(organizationId?{kind:"organization",organizationId}:{kind:"platform"});
  }

  async start({ attribution, ...attempt }: AttemptStart): Promise<void> {
    const written = await this.create({
      ...attempt,
      provider: "openrouter",
      status: "started",
      scope: attribution.kind,
      userId: attribution.kind === "user" ? attribution.userId : null,
      organizationId: attribution.kind === "platform" ? null : attribution.organizationId,
    });
    if (written.isErr()) throw written.error;
  }

  async finish(id: string, value: AttemptEnd): Promise<void> {
    const written = await this.update({ id, ...value });
    if (written.isErr()) throw written.error;
  }

  async getUsage(
    userId: string
  ): ServerResultAsync<Pick<AiUsageRow, "inputTokens" | "outputTokens" | "totalTokens" | "cost">> {
    const usageResult = await this.throwableQuery(() =>
      this.orm
        .select({
          inputTokens: sql<number>`SUM(${this.table.inputTokens})`.mapWith(Number),
          outputTokens: sql<number>`SUM(${this.table.outputTokens})`.mapWith(Number),
          totalTokens: sql<number>`SUM(${this.table.totalTokens})`.mapWith(Number),
          cost: sql<number>`SUM(${this.table.cost})`.mapWith(Number),
        })
        .from(this.table)
        .where(eq(this.table.userId, userId))
    );
    if (usageResult.isErr()) return err(usageResult.error);
    const [usage] = usageResult.value;
    return ok(usage);
  }
}

export class AiVectorRepository extends BaseExternaRepository {
  readonly vectorStore: PgVector;

  constructor(vectorStore: PgVector) {
    super();
    this.vectorStore = vectorStore;
  }

  async upsertEmbeddings(params: {
    indexName: string;
    embed: {
      embeddings: number[][];
      chunks: { text: string }[];
    };
    metadata?: Record<string, unknown>;
  }): ServerResultAsync<string[]> {
    const result = await this.throwablePromise(() =>
      this.vectorStore.upsert({
        indexName: params.indexName,
        vectors: params.embed.embeddings,
        metadata: params.embed.chunks.map((chunk) => ({ ...params.metadata, text: chunk.text })),
      })
    );
    if (result.isErr()) return err(result.error);
    return ok(result.value);
  }
}
