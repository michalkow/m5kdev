import { and, count, desc, eq, gte, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { err, ok } from "neverthrow";
import { v4 as uuidv4 } from "uuid";
import { z } from "zod";
import type { ServerResultAsync } from "../base/base.dto";
import { BaseTableRepository, type TableUpdatePayload } from "../base/base.repository";
import * as auth from "./auth.db";
import {
  accountClaimMagicLinkSchemas,
  accountClaimSchemas,
  organizationSchemas,
  waitlistSchema,
  waitlistSchemas,
} from "./auth.dto";
import { oauthAccessTokens, oauthRefreshTokens } from "./auth.oauth.db";
import {
  attachUserToInvitedMember as attachUserToInvitedMemberRow,
  listPendingOrganizationInvitations,
  type PendingOrganizationInvitation,
  softDeleteOrganizationMember,
} from "./auth.utils";

const schema = { ...auth };
type Schema = typeof schema;
type Orm = NodePgDatabase<Schema>;
type AuthTransaction = Parameters<Parameters<Orm["transaction"]>[0]>[0];
type UserRow = typeof auth.users.$inferSelect;
type OrganizationRow = typeof auth.organizations.$inferSelect;
type MemberRow = typeof auth.members.$inferSelect;
type OrganizationMemberRow = typeof auth.members.$inferSelect & {
  invitationId: string | null;
  user: Pick<
    UserRow,
    "id" | "name" | "email" | "role" | "banned" | "emailVerified" | "closedAt"
  > | null;
};

export class AuthUserRepository extends BaseTableRepository<
  Orm,
  Schema,
  Record<string, never>,
  Schema["users"]
> {
  /** Monotonic lifecycle fencing remains authoritative when optional modules are omitted. */
  override async update(
    data: TableUpdatePayload<Schema["users"]>,
    tx?: Orm
  ): ServerResultAsync<UserRow> {
    if (!Object.hasOwn(data, "closedAt"))
      return super.update({ ...data, lifecycleVersion: undefined }, tx);
    const result = await this.throwableQuery(
      async () =>
        (
          await (tx ?? this.orm)
            .update(this.schema.users)
            .set({ ...data, lifecycleVersion: sql`${this.schema.users.lifecycleVersion}+1` })
            .where(eq(this.schema.users.id, data.id))
            .returning()
        )[0]
    );
    if (result.isErr()) return err(result.error);
    return result.value ? ok(result.value) : this.error("NOT_FOUND", "User not found");
  }
  hasCredentialPassword = this.query<string>("hasCredentialPassword")
    .output(z.boolean())
    .handle(async (userId) => {
      const found = await this.throwableQuery(() =>
        this.orm
          .select({ id: this.schema.accounts.id })
          .from(this.schema.accounts)
          .where(
            and(
              eq(this.schema.accounts.userId, userId),
              eq(this.schema.accounts.providerId, "credential"),
              isNotNull(this.schema.accounts.password),
              ne(this.schema.accounts.password, "")
            )
          )
          .limit(1)
      );
      return found.isErr() ? err(found.error) : ok(found.value.length > 0);
    });

  async countLiveUserAdmins(): ServerResultAsync<number> {
    const result = await this.throwableQuery(() =>
      this.orm
        .select({ value: count() })
        .from(this.schema.users)
        .where(
          and(
            eq(this.schema.users.role, "admin"),
            isNull(this.schema.users.closedAt),
            or(isNull(this.schema.users.banned), eq(this.schema.users.banned, false))
          )
        )
    );
    if (result.isErr()) return err(result.error);
    return ok(result.value[0]?.value ?? 0);
  }

  async revokeUserCredentials(userId: string): ServerResultAsync<void> {
    return this.throwableQuery(async () => {
      await this.orm.delete(this.schema.sessions).where(eq(this.schema.sessions.userId, userId));
      await this.orm.delete(this.schema.apikeys).where(eq(this.schema.apikeys.userId, userId));
      await this.orm.delete(oauthAccessTokens).where(eq(oauthAccessTokens.userId, userId));
      await this.orm.delete(oauthRefreshTokens).where(eq(oauthRefreshTokens.userId, userId));
    });
  }

  async purgeUser(userId: string): ServerResultAsync<{ id: string }> {
    return this.throwableQuery(async () => {
      await this.orm
        .delete(this.schema.accountClaimMagicLinks)
        .where(eq(this.schema.accountClaimMagicLinks.userId, userId));
      await this.orm
        .delete(this.schema.accountClaims)
        .where(eq(this.schema.accountClaims.claimUserId, userId));
      await this.orm.delete(this.schema.waitlist).where(eq(this.schema.waitlist.userId, userId));
      await this.orm
        .delete(this.schema.invitations)
        .where(eq(this.schema.invitations.inviterId, userId));
      await this.orm
        .update(this.schema.members)
        .set({ userId: null })
        .where(eq(this.schema.members.userId, userId));
      await this.orm.delete(this.schema.sessions).where(eq(this.schema.sessions.userId, userId));
      await this.orm.delete(this.schema.apikeys).where(eq(this.schema.apikeys.userId, userId));
      await this.orm.delete(oauthAccessTokens).where(eq(oauthAccessTokens.userId, userId));
      await this.orm.delete(oauthRefreshTokens).where(eq(oauthRefreshTokens.userId, userId));
      await this.orm.delete(this.schema.users).where(eq(this.schema.users.id, userId));
      return { id: userId };
    });
  }

  async listClosedUsersBefore(before: Date): ServerResultAsync<UserRow[]> {
    return this.throwableQuery(() =>
      this.orm
        .select()
        .from(this.schema.users)
        .where(and(isNotNull(this.schema.users.closedAt), lte(this.schema.users.closedAt, before)))
    );
  }
}

export class AuthOrganizationRepository extends BaseTableRepository<
  Orm,
  Schema,
  Record<string, never>,
  Schema["organizations"]
> {
  private selectMemberRows(
    organizationId: string,
    filters?: { memberId?: string; userId?: string; includeDeleted?: boolean; limit?: number }
  ) {
    const conditions = [eq(this.schema.members.organizationId, organizationId)];
    if (!filters?.includeDeleted) conditions.push(isNull(this.schema.members.deletedAt));
    if (filters?.memberId) conditions.push(eq(this.schema.members.id, filters.memberId));
    if (filters?.userId) conditions.push(eq(this.schema.members.userId, filters.userId));

    const query = this.orm
      .select({
        id: this.schema.members.id,
        organizationId: this.schema.members.organizationId,
        userId: this.schema.members.userId,
        email: this.schema.members.email,
        name: this.schema.members.name,
        image: this.schema.members.image,
        role: this.schema.members.role,
        createdAt: this.schema.members.createdAt,
        deletedAt: this.schema.members.deletedAt,
        preferences: this.schema.members.preferences,
        metadata: this.schema.members.metadata,
        onboarding: this.schema.members.onboarding,
        flags: this.schema.members.flags,
        invitationId: this.schema.invitations.id,
        user: {
          id: this.schema.users.id,
          name: this.schema.users.name,
          email: this.schema.users.email,
          image: this.schema.users.image,
          role: this.schema.users.role,
          banned: this.schema.users.banned,
          emailVerified: this.schema.users.emailVerified,
          closedAt: this.schema.users.closedAt,
        },
      })
      .from(this.schema.members)
      .leftJoin(this.schema.users, eq(this.schema.members.userId, this.schema.users.id))
      .leftJoin(
        this.schema.invitations,
        and(
          eq(this.schema.invitations.memberId, this.schema.members.id),
          eq(this.schema.invitations.status, "pending")
        )
      )
      .where(and(...conditions))
      .orderBy(sql`lower(coalesce(${this.schema.members.email}, ${this.schema.users.email}))`);

    const limited = filters?.limit ? query.limit(filters.limit) : query;
    return limited.then((rows) => {
      const seen = new Map<string, OrganizationMemberRow>();
      for (const row of rows) {
        if (seen.has(row.id)) continue;
        seen.set(row.id, {
          ...row,
          user: row.user?.id ? row.user : null,
        });
      }
      return [...seen.values()];
    });
  }

  async findLiveMemberByEmail({
    organizationId,
    email,
  }: {
    organizationId: string;
    email: string;
  }): ServerResultAsync<MemberRow | null> {
    const result = await this.throwableQuery(() =>
      this.orm
        .select({ member: this.schema.members })
        .from(this.schema.members)
        .leftJoin(this.schema.users, eq(this.schema.members.userId, this.schema.users.id))
        .where(
          and(
            eq(this.schema.members.organizationId, organizationId),
            isNull(this.schema.members.deletedAt),
            or(
              sql`lower(${this.schema.members.email}) = ${email}`,
              sql`lower(${this.schema.users.email}) = ${email}`
            )
          )
        )
        .limit(1)
    );
    if (result.isErr()) return err(result.error);
    return ok(result.value[0]?.member ?? null);
  }

  async findAttachedMemberByUserId({
    organizationId,
    userId,
  }: {
    organizationId: string;
    userId: string;
  }): ServerResultAsync<MemberRow | null> {
    const result = await this.throwableQuery(() =>
      this.orm
        .select()
        .from(this.schema.members)
        .where(
          and(
            eq(this.schema.members.organizationId, organizationId),
            eq(this.schema.members.userId, userId)
          )
        )
        .limit(1)
    );
    if (result.isErr()) return err(result.error);
    return ok(result.value[0] ?? null);
  }

  async findLeftMemberByEmail({
    organizationId,
    email,
  }: {
    organizationId: string;
    email: string;
  }): ServerResultAsync<MemberRow | null> {
    const result = await this.throwableQuery(() =>
      this.orm
        .select({ member: this.schema.members })
        .from(this.schema.members)
        .leftJoin(this.schema.users, eq(this.schema.members.userId, this.schema.users.id))
        .where(
          and(
            eq(this.schema.members.organizationId, organizationId),
            isNotNull(this.schema.members.deletedAt),
            or(
              sql`lower(${this.schema.members.email}) = ${email}`,
              sql`lower(${this.schema.users.email}) = ${email}`
            )
          )
        )
        .orderBy(desc(this.schema.members.deletedAt))
        .limit(1)
    );
    if (result.isErr()) return err(result.error);
    return ok(result.value[0]?.member ?? null);
  }

  async reviveInvitedMember({
    memberId,
    organizationId,
    email,
    role,
  }: {
    memberId: string;
    organizationId: string;
    email: string;
    role: string;
  }): ServerResultAsync<MemberRow> {
    const result = await this.throwableQuery(() =>
      this.orm
        .update(this.schema.members)
        .set({
          deletedAt: null,
          userId: null,
          email,
          name: email,
          role,
          image: null,
        })
        .where(
          and(
            eq(this.schema.members.id, memberId),
            eq(this.schema.members.organizationId, organizationId)
          )
        )
        .returning()
    );
    if (result.isErr()) return err(result.error);
    const [member] = result.value;
    if (!member) return this.error("NOT_FOUND", "Member not found");
    return ok(member);
  }

  async createInvitedMember({
    organizationId,
    email,
    role,
  }: {
    organizationId: string;
    email: string;
    role: string;
  }): ServerResultAsync<MemberRow> {
    const result = await this.throwableQuery(() =>
      this.orm
        .insert(this.schema.members)
        .values({
          organizationId,
          userId: null,
          email,
          name: email,
          role,
        })
        .returning()
    );
    if (result.isErr()) return err(result.error);
    const [member] = result.value;
    if (!member) return this.error("INTERNAL_SERVER_ERROR");
    return ok(member);
  }

  async findMemberByUserAndOrganization({
    userId,
    organizationId,
  }: {
    userId: string;
    organizationId: string;
  }): ServerResultAsync<OrganizationMemberRow> {
    const live = await this.throwableQuery(() =>
      this.orm
        .select({ id: this.schema.organizations.id })
        .from(this.schema.organizations)
        .where(
          and(
            eq(this.schema.organizations.id, organizationId),
            isNull(this.schema.organizations.closedAt)
          )
        )
        .limit(1)
    );
    if (live.isErr()) return err(live.error);
    if (!live.value[0]) return this.error("NOT_FOUND", "Member not found");
    const result = await this.throwableQuery(() =>
      this.selectMemberRows(organizationId, { userId, limit: 1 })
    );
    if (result.isErr()) return err(result.error);
    const [member] = result.value;
    if (!member) return this.error("NOT_FOUND", "Member not found");
    return ok(member);
  }

  async updateMember({
    id,
    preferences,
    metadata,
    onboarding,
    flags,
  }: {
    id: string;
    preferences?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
    onboarding?: number;
    flags?: string[];
  }): ServerResultAsync<typeof auth.members.$inferSelect> {
    const update: Partial<typeof auth.members.$inferInsert> = {};
    if (preferences !== undefined) update.preferences = preferences;
    if (metadata !== undefined) update.metadata = metadata;
    if (onboarding !== undefined) update.onboarding = onboarding;
    if (flags !== undefined) update.flags = flags;

    const result = await this.throwableQuery(() =>
      this.orm
        .update(this.schema.members)
        .set(update)
        .where(eq(this.schema.members.id, id))
        .returning()
    );
    if (result.isErr()) return err(result.error);
    const [member] = result.value;
    if (!member) return this.error("NOT_FOUND", "Member not found");
    return ok(member);
  }

  async createOrganization(
    {
      name,
      parentId,
      userId,
      role,
      locale,
      currency,
    }: {
      name: string;
      parentId: string | null;
      userId: string;
      role: string;
      locale?: string | null;
      currency?: string | null;
    },
    tx?: Orm | AuthTransaction
  ): ServerResultAsync<{ organization: OrganizationRow; member: MemberRow }> {
    const db = tx ?? this.orm;
    return await this.throwableQuery(() =>
      db.transaction(async (t) => {
        const [organization] = await t
          .insert(this.schema.organizations)
          .values({
            name,
            slug: uuidv4(),
            type: "organization",
            parentId,
            ...(locale ? { locale } : {}),
            ...(currency ? { currency } : {}),
          })
          .returning();

        if (!organization) throw new Error("Failed to create organization");

        const [user] = await t
          .select({
            name: this.schema.users.name,
            image: this.schema.users.image,
            email: this.schema.users.email,
          })
          .from(this.schema.users)
          .where(eq(this.schema.users.id, userId))
          .limit(1);

        const [member] = await t
          .insert(this.schema.members)
          .values({
            userId,
            organizationId: organization.id,
            role,
            email: user?.email ?? null,
            name: user?.name ?? "",
            image: user?.image ?? null,
          })
          .returning();
        if (!member) throw new Error("Failed to create member");

        return { organization, member };
      })
    );
  }

  createSignupOrganization(
    input: {
      userId: string;
      name: string;
      locale?: string;
      currency?: string;
    },
    transaction?: AuthTransaction
  ): ServerResultAsync<{
    organization: OrganizationRow;
    member: MemberRow;
    created: boolean;
  }> {
    return this.throwableQuery(() =>
      (transaction ?? this.orm).transaction(async (tx) => {
        // Serialize retries and concurrent submissions for this User only.
        const [user] = await tx
          .select({ id: this.schema.users.id })
          .from(this.schema.users)
          .where(eq(this.schema.users.id, input.userId))
          .for("update");
        if (!user) throw new Error("User not found");
        const [existing] = await tx
          .select({ organization: this.schema.organizations, member: this.schema.members })
          .from(this.schema.members)
          .innerJoin(
            this.schema.organizations,
            eq(this.schema.organizations.id, this.schema.members.organizationId)
          )
          .where(
            and(
              eq(this.schema.members.userId, input.userId),
              isNull(this.schema.members.deletedAt),
              isNull(this.schema.organizations.closedAt)
            )
          )
          .orderBy(this.schema.members.createdAt)
          .limit(1);
        if (existing) return { ...existing, created: false };
        const created = await this.createOrganization(
          { ...input, parentId: null, role: "owner" },
          tx
        );
        if (created.isErr()) throw created.error;
        return { ...created.value, created: true };
      })
    );
  }

  listOwnedOwnerCurrencies(userId: string): ServerResultAsync<(string | null)[]> {
    return this.throwableQuery(async () => {
      const rows = await this.orm
        .select({ currency: this.schema.organizations.currency })
        .from(this.schema.members)
        .innerJoin(
          this.schema.organizations,
          eq(this.schema.members.organizationId, this.schema.organizations.id)
        )
        .where(
          and(
            eq(this.schema.members.userId, userId),
            eq(this.schema.members.role, "owner"),
            isNull(this.schema.members.deletedAt)
          )
        );
      return rows.map((row) => row.currency);
    });
  }

  listOwnedOrganizations = this.query<string>("listOwnedOrganizations")
    .output(z.array(organizationSchemas.output.simple.pick({ id: true, name: true })))
    .handle(async (userId) => {
      return this.throwableQuery(() =>
        this.orm
          .select({
            id: this.schema.organizations.id,
            name: this.schema.organizations.name,
          })
          .from(this.schema.organizations)
          .innerJoin(
            this.schema.members,
            eq(this.schema.organizations.id, this.schema.members.organizationId)
          )
          .where(
            and(
              eq(this.schema.members.userId, userId),
              eq(this.schema.members.role, "owner"),
              isNull(this.schema.members.deletedAt)
            )
          )
      );
    });

  listLiveOwnedOrganizations = this.query<string>("listLiveOwnedOrganizations")
    .output(z.array(organizationSchemas.output.simple.pick({ id: true, name: true })))
    .handle(async (userId) => {
      return this.throwableQuery(() =>
        this.orm
          .select({
            id: this.schema.organizations.id,
            name: this.schema.organizations.name,
          })
          .from(this.schema.organizations)
          .innerJoin(
            this.schema.members,
            eq(this.schema.organizations.id, this.schema.members.organizationId)
          )
          .where(
            and(
              eq(this.schema.members.userId, userId),
              eq(this.schema.members.role, "owner"),
              isNull(this.schema.members.deletedAt),
              isNull(this.schema.organizations.closedAt)
            )
          )
      );
    });

  listLiveChildOrganizations = this.query<string>("listLiveChildOrganizations")
    .output(z.array(organizationSchemas.output.simple.pick({ id: true, name: true })))
    .handle(async (parentId) => {
      return this.throwableQuery(() =>
        this.orm
          .select({
            id: this.schema.organizations.id,
            name: this.schema.organizations.name,
          })
          .from(this.schema.organizations)
          .where(
            and(
              eq(this.schema.organizations.parentId, parentId),
              isNull(this.schema.organizations.closedAt)
            )
          )
      );
    });

  listChildOrganizations = this.query<string>("listChildOrganizations")
    .output(z.array(organizationSchemas.output.simple.pick({ id: true, name: true })))
    .handle(async (parentId) => {
      return this.throwableQuery(() =>
        this.orm
          .select({
            id: this.schema.organizations.id,
            name: this.schema.organizations.name,
          })
          .from(this.schema.organizations)
          .where(eq(this.schema.organizations.parentId, parentId))
      );
    });

  async countLiveMembers(organizationId: string): ServerResultAsync<number> {
    const result = await this.throwableQuery(() =>
      this.orm
        .select({ value: count() })
        .from(this.schema.members)
        .where(
          and(
            eq(this.schema.members.organizationId, organizationId),
            isNull(this.schema.members.deletedAt)
          )
        )
    );
    if (result.isErr()) return err(result.error);
    return ok(result.value[0]?.value ?? 0);
  }

  async listLiveNonOwnerMembers(organizationId: string): ServerResultAsync<MemberRow[]> {
    return this.throwableQuery(() =>
      this.orm
        .select()
        .from(this.schema.members)
        .where(
          and(
            eq(this.schema.members.organizationId, organizationId),
            ne(this.schema.members.role, "owner"),
            isNull(this.schema.members.deletedAt)
          )
        )
    );
  }

  async listClosedOrganizationsBefore(
    before: Date
  ): ServerResultAsync<Pick<OrganizationRow, "id" | "parentId" | "name" | "closedAt">[]> {
    return this.throwableQuery(() =>
      this.orm
        .select({
          id: this.schema.organizations.id,
          parentId: this.schema.organizations.parentId,
          name: this.schema.organizations.name,
          closedAt: this.schema.organizations.closedAt,
        })
        .from(this.schema.organizations)
        .where(
          and(
            isNotNull(this.schema.organizations.closedAt),
            lte(this.schema.organizations.closedAt, before)
          )
        )
    );
  }

  async purgeOrganization(organizationId: string): ServerResultAsync<{ id: string }> {
    return this.throwableQuery(async () => {
      await this.orm
        .delete(this.schema.invitations)
        .where(eq(this.schema.invitations.organizationId, organizationId));
      await this.orm
        .delete(this.schema.members)
        .where(eq(this.schema.members.organizationId, organizationId));
      await this.orm
        .update(this.schema.sessions)
        .set({
          activeOrganizationId: null,
          activeOrganizationRole: null,
          activeOrganizationMemberId: null,
          activeOrganizationType: null,
        })
        .where(eq(this.schema.sessions.activeOrganizationId, organizationId));
      await this.orm
        .delete(this.schema.organizations)
        .where(eq(this.schema.organizations.id, organizationId));
      return { id: organizationId };
    });
  }

  async clearActiveOrganizationSessions(organizationId: string): ServerResultAsync<void> {
    return this.throwableQuery(async () => {
      await this.orm
        .update(this.schema.sessions)
        .set({
          activeOrganizationId: null,
          activeOrganizationRole: null,
          activeOrganizationMemberId: null,
          activeOrganizationType: null,
        })
        .where(eq(this.schema.sessions.activeOrganizationId, organizationId));
    });
  }

  async listLiveNonOwnerMemberships(userId: string): ServerResultAsync<MemberRow[]> {
    return this.throwableQuery(() =>
      this.orm
        .select()
        .from(this.schema.members)
        .where(
          and(
            eq(this.schema.members.userId, userId),
            ne(this.schema.members.role, "owner"),
            isNull(this.schema.members.deletedAt)
          )
        )
    );
  }

  listUserOrganizations = this.query<string>("listUserOrganizations")
    .output(z.array(organizationSchemas.output.simple))
    .handle(async (userId) => {
      return this.throwableQuery(() =>
        this.orm
          .select({
            id: this.schema.organizations.id,
            name: this.schema.organizations.name,
            slug: this.schema.organizations.slug,
            logo: this.schema.organizations.logo,
            type: this.schema.organizations.type,
            parentId: this.schema.organizations.parentId,
            onboarding: this.schema.organizations.onboarding,
            locale: this.schema.organizations.locale,
            currency: this.schema.organizations.currency,
            // Deprecated projection; retirement #167, docs/agents/test-plan-migration.md.
            billingExempt: this.schema.organizations.billingExempt,
            createdAt: this.schema.organizations.createdAt,
            closedAt: this.schema.organizations.closedAt,
          })
          .from(this.schema.organizations)
          .innerJoin(
            this.schema.members,
            eq(this.schema.organizations.id, this.schema.members.organizationId)
          )
          .where(
            and(
              eq(this.schema.members.userId, userId),
              isNull(this.schema.members.deletedAt),
              isNull(this.schema.organizations.closedAt)
            )
          )
          .then((rows) => {
            const seen = new Set<string>();
            return rows.filter((row) => {
              if (seen.has(row.id)) return false;
              seen.add(row.id);
              return true;
            });
          })
      );
    });

  async listOrganizationMembers(
    organizationId: string
  ): ServerResultAsync<OrganizationMemberRow[]> {
    return this.throwableQuery(() => this.selectMemberRows(organizationId));
  }

  async addOrganizationMember({
    organizationId,
    userId,
    role,
  }: {
    organizationId: string;
    userId: string;
    role: string;
  }): ServerResultAsync<OrganizationMemberRow> {
    const organization = await this.findById(organizationId, undefined, ["id"]);
    if (organization.isErr()) return err(organization.error);
    if (!organization.value) return this.error("NOT_FOUND", "Organization not found");

    const userResult = await this.throwableQuery(() =>
      this.orm
        .select({
          id: this.schema.users.id,
          name: this.schema.users.name,
          image: this.schema.users.image,
          email: this.schema.users.email,
        })
        .from(this.schema.users)
        .where(eq(this.schema.users.id, userId))
        .limit(1)
    );
    if (userResult.isErr()) return err(userResult.error);
    const [user] = userResult.value;
    if (!user) return this.error("NOT_FOUND", "User not found");

    const existingResult = await this.throwableQuery(() =>
      this.orm
        .select()
        .from(this.schema.members)
        .where(
          and(
            eq(this.schema.members.organizationId, organizationId),
            eq(this.schema.members.userId, userId)
          )
        )
        .limit(1)
    );
    if (existingResult.isErr()) return err(existingResult.error);
    const [existing] = existingResult.value;

    if (existing && !existing.deletedAt) {
      return this.error("CONFLICT", "User is already a member");
    }

    if (existing?.deletedAt) {
      const reviveResult = await this.throwableQuery(() =>
        this.orm
          .update(this.schema.members)
          .set({
            deletedAt: null,
            role,
            name: user.name,
            email: user.email,
            image: user.image ?? null,
          })
          .where(eq(this.schema.members.id, existing.id))
          .returning({ id: this.schema.members.id })
      );
      if (reviveResult.isErr()) return err(reviveResult.error);
      const [revived] = reviveResult.value;
      if (!revived) return this.error("INTERNAL_SERVER_ERROR");

      const memberResult = await this.throwableQuery(() =>
        this.selectMemberRows(organizationId, { memberId: revived.id, limit: 1 })
      );
      if (memberResult.isErr()) return err(memberResult.error);
      const [member] = memberResult.value;
      if (!member) return this.error("NOT_FOUND", "Member not found");
      return ok(member);
    }

    const insertResult = await this.throwableQuery(() =>
      this.orm
        .insert(this.schema.members)
        .values({
          organizationId,
          userId,
          role,
          email: user.email,
          name: user.name,
          image: user.image ?? null,
        })
        .returning({ id: this.schema.members.id })
    );
    if (insertResult.isErr()) return err(insertResult.error);
    const [inserted] = insertResult.value;
    if (!inserted) return this.error("INTERNAL_SERVER_ERROR");

    const memberResult = await this.throwableQuery(() =>
      this.selectMemberRows(organizationId, { memberId: inserted.id, limit: 1 })
    );
    if (memberResult.isErr()) return err(memberResult.error);
    const [member] = memberResult.value;
    if (!member) return this.error("NOT_FOUND", "Member not found");
    return ok(member);
  }

  async updateOrganizationMemberName({
    organizationId,
    memberId,
    name,
  }: {
    organizationId: string;
    memberId: string;
    name: string;
  }): ServerResultAsync<OrganizationMemberRow> {
    const existingResult = await this.throwableQuery(() =>
      this.selectMemberRows(organizationId, { memberId, limit: 1 })
    );
    if (existingResult.isErr()) return err(existingResult.error);
    const [existing] = existingResult.value;
    if (!existing) return this.error("NOT_FOUND", "Member not found");

    const updateResult = await this.throwableQuery(() =>
      this.orm.transaction(async (tx) => {
        await tx
          .update(this.schema.members)
          .set({ name })
          .where(
            and(
              eq(this.schema.members.id, memberId),
              eq(this.schema.members.organizationId, organizationId)
            )
          );

        if (existing.userId) {
          await tx
            .update(this.schema.users)
            .set({ name, updatedAt: new Date() })
            .where(eq(this.schema.users.id, existing.userId));
        }
      })
    );
    if (updateResult.isErr()) return err(updateResult.error);

    const memberResult = await this.throwableQuery(() =>
      this.selectMemberRows(organizationId, { memberId, limit: 1 })
    );
    if (memberResult.isErr()) return err(memberResult.error);
    const [member] = memberResult.value;
    if (!member) return this.error("NOT_FOUND", "Member not found");
    return ok(member);
  }

  async updateOrganizationMemberRole({
    organizationId,
    memberId,
    role,
  }: {
    organizationId: string;
    memberId: string;
    role: string;
  }): ServerResultAsync<OrganizationMemberRow> {
    const existingResult = await this.throwableQuery(() =>
      this.selectMemberRows(organizationId, { memberId, limit: 1 })
    );
    if (existingResult.isErr()) return err(existingResult.error);
    const [existing] = existingResult.value;
    if (!existing) return this.error("NOT_FOUND", "Member not found");

    const updateResult = await this.throwableQuery(() =>
      this.orm.transaction(async (tx) => {
        await tx
          .update(this.schema.members)
          .set({ role })
          .where(
            and(
              eq(this.schema.members.id, memberId),
              eq(this.schema.members.organizationId, organizationId)
            )
          );

        if (existing.userId) {
          await tx
            .update(this.schema.sessions)
            .set({ activeOrganizationRole: role })
            .where(
              and(
                eq(this.schema.sessions.userId, existing.userId),
                eq(this.schema.sessions.activeOrganizationId, organizationId)
              )
            );
        }
      })
    );
    if (updateResult.isErr()) return err(updateResult.error);

    const memberResult = await this.throwableQuery(() =>
      this.selectMemberRows(organizationId, { memberId, limit: 1 })
    );
    if (memberResult.isErr()) return err(memberResult.error);
    const [member] = memberResult.value;
    if (!member) return this.error("NOT_FOUND", "Member not found");
    return ok(member);
  }

  async findLiveOrganizationMember({
    organizationId,
    memberId,
  }: {
    organizationId: string;
    memberId: string;
  }): ServerResultAsync<OrganizationMemberRow> {
    const memberResult = await this.throwableQuery(() =>
      this.selectMemberRows(organizationId, { memberId, limit: 1 })
    );
    if (memberResult.isErr()) return err(memberResult.error);
    const [member] = memberResult.value;
    if (!member) return this.error("NOT_FOUND", "Member not found");
    return ok(member);
  }

  async listLiveOwners(organizationId: string): ServerResultAsync<OrganizationMemberRow[]> {
    const membersResult = await this.throwableQuery(() => this.selectMemberRows(organizationId));
    if (membersResult.isErr()) return err(membersResult.error);
    return ok(membersResult.value.filter((member) => member.role === "owner"));
  }

  async transferOrganizationOwner({
    organizationId,
    previousOwnerMemberId,
    previousOwnerUserId,
    nextOwnerMemberId,
    nextOwnerUserId,
  }: {
    organizationId: string;
    previousOwnerMemberId: string;
    previousOwnerUserId: string | null;
    nextOwnerMemberId: string;
    nextOwnerUserId: string;
  }): ServerResultAsync<{
    previousOwner: OrganizationMemberRow;
    owner: OrganizationMemberRow;
  }> {
    const updateResult = await this.throwableQuery(() =>
      this.orm.transaction(async (tx) => {
        await tx
          .update(this.schema.members)
          .set({ role: "admin" })
          .where(
            and(
              eq(this.schema.members.id, previousOwnerMemberId),
              eq(this.schema.members.organizationId, organizationId)
            )
          );

        await tx
          .update(this.schema.members)
          .set({ role: "owner" })
          .where(
            and(
              eq(this.schema.members.id, nextOwnerMemberId),
              eq(this.schema.members.organizationId, organizationId)
            )
          );

        if (previousOwnerUserId) {
          await tx
            .update(this.schema.sessions)
            .set({ activeOrganizationRole: "admin" })
            .where(
              and(
                eq(this.schema.sessions.userId, previousOwnerUserId),
                eq(this.schema.sessions.activeOrganizationId, organizationId)
              )
            );
        }

        await tx
          .update(this.schema.sessions)
          .set({ activeOrganizationRole: "owner" })
          .where(
            and(
              eq(this.schema.sessions.userId, nextOwnerUserId),
              eq(this.schema.sessions.activeOrganizationId, organizationId)
            )
          );
      })
    );
    if (updateResult.isErr()) return err(updateResult.error);

    const previousOwnerResult = await this.throwableQuery(() =>
      this.selectMemberRows(organizationId, { memberId: previousOwnerMemberId, limit: 1 })
    );
    if (previousOwnerResult.isErr()) return err(previousOwnerResult.error);
    const [previousOwner] = previousOwnerResult.value;
    if (!previousOwner) return this.error("NOT_FOUND", "Member not found");

    const ownerResult = await this.throwableQuery(() =>
      this.selectMemberRows(organizationId, { memberId: nextOwnerMemberId, limit: 1 })
    );
    if (ownerResult.isErr()) return err(ownerResult.error);
    const [owner] = ownerResult.value;
    if (!owner) return this.error("NOT_FOUND", "Member not found");

    return ok({ previousOwner, owner });
  }

  async removeOrganizationMember({
    organizationId,
    memberId,
  }: {
    organizationId: string;
    memberId: string;
  }): ServerResultAsync<{ id: string }> {
    const existingResult = await this.throwableQuery(() =>
      this.selectMemberRows(organizationId, { memberId, limit: 1 })
    );
    if (existingResult.isErr()) return err(existingResult.error);
    const [existing] = existingResult.value;
    if (!existing) return this.error("NOT_FOUND", "Member not found");

    const removeResult = await this.throwableQuery(() =>
      softDeleteOrganizationMember(this.orm, {
        memberId,
        organizationId,
        userId: existing.userId,
      })
    );
    if (removeResult.isErr()) return err(removeResult.error);
    if (!removeResult.value) return this.error("NOT_FOUND", "Member not found");
    return ok(removeResult.value);
  }

  async attachUserToInvitedMember({
    memberId,
    organizationId,
    userId,
    name,
    email,
    image,
  }: {
    memberId: string;
    organizationId: string;
    userId: string;
    name: string;
    email: string;
    image: string | null;
  }): ServerResultAsync<OrganizationMemberRow> {
    const existingResult = await this.throwableQuery(() =>
      this.selectMemberRows(organizationId, { memberId, limit: 1 })
    );
    if (existingResult.isErr()) return err(existingResult.error);
    const [existing] = existingResult.value;
    if (!existing) return this.error("NOT_FOUND", "Member not found");

    const attached = await this.throwableQuery(() =>
      attachUserToInvitedMemberRow(this.orm, {
        memberId,
        organizationId,
        userId,
        name,
        email,
        image,
      })
    );
    if (attached.isErr()) return err(attached.error);
    if (!attached.value.ok) {
      if (attached.value.reason === "conflict") {
        return this.error("CONFLICT", "Membership already belongs to another User");
      }
      return this.error("NOT_FOUND", "Member not found");
    }

    const memberResult = await this.throwableQuery(() =>
      this.selectMemberRows(organizationId, { memberId, limit: 1 })
    );
    if (memberResult.isErr()) return err(memberResult.error);
    const [member] = memberResult.value;
    if (!member) return this.error("NOT_FOUND", "Member not found");
    return ok(member);
  }

  async activateOrganizationSession({
    sessionId,
    userId,
    organizationId,
    role,
    memberId,
    organizationType,
  }: {
    sessionId?: string;
    userId: string;
    organizationId: string;
    role: string;
    memberId: string;
    organizationType: string | null;
  }): ServerResultAsync<void> {
    const result = await this.throwableQuery(() =>
      this.orm
        .update(this.schema.sessions)
        .set({
          activeOrganizationId: organizationId,
          activeOrganizationRole: role,
          activeOrganizationMemberId: memberId,
          activeOrganizationType: organizationType,
        })
        .where(
          sessionId
            ? eq(this.schema.sessions.id, sessionId)
            : eq(this.schema.sessions.userId, userId)
        )
    );
    if (result.isErr()) return err(result.error);
    return ok(undefined);
  }
}

export class AuthInvitationRepository extends BaseTableRepository<
  Orm,
  Schema,
  Record<string, never>,
  Schema["invitations"]
> {
  listPendingForEmail(email: string): ServerResultAsync<PendingOrganizationInvitation[]> {
    return this.throwableQuery(() => listPendingOrganizationInvitations({ orm: this.orm, email }));
  }

  async findPendingByMemberId(
    memberId: string
  ): ServerResultAsync<typeof auth.invitations.$inferSelect | null> {
    const result = await this.throwableQuery(() =>
      this.orm
        .select()
        .from(this.schema.invitations)
        .where(
          and(
            eq(this.schema.invitations.memberId, memberId),
            eq(this.schema.invitations.status, "pending")
          )
        )
        .limit(1)
    );
    if (result.isErr()) return err(result.error);
    return ok(result.value[0] ?? null);
  }

  async findPendingLeftoverByEmail({
    organizationId,
    email,
  }: {
    organizationId: string;
    email: string;
  }): ServerResultAsync<(typeof auth.invitations.$inferSelect)[]> {
    const result = await this.throwableQuery(() =>
      this.orm
        .select()
        .from(this.schema.invitations)
        .where(
          and(
            eq(this.schema.invitations.organizationId, organizationId),
            eq(this.schema.invitations.status, "pending"),
            isNull(this.schema.invitations.memberId),
            sql`lower(${this.schema.invitations.email}) = ${email}`
          )
        )
    );
    if (result.isErr()) return err(result.error);
    return ok(result.value);
  }

  async listPendingByOrganization(
    organizationId: string
  ): ServerResultAsync<(typeof auth.invitations.$inferSelect)[]> {
    const result = await this.throwableQuery(() =>
      this.orm
        .select()
        .from(this.schema.invitations)
        .where(
          and(
            eq(this.schema.invitations.organizationId, organizationId),
            eq(this.schema.invitations.status, "pending")
          )
        )
    );
    if (result.isErr()) return err(result.error);
    return ok(result.value);
  }

  async listExpiredPendingByOrganization(
    organizationId: string
  ): ServerResultAsync<(typeof auth.invitations.$inferSelect)[]> {
    const result = await this.throwableQuery(() =>
      this.orm
        .select()
        .from(this.schema.invitations)
        .where(
          and(
            eq(this.schema.invitations.organizationId, organizationId),
            eq(this.schema.invitations.status, "pending"),
            lte(this.schema.invitations.expiresAt, new Date())
          )
        )
    );
    if (result.isErr()) return err(result.error);
    return ok(result.value);
  }
}

export class AuthWaitlistRepository extends BaseTableRepository<
  Orm,
  Schema,
  Record<string, never>,
  Schema["waitlist"]
> {
  /** Serialize public registration retries without changing historical invite/code rows. */
  async register(input: z.infer<typeof waitlistSchemas.input.join> & { status: "WAITLIST" }) {
    return this.throwableQuery(() =>
      this.orm.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`waitlist:${input.email}`}, 0))`
        );
        const [existing] = await tx
          .select()
          .from(this.schema.waitlist)
          .where(
            and(
              eq(sql`lower(trim(${this.schema.waitlist.email}))`, input.email),
              eq(this.schema.waitlist.status, input.status),
              isNull(this.schema.waitlist.userId)
            )
          )
          .orderBy(desc(this.schema.waitlist.createdAt))
          .limit(1);
        if (existing) return { entry: existing, created: false };
        const [entry] = await tx.insert(this.schema.waitlist).values(input).returning();
        return { entry, created: true };
      })
    );
  }

  async getUserWaitlistCount(userId: string, tx?: Orm): ServerResultAsync<number> {
    const db = tx ?? this.orm;
    const result = await this.throwableQuery(() =>
      db
        .select({ count: count() })
        .from(this.schema.waitlist)
        .where(and(eq(this.schema.waitlist.userId, userId), isNotNull(this.schema.waitlist.email)))
    );
    if (result.isErr()) return err(result.error);
    const [waitlist] = result.value;
    return ok(waitlist.count ?? 0);
  }

  async getUserWaitlistCodeCount(userId: string, tx?: Orm): ServerResultAsync<number> {
    const db = tx ?? this.orm;
    const result = await this.throwableQuery(() =>
      db
        .select({ count: count() })
        .from(this.schema.waitlist)
        .where(and(eq(this.schema.waitlist.userId, userId), isNull(this.schema.waitlist.email)))
    );
    if (result.isErr()) return err(result.error);
    const [waitlist] = result.value;
    return ok(waitlist.count ?? 0);
  }

  inviteFromWaitlist = this.query("inviteFromWaitlist")
    .input(waitlistSchemas.input.inviteFrom)
    .output(waitlistSchema)
    .handle(async ({ id }) => {
      const result = await this.throwableQuery(() =>
        this.orm
          .update(this.schema.waitlist)
          .set({
            status: "INVITED",
            updatedAt: new Date(),
            code: uuidv4(),
            expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 14),
          })
          .where(eq(this.schema.waitlist.id, id))
          .returning()
      );
      if (result.isErr()) return err(result.error);
      const [waitlist] = result.value;
      return waitlist;
    });

  inviteToWaitlist = this.query<{ email: string; userId: string; name?: string }>(
    "inviteToWaitlist"
  )
    .output(waitlistSchemas.output.full)
    .handle(async ({ email, userId, name }) => {
      const result = await this.throwableQuery(() =>
        this.orm
          .insert(this.schema.waitlist)
          .values({
            email,
            name,
            status: "INVITED",
            code: uuidv4(),
            expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24),
            userId,
          })
          .returning()
      );
      if (result.isErr()) return err(result.error);
      const [waitlist] = result.value;
      return waitlist;
    });

  createWaitlistCode = this.query<{ userId: string; name?: string }>("createWaitlistCode")
    .output(waitlistSchemas.output.full)
    .handle(async ({ userId, name }) => {
      const result = await this.throwableQuery(() =>
        this.orm
          .insert(this.schema.waitlist)
          .values({
            name,
            status: "INVITED",
            code: uuidv4(),
            expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24),
            userId,
          })
          .returning()
      );
      if (result.isErr()) return err(result.error);
      const [waitlist] = result.value;
      return waitlist;
    });

  removeFromWaitlist = this.query("removeFromWaitlist")
    .input(waitlistSchemas.input.remove)
    .output(waitlistSchemas.output.single)
    .handle(async ({ id }) => {
      const result = await this.throwableQuery(() =>
        this.orm
          .update(this.schema.waitlist)
          .set({ status: "REMOVED" })
          .where(eq(this.schema.waitlist.id, id))
          .returning()
      );
      if (result.isErr()) return err(result.error);
      const [waitlist] = result.value;
      return waitlist;
    });

  async validateWaitlistCode(code: string, tx?: Orm): ServerResultAsync<{ status: string }> {
    const db = tx ?? this.orm;
    const waitlistResult = await this.throwableQuery(() =>
      db.select().from(this.schema.waitlist).where(eq(this.schema.waitlist.code, code)).limit(1)
    );
    if (waitlistResult.isErr()) return err(waitlistResult.error);
    const [waitlist] = waitlistResult.value;
    if (!waitlist) return ok({ status: "NOT_FOUND" });
    if (waitlist.expiresAt && waitlist.expiresAt < new Date()) return ok({ status: "EXPIRED" });
    if (waitlist.status !== "INVITED") return ok({ status: "INVALID" });
    return ok({ status: "VALID" });
  }
}

export class AuthAccountClaimRepository extends BaseTableRepository<
  Orm,
  Schema,
  Record<string, never>,
  Schema["accountClaims"]
> {
  createAccountClaimCode = this.query("createAccountClaimCode")
    .input(accountClaimMagicLinkSchemas.input.create)
    .output(accountClaimSchemas.output.claim)
    .handle(async ({ userId, expiresInHours = 24 * 14 }) => {
      const result = await this.throwableQuery(() =>
        this.orm
          .insert(this.schema.accountClaims)
          .values({
            claimUserId: userId,
            code: uuidv4(),
            status: "INVITED",
            expiresAt: new Date(Date.now() + 1000 * 60 * 60 * expiresInHours),
          })
          .returning()
      );
      if (result.isErr()) return err(result.error);
      const [claim] = result.value;
      return claim;
    });

  findPendingAccountClaimForUser = this.query<string>("findPendingAccountClaimForUser")
    .output(accountClaimSchemas.output.claim.nullable())
    .handle(async (userId) => {
      const result = await this.throwableQuery(() =>
        this.orm
          .select()
          .from(this.schema.accountClaims)
          .where(
            and(
              eq(this.schema.accountClaims.claimUserId, userId),
              eq(this.schema.accountClaims.status, "INVITED"),
              gte(this.schema.accountClaims.expiresAt, new Date())
            )
          )
          .orderBy(desc(this.schema.accountClaims.createdAt))
          .limit(1)
      );
      if (result.isErr()) return err(result.error);
      const [claim] = result.value;
      return claim ?? null;
    });

  async validateAccountClaimCode(code: string, tx?: Orm): ServerResultAsync<{ status: string }> {
    const db = tx ?? this.orm;
    const claimResult = await this.throwableQuery(() =>
      db
        .select()
        .from(this.schema.accountClaims)
        .where(eq(this.schema.accountClaims.code, code))
        .limit(1)
    );
    if (claimResult.isErr()) return err(claimResult.error);
    const [claim] = claimResult.value;
    if (!claim) return ok({ status: "NOT_FOUND" });
    if (claim.expiresAt && claim.expiresAt < new Date()) return ok({ status: "EXPIRED" });
    if (claim.status !== "INVITED") return ok({ status: "INVALID" });
    return ok({ status: "VALID" });
  }

  findAccountClaimByCode = this.query("findAccountClaimByCode")
    .input(waitlistSchemas.input.validateCode)
    .output(accountClaimSchemas.output.claim.nullable())
    .handle(async ({ code }) => {
      const result = await this.throwableQuery(() =>
        this.orm
          .select()
          .from(this.schema.accountClaims)
          .where(
            and(
              eq(this.schema.accountClaims.code, code),
              eq(this.schema.accountClaims.status, "INVITED"),
              gte(this.schema.accountClaims.expiresAt, new Date())
            )
          )
          .limit(1)
      );
      if (result.isErr()) return err(result.error);
      const [claim] = result.value;
      return claim ?? null;
    });

  findAccountClaimById = this.query<string>("findAccountClaimById")
    .output(accountClaimSchemas.output.claim.nullable())
    .handle(async (id) => {
      const result = await this.throwableQuery(() =>
        this.orm
          .select()
          .from(this.schema.accountClaims)
          .where(eq(this.schema.accountClaims.id, id))
          .limit(1)
      );
      if (result.isErr()) return err(result.error);
      const [claim] = result.value;
      return claim ?? null;
    });

  async setAccountClaimEmail(
    { userId, email, claimId }: { userId: string; email: string; claimId?: string },
    tx?: Orm
  ): ServerResultAsync<{ status: boolean }> {
    const db = tx ?? this.orm;
    const normalizedEmail = email.toLowerCase();

    const existingUserResult = await this.throwableQuery(() =>
      db
        .select({ id: this.schema.users.id })
        .from(this.schema.users)
        .where(and(eq(this.schema.users.email, normalizedEmail), ne(this.schema.users.id, userId)))
        .limit(1)
    );
    if (existingUserResult.isErr()) return err(existingUserResult.error);
    const [existingUser] = existingUserResult.value;
    if (existingUser) {
      return this.error("BAD_REQUEST", "Email is already in use");
    }

    const claimResult = await this.throwableQuery(() =>
      db
        .select({ id: this.schema.accountClaims.id })
        .from(this.schema.accountClaims)
        .where(
          and(
            eq(this.schema.accountClaims.claimUserId, userId),
            ...(claimId ? [eq(this.schema.accountClaims.id, claimId)] : []),
            eq(this.schema.accountClaims.status, "INVITED"),
            gte(this.schema.accountClaims.expiresAt, new Date())
          )
        )
        .orderBy(desc(this.schema.accountClaims.createdAt))
        .limit(1)
    );
    if (claimResult.isErr()) return err(claimResult.error);
    const [claim] = claimResult.value;
    if (!claim) {
      return this.error("BAD_REQUEST", "No pending claim found");
    }

    const updateUserResult = await this.throwableQuery(() =>
      db
        .update(this.schema.users)
        .set({
          email: normalizedEmail,
          emailVerified: false,
          updatedAt: new Date(),
        })
        .where(eq(this.schema.users.id, userId))
    );
    if (updateUserResult.isErr()) return err(updateUserResult.error);

    const updateClaimResult = await this.throwableQuery(() =>
      db
        .update(this.schema.accountClaims)
        .set({
          claimedEmail: normalizedEmail,
          updatedAt: new Date(),
        })
        .where(eq(this.schema.accountClaims.id, claim.id))
    );
    if (updateClaimResult.isErr()) return err(updateClaimResult.error);

    return ok({ status: true });
  }

  async acceptAccountClaim(
    userId: string,
    tx?: Orm,
    claimId?: string
  ): ServerResultAsync<{ status: boolean }> {
    const db = tx ?? this.orm;
    const claimResult = await this.throwableQuery(() =>
      db
        .select({ id: this.schema.accountClaims.id })
        .from(this.schema.accountClaims)
        .where(
          and(
            eq(this.schema.accountClaims.claimUserId, userId),
            ...(claimId ? [eq(this.schema.accountClaims.id, claimId)] : []),
            eq(this.schema.accountClaims.status, "INVITED"),
            gte(this.schema.accountClaims.expiresAt, new Date())
          )
        )
        .orderBy(desc(this.schema.accountClaims.createdAt))
        .limit(1)
    );
    if (claimResult.isErr()) return err(claimResult.error);
    const [claim] = claimResult.value;
    if (!claim) return ok({ status: true });

    const userResult = await this.throwableQuery(() =>
      db
        .select({ email: this.schema.users.email })
        .from(this.schema.users)
        .where(eq(this.schema.users.id, userId))
        .limit(1)
    );
    if (userResult.isErr()) return err(userResult.error);
    const [user] = userResult.value;
    if (!user) return this.error("BAD_REQUEST", "User not found");

    const verifyUserResult = await this.throwableQuery(() =>
      db
        .update(this.schema.users)
        .set({
          emailVerified: true,
          updatedAt: new Date(),
        })
        .where(eq(this.schema.users.id, userId))
    );
    if (verifyUserResult.isErr()) return err(verifyUserResult.error);

    const updateResult = await this.throwableQuery(() =>
      db
        .update(this.schema.accountClaims)
        .set({
          status: "ACCEPTED",
          claimedAt: new Date(),
          claimedEmail: user?.email ?? null,
          updatedAt: new Date(),
        })
        .where(eq(this.schema.accountClaims.id, claim.id))
    );
    if (updateResult.isErr()) return err(updateResult.error);
    return ok({ status: true });
  }

  listAccountClaimMagicLinks = this.query("listAccountClaimMagicLinks")
    .input(accountClaimMagicLinkSchemas.input.listLinks)
    .output(z.array(accountClaimMagicLinkSchemas.output.single))
    .handle(async ({ claimId }) => {
      return this.throwableQuery(() =>
        this.orm
          .select({
            id: this.schema.accountClaimMagicLinks.id,
            claimId: this.schema.accountClaimMagicLinks.claimId,
            userId: this.schema.accountClaimMagicLinks.userId,
            email: this.schema.accountClaimMagicLinks.email,
            url: this.schema.accountClaimMagicLinks.url,
            expiresAt: this.schema.accountClaimMagicLinks.expiresAt,
            createdAt: this.schema.accountClaimMagicLinks.createdAt,
          })
          .from(this.schema.accountClaimMagicLinks)
          .where(eq(this.schema.accountClaimMagicLinks.claimId, claimId))
          .orderBy(desc(this.schema.accountClaimMagicLinks.createdAt))
      );
    });

  latestAccountClaimMagicLink = this.query("latestAccountClaimMagicLink")
    .input(accountClaimMagicLinkSchemas.input.listLinks.extend({ id: z.string().optional() }))
    .output(accountClaimMagicLinkSchemas.output.single.nullable())
    .handle(async ({ claimId, id }) => {
      const result = await this.throwableQuery(() =>
        this.orm
          .select({
            id: this.schema.accountClaimMagicLinks.id,
            claimId: this.schema.accountClaimMagicLinks.claimId,
            userId: this.schema.accountClaimMagicLinks.userId,
            email: this.schema.accountClaimMagicLinks.email,
            url: this.schema.accountClaimMagicLinks.url,
            expiresAt: this.schema.accountClaimMagicLinks.expiresAt,
            createdAt: this.schema.accountClaimMagicLinks.createdAt,
          })
          .from(this.schema.accountClaimMagicLinks)
          .where(
            and(
              eq(this.schema.accountClaimMagicLinks.claimId, claimId),
              ...(id ? [eq(this.schema.accountClaimMagicLinks.id, id)] : [])
            )
          )
          .orderBy(desc(this.schema.accountClaimMagicLinks.createdAt))
          .limit(1)
      );
      if (result.isErr()) return err(result.error);
      const [link] = result.value;
      return link ?? null;
    });
}
