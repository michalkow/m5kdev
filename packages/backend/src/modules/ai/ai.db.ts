import { sql } from "drizzle-orm";
import {
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { v4 as uuidv4 } from "uuid";
import { appDatabaseSchema } from "../../base/database.schema";
import { members, organizations, users } from "../auth/auth.db";

export const chats = appDatabaseSchema.table("chats", {
  id: text("id").primaryKey().$default(uuidv4),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text("title"),
  type: text("type"),
  conversation: jsonb("conversation"),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).$default(
    () => new Date()
  ),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
    .notNull()
    .$default(() => new Date()),
});

export const aiUsage = appDatabaseSchema.table(
  "ai_usage",
  {
    id: text("id").primaryKey().$default(uuidv4),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    memberId: text("member_id").references(() => members.id, { onDelete: "set null" }),
    teamId: text("team_id"),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null",
    }),
    feature: text("feature").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    totalTokens: integer("total_tokens"),
    cost: doublePrecision("cost"),
    operationId: text("operation_id"),
    executionId: text("execution_id"),
    scope: text("scope"),
    status: text("status"),
    generationId: text("generation_id"),
    reportedModel: text("reported_model"),
    reportedProvider: text("reported_provider"),
    traceId: text("trace_id"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .$default(() => new Date()),
    metadata: jsonb("metadata"),
  },
  (t) => [
    index("ai_usage_user_month").on(t.userId, t.createdAt),
    index("ai_usage_org_month").on(t.organizationId, t.createdAt),
    index("ai_usage_scope_month").on(t.scope, t.createdAt),
  ]
);
export const aiAllowanceOverrides = appDatabaseSchema.table(
  "ai_allowance_overrides",
  {
    id: text("id").primaryKey().$default(uuidv4),
    userId: text("user_id")
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .unique()
      .references(() => organizations.id, { onDelete: "cascade" }),
    monthlyUsd: doublePrecision("monthly_usd"),
  },
  (t) => [
    check("ai_allowance_one_subject", sql`num_nonnulls(${t.userId},${t.organizationId})=1`),
    check("ai_allowance_nonnegative", sql`${t.monthlyUsd} >= 0`),
  ]
);
