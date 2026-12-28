import { and, eq, gte, isNull } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { QueryFindInput } from "../base/base.repository";
import type * as auth from "./auth.db";

export function waitlistCodeQuery(code: string): QueryFindInput {
  return { filters: [{ columnId: "code", type: "string", method: "equals", value: code }] };
}

interface SignupQuery {
  db: Pick<NodePgDatabase<typeof auth>, "select">;
  schema: typeof auth;
}

export async function listOwnedOrganizationCurrencies({
  db,
  schema,
  userId,
}: SignupQuery & { userId: string }) {
  const rows = await db
    .select({ currency: schema.organizations.currency })
    .from(schema.members)
    .innerJoin(schema.organizations, eq(schema.members.organizationId, schema.organizations.id))
    .where(
      and(
        eq(schema.members.userId, userId),
        eq(schema.members.role, "owner"),
        isNull(schema.members.deletedAt)
      )
    );
  return rows.map((row) => row.currency);
}

export async function findSignupInvitation({
  db,
  schema,
  code,
  email,
}: SignupQuery & { code: string; email: string }) {
  const [invitation] = await db
    .select({
      organizationId: schema.invitations.organizationId,
      memberId: schema.invitations.memberId,
    })
    .from(schema.invitations)
    .where(
      and(
        eq(schema.invitations.email, email),
        eq(schema.invitations.id, code),
        eq(schema.invitations.status, "pending"),
        gte(schema.invitations.expiresAt, new Date())
      )
    )
    .limit(1);
  return invitation;
}
