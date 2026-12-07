import type { PgVector } from "@mastra/pg";
import type { InferInsertModel, InferSelectModel } from "drizzle-orm";
import { and, eq, gte, lt, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { err, ok } from "neverthrow";
import { users } from "../auth/auth.db";
import type { ServerResultAsync } from "../base/base.dto";
import { BaseExternaRepository, BaseTableRepository } from "../base/base.repository";
import type { EntityAllowance, UsageSubject } from "./ai.allowances";
import { aiAllowanceOverrides, aiUsage } from "./ai.db";
import type { AIAttribution, AttemptEnd, AttemptJournal, AttemptStart } from "./ai.runtime";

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
  async scheduledAttribution(
    creatorUserId?: string | null,
    organizationId?: string | null
  ): ServerResultAsync<AIAttribution> {
    if (creatorUserId) {
      const match = await this.throwableQuery(() =>
        this.orm.select({ id: users.id }).from(users).where(eq(users.id, creatorUserId)).limit(1)
      );
      if (match.isErr()) return err(match.error);
      if (match.value.length) return ok({ kind: "user", userId: creatorUserId, organizationId });
    }
    return ok(organizationId ? { kind: "organization", organizationId } : { kind: "platform" });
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

  async monthlyUsage(subject: UsageSubject, start: Date, end: Date) {
    const t = this.table;
    const who =
      subject.kind === "platform"
        ? eq(t.scope, "platform")
        : eq(subject.kind === "user" ? t.userId : t.organizationId, subject.id);
    return this.throwableQuery(async () => {
      const [row] = await this.orm
        .select({
          attempts: sql<number>`count(*)`.mapWith(Number),
          missingCost: sql<number>`count(*) filter (where ${t.cost} is null)`.mapWith(Number),
          cost: sql<number>`coalesce(sum(${t.cost}::numeric),0)`.mapWith(Number),
          inputTokens: sql<number>`sum(${t.inputTokens})`.mapWith(Number),
          outputTokens: sql<number>`sum(${t.outputTokens})`.mapWith(Number),
          totalTokens: sql<number>`sum(${t.totalTokens})`.mapWith(Number),
        })
        .from(t)
        .where(and(who, gte(t.createdAt, start), lt(t.createdAt, end)));
      return row;
    });
  }

  async allowanceOverride(subject: EntityAllowance) {
    const t = aiAllowanceOverrides;
    return this.throwableQuery(async () => {
      const rows = await this.orm
        .select({ limit: t.monthlyUsd })
        .from(t)
        .where(eq(subject.kind === "user" ? t.userId : t.organizationId, subject.id));
      return rows.length ? rows[0].limit : undefined;
    });
  }
  async setAllowanceOverride(subject: EntityAllowance, limit: number | null | "inherit") {
    const t = aiAllowanceOverrides;
    const target = subject.kind === "user" ? t.userId : t.organizationId;
    return this.throwableQuery(async () => {
      if (limit === "inherit") {
        await this.orm.delete(t).where(eq(target, subject.id));
        return;
      }
      await this.orm
        .insert(t)
        .values({
          monthlyUsd: limit,
          ...(subject.kind === "user" ? { userId: subject.id } : { organizationId: subject.id }),
        })
        .onConflictDoUpdate({ target, set: { monthlyUsd: limit } });
    });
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
