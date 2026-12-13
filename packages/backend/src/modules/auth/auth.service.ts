import { randomUUID } from "node:crypto";
import type { PublicExperience } from "@m5kdev/commons/modules/app/experience.schema";
import {
  type AuthLocaleConfig,
  getAllowedLocaleCodes,
  resolveAppLocale,
  toCanonicalLocale,
} from "@m5kdev/commons/modules/auth/auth.locale";
import {
  DEFAULT_AUTH_ROLES,
  isAllowedRole,
  type NormalizedAuthRolesConfig,
} from "@m5kdev/commons/modules/auth/auth.roles";
import {
  type ServerEventChange,
  type ServerEventEnvelope,
  serverEventEnvelopeSchema,
} from "@m5kdev/commons/modules/base/server-event.schema";
import type { QueryInput } from "@m5kdev/commons/modules/schemas/query.schema";
import type { InferSelectModel } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { TFunction } from "i18next";
import { err, ok } from "neverthrow";
import { z } from "zod";
import type { BackendAppMetadata } from "../../app";
import type { ServerEventBus } from "../../base/server-event";
import { ExperienceContextError, resolveWebDestination } from "../../experience";
import type { AppI18n } from "../../i18n/app-i18n";
import { posthogCapture } from "../../utils/posthog";
import type { OrganizationContext, RequestContext } from "../../utils/trpc";
import type { ServerResult, ServerResultAsync } from "../base/base.dto";
import type { ResourceGrant } from "../base/base.grants";
import { BasePermissionService } from "../base/base.service";
import type { BillingService } from "../billing/billing.service";
import type { EmailService } from "../email/email.service";
import {
  type AuthPresentation,
  accountClaimPath,
  accountClaimSubject,
  issueAuthFlow,
  verifyClaimContinuation,
  verifyInvitationContinuation,
  verifyWaitlistContinuation,
} from "./auth.continuation";
import * as auth from "./auth.db";
import {
  accountClaimMagicLinkSchemas,
  accountClaimSchemas,
  closeOrganizationSchemas,
  closeUserSchemas,
  invitationSchemas,
  organizationSchemas,
  organizationSignupSchemas,
  waitlistSchemas,
} from "./auth.dto";
import type {
  AuthAccountClaimRepository,
  AuthInvitationRepository,
  AuthOrganizationRepository,
  AuthUserRepository,
  AuthWaitlistRepository,
} from "./auth.repository";
import { resolveOrganizationCurrency } from "./auth.utils";

const schema = { ...auth };
type Schema = typeof schema;
type Orm = NodePgDatabase<Schema>;

export type User = InferSelectModel<typeof auth.users>;
export type Organization = InferSelectModel<typeof auth.organizations>;
export type Member = InferSelectModel<typeof auth.members>;

interface AuthServerEventFields {
  readonly resource: string;
  readonly id: string;
  readonly change: ServerEventChange;
  readonly snapshot?: unknown;
}

export interface AuthUserServerEventInput extends AuthServerEventFields {
  readonly userId: string;
  readonly organizationId: string | null;
}

export interface AuthBatchUserServerEventInput extends AuthServerEventFields {
  readonly userIds: readonly string[];
  readonly organizationId: string | null;
}

export interface AuthOrganizationServerEventInput extends AuthServerEventFields {
  readonly organizationId: string;
}

export interface AuthEmitServerEventInput extends AuthServerEventFields {
  readonly userId: string;
  readonly organizationId: string | null;
}

const ACCOUNT_CLAIM_MAGIC_LINK_FETCH_MS = 10_000;

type AuthServiceDependencies =
  | { email: EmailService }
  | { email: EmailService; billing: BillingService };

export type AuthServiceHooks = {
  afterCreateOrganization?: (props: {
    orm: Orm;
    organization: Organization;
    member?: Member;
    user?: User;
    i18n?: AppI18n;
    locale?: string;
    t?: TFunction;
  }) => Promise<void>;
  afterPurgeUser?: (props: { user: User }) => Promise<void>;
  afterPurgeOrganization?: (props: {
    organization: Pick<Organization, "id"> & Partial<Organization>;
  }) => Promise<void>;
};

export interface AuthUserLifecycleParticipant {
  beforeClose?: (userId: string) => ServerResultAsync<void>;
  beforeRestore?: (userId: string) => ServerResultAsync<void>;
  beforePurge?: (userId: string) => ServerResultAsync<void>;
}
export class AuthService extends BasePermissionService<
  {
    accountClaim: AuthAccountClaimRepository;
    user: AuthUserRepository;
    invitation: AuthInvitationRepository;
    waitlist: AuthWaitlistRepository;
    organization: AuthOrganizationRepository;
  },
  AuthServiceDependencies,
  RequestContext
> {
  private readonly userLifecycleParticipants = new Map<string, AuthUserLifecycleParticipant>();
  /** Explicit module composition; no import-time registration. */
  registerUserLifecycleParticipant(id: string, participant: AuthUserLifecycleParticipant): void {
    if (this.userLifecycleParticipants.has(id))
      throw new Error(`Duplicate User lifecycle participant: ${id}`);
    this.userLifecycleParticipants.set(id, participant);
  }
  private async prepareUserLifecycle(
    action: keyof AuthUserLifecycleParticipant,
    userId: string
  ): ServerResultAsync<void> {
    for (const participant of this.userLifecycleParticipants.values()) {
      const hook = participant[action];
      if (hook) {
        const result = await hook(userId);
        if (result.isErr()) return err(result.error);
      }
    }
    return ok(undefined);
  }
  private readonly appUrls?: BackendAppMetadata["urls"];
  private readonly hooks?: AuthServiceHooks;
  private readonly localeConfig?: AuthLocaleConfig;
  private readonly i18n?: AppI18n;
  private readonly rolesConfig: NormalizedAuthRolesConfig;

  constructor(
    repository: {
      accountClaim: AuthAccountClaimRepository;
      user: AuthUserRepository;
      invitation: AuthInvitationRepository;
      waitlist: AuthWaitlistRepository;
      organization: AuthOrganizationRepository;
    },
    service: AuthServiceDependencies,
    grants: ResourceGrant[],
    private readonly serverEvents: ServerEventBus,
    appUrls?: BackendAppMetadata["urls"],
    hooks?: AuthServiceHooks,
    locales?: AuthLocaleConfig,
    i18n?: AppI18n,
    rolesConfig: NormalizedAuthRolesConfig = DEFAULT_AUTH_ROLES,
    private readonly closeAfterDays = 30,
    private readonly presentation: AuthPresentation = {}
  ) {
    super(repository, service, grants);
    this.appUrls = appUrls;
    this.hooks = hooks;
    this.localeConfig = locales;
    this.i18n = i18n;
    this.rolesConfig = rolesConfig;
  }

  private presentationResult<T>(action: () => T): ServerResult<T> {
    try {
      return ok(action());
    } catch (error) {
      if (!(error instanceof ExperienceContextError)) throw error;
      return this.error(
        "BAD_REQUEST",
        "This link is invalid or has expired. Request a new link from the same website.",
        { cause: error }
      );
    }
  }

  private selectExperience(ctx: Pick<RequestContext, "experience" | "req">) {
    return this.presentationResult(() => {
      if (this.presentation.registry?.strict && !this.presentation.flows)
        throw new ExperienceContextError("Experience flow signing is not configured");
      const experience = this.presentation.registry?.require(ctx.experience);
      if (experience && ctx.req)
        this.presentation.registry?.validateBoundRequest(experience, { headers: ctx.req.headers });
      return experience;
    });
  }

  private validateOrganizationRole(role: string): ServerResult<true> {
    if (!isAllowedRole(this.rolesConfig, "organization", role)) {
      return this.error("BAD_REQUEST", "Invalid organization role");
    }
    return ok(true);
  }

  private resolveDefaultLocale(): string {
    if (!this.localeConfig) return "en";
    return resolveAppLocale(null, this.localeConfig);
  }

  private getBillingService(): BillingService | null {
    if (!("billing" in this.service)) return null;
    return this.service.billing;
  }

  private async billingAdjustSeat({
    organizationId,
    role,
    delta,
  }: {
    organizationId: string;
    role: string;
    delta: 1 | -1;
  }): ServerResultAsync<void> {
    const billing = this.getBillingService();
    if (!billing) return ok();
    const result = await billing.adjustBillableSeats({ organizationId, role, delta });
    if (result.isErr()) return err(result.error);
    return ok();
  }

  private async cancelInvitationSeat(invitation: {
    id: string;
    organizationId: string;
    memberId: string | null;
    role?: string | null;
  }): ServerResultAsync<{ invitationId: string; memberId: string | null }> {
    if (invitation.memberId) {
      const billing = this.getBillingService();
      if (billing) {
        const live = await this.repository.organization.findLiveOrganizationMember({
          organizationId: invitation.organizationId,
          memberId: invitation.memberId,
        });
        if (live.isErr() && live.error.code !== "NOT_FOUND") return err(live.error);
        if (live.isOk()) {
          const billed = await this.billingAdjustSeat({
            organizationId: invitation.organizationId,
            role: live.value.role,
            delta: -1,
          });
          if (billed.isErr()) return err(billed.error);
        }
      }
      const removed = await this.repository.organization.removeOrganizationMember({
        organizationId: invitation.organizationId,
        memberId: invitation.memberId,
      });
      if (removed.isErr() && removed.error.code !== "NOT_FOUND") {
        return err(removed.error);
      }
    }
    const canceled = await this.repository.invitation.update({
      id: invitation.id,
      status: "canceled",
    });
    if (canceled.isErr()) return err(canceled.error);
    return ok({ invitationId: invitation.id, memberId: invitation.memberId });
  }

  private async closeLiveOrganization(
    organizationId: string
  ): ServerResultAsync<{ id: string; closedAt: Date }> {
    const children = await this.repository.organization.listLiveChildOrganizations(organizationId);
    if (children.isErr()) return err(children.error);
    if (children.value.length > 0) {
      return this.error("BAD_REQUEST", "Close child Organizations first");
    }
    const pending = await this.repository.invitation.listPendingByOrganization(organizationId);
    if (pending.isErr()) return err(pending.error);
    for (const invitation of pending.value) {
      const canceled = await this.cancelInvitationSeat(invitation);
      if (canceled.isErr()) return err(canceled.error);
    }
    const memberships = await this.repository.organization.listLiveNonOwnerMembers(organizationId);
    if (memberships.isErr()) return err(memberships.error);
    for (const member of memberships.value) {
      const billed = await this.billingAdjustSeat({
        organizationId: member.organizationId,
        role: member.role,
        delta: -1,
      });
      if (billed.isErr()) return err(billed.error);
      const removed = await this.repository.organization.removeOrganizationMember({
        organizationId: member.organizationId,
        memberId: member.id,
      });
      if (removed.isErr()) return err(removed.error);
    }
    const billing = this.getBillingService();
    if (billing) {
      const canceled = await billing.cancelOrganizationSubscription({ organizationId });
      if (canceled.isErr()) return err(canceled.error);
    }
    const closedAt = new Date();
    const updated = await this.repository.organization.update({
      id: organizationId,
      closedAt,
    });
    if (updated.isErr()) return err(updated.error);
    const cleared =
      await this.repository.organization.clearActiveOrganizationSessions(organizationId);
    if (cleared.isErr()) return err(cleared.error);
    return ok({ id: organizationId, closedAt: updated.value.closedAt ?? closedAt });
  }

  private async closeOwnedOrganizations(owned: readonly { id: string }[]): ServerResultAsync<void> {
    const remaining = new Map(owned.map((organization) => [organization.id, organization]));
    while (remaining.size > 0) {
      let progressed = false;
      for (const organization of [...remaining.values()]) {
        const children = await this.repository.organization.listLiveChildOrganizations(
          organization.id
        );
        if (children.isErr()) return err(children.error);
        if (children.value.some((child) => !remaining.has(child.id))) {
          return this.error("BAD_REQUEST", "Close child Organizations first");
        }
        if (children.value.length > 0) continue;
        const closed = await this.closeLiveOrganization(organization.id);
        if (closed.isErr()) return err(closed.error);
        remaining.delete(organization.id);
        progressed = true;
      }
      if (!progressed) {
        return this.error("BAD_REQUEST", "Close child Organizations first");
      }
    }
    return ok();
  }

  private async closeLiveUser(user: {
    id: string;
    role: string | null;
    closedAt: Date | null;
  }): ServerResultAsync<{ id: string; closedAt: Date }> {
    if (user.closedAt) {
      return this.error("BAD_REQUEST", "This User is already Closed");
    }
    if (user.role === "admin") {
      const admins = await this.repository.user.countLiveUserAdmins();
      if (admins.isErr()) return err(admins.error);
      if (admins.value <= 1) {
        return this.error("BAD_REQUEST", "Cannot Close the last User-role admin");
      }
    }
    const owned = await this.repository.organization.listLiveOwnedOrganizations(user.id);
    if (owned.isErr()) return err(owned.error);
    for (const organization of owned.value) {
      const members = await this.repository.organization.countLiveMembers(organization.id);
      if (members.isErr()) return err(members.error);
      if (members.value > 1) {
        return this.error("BAD_REQUEST", "Close or transfer Organizations you Own first");
      }
    }
    const closedOwned = await this.closeOwnedOrganizations(owned.value);
    if (closedOwned.isErr()) return err(closedOwned.error);
    const memberships = await this.repository.organization.listLiveNonOwnerMemberships(user.id);
    if (memberships.isErr()) return err(memberships.error);
    for (const member of memberships.value) {
      const billed = await this.billingAdjustSeat({
        organizationId: member.organizationId,
        role: member.role,
        delta: -1,
      });
      if (billed.isErr()) return err(billed.error);
      const removed = await this.repository.organization.removeOrganizationMember({
        organizationId: member.organizationId,
        memberId: member.id,
      });
      if (removed.isErr()) return err(removed.error);
    }
    const prepared = await this.prepareUserLifecycle("beforeClose", user.id);
    if (prepared.isErr()) return err(prepared.error);
    const closedAt = new Date();
    const updated = await this.repository.user.update({
      id: user.id,
      closedAt,
    });
    if (updated.isErr()) return err(updated.error);
    const revoked = await this.repository.user.revokeUserCredentials(user.id);
    if (revoked.isErr()) return err(revoked.error);
    return ok({ id: user.id, closedAt: updated.value.closedAt ?? closedAt });
  }

  private async performPurgeOrganization(
    organization: Pick<Organization, "id"> & Partial<Organization>
  ): ServerResultAsync<{ id: string }> {
    if (!organization.closedAt) {
      return this.error("BAD_REQUEST", "This Organization is not Closed");
    }
    const children = await this.repository.organization.listChildOrganizations(organization.id);
    if (children.isErr()) return err(children.error);
    if (children.value.length > 0) {
      return this.error("BAD_REQUEST", "Purge child Organizations first");
    }
    if (this.hooks?.afterPurgeOrganization) {
      try {
        await this.hooks.afterPurgeOrganization({ organization });
      } catch (error) {
        return this.error("INTERNAL_SERVER_ERROR", "Failed to call afterPurgeOrganization hook", {
          cause: error,
        });
      }
    }
    await this.organizationEmit({
      organizationId: organization.id,
      resource: "organization",
      id: organization.id,
      change: "deleted",
    });
    const purged = await this.repository.organization.purgeOrganization(organization.id);
    if (purged.isErr()) return err(purged.error);
    return ok({ id: organization.id });
  }

  private async performPurgeUser(user: User): ServerResultAsync<{ id: string }> {
    if (!user.closedAt) {
      return this.error("BAD_REQUEST", "This User is not Closed");
    }
    const owned = await this.repository.organization.listOwnedOrganizations(user.id);
    if (owned.isErr()) return err(owned.error);
    if (owned.value.length > 0) {
      return this.error("BAD_REQUEST", "Cannot Purge a User who still Owns an Organization");
    }
    const prepared = await this.prepareUserLifecycle("beforePurge", user.id);
    if (prepared.isErr()) return err(prepared.error);
    if (this.hooks?.afterPurgeUser) {
      try {
        await this.hooks.afterPurgeUser({ user });
      } catch (error) {
        return this.error("INTERNAL_SERVER_ERROR", "Failed to call afterPurgeUser hook", {
          cause: error,
        });
      }
    }
    this.userEmit({
      userId: user.id,
      resource: "user",
      id: user.id,
      change: "deleted",
      organizationId: null,
    });
    const purged = await this.repository.user.purgeUser(user.id);
    if (purged.isErr()) return err(purged.error);
    return ok({ id: user.id });
  }

  private async sendOrganizationInviteResult({
    email,
    role,
    webUrl,
    experience,
    organizationName,
    organizationLocale,
    inviterUserId,
    member,
    invitation,
  }: {
    email: string;
    role: string;
    webUrl: string;
    experience?: PublicExperience;
    organizationName: string;
    organizationLocale: string | null | undefined;
    inviterUserId: string;
    member: {
      id: string;
      organizationId: string;
      userId: string | null;
      email: string | null;
      name: string;
      role: string;
    };
    invitation: {
      id: string;
      memberId: string | null;
      email: string;
      role: string | null;
      status: string;
      expiresAt: Date;
    };
  }): ServerResultAsync<{
    member: {
      id: string;
      organizationId: string;
      userId: string | null;
      email: string;
      name: string;
      role: string;
    };
    invitation: {
      id: string;
      memberId: string | null;
      email: string;
      role: string | null;
      status: string;
      expiresAt: Date;
    };
  }> {
    const inviter = await this.repository.user.findById(inviterUserId);
    if (inviter.isErr()) return err(inviter.error);
    const inviterName = inviter.value?.name || inviter.value?.email || "";
    const link = this.presentationResult(() =>
      issueAuthFlow({
        ...this.presentation,
        experience,
        webOrigin: webUrl,
        purpose: "organization-invitation",
        token: invitation.id,
        path: `/organization/accept-invitation?${new URLSearchParams({ id: invitation.id })}`,
        expiresAt: invitation.expiresAt,
      })
    );
    if (link.isErr()) return err(link.error);
    const emailResult = await this.service.email.sendOrganizationInvite(
      email,
      organizationName,
      inviterName,
      role,
      link.value.url,
      {
        experience: link.value.experience,
        ...(organizationLocale ? { locale: organizationLocale } : {}),
      }
    );
    if (emailResult.isErr()) return err(emailResult.error);
    return ok({
      member: {
        id: member.id,
        organizationId: member.organizationId,
        userId: member.userId,
        email: member.email ?? email,
        name: member.name,
        role: member.role,
      },
      invitation: {
        id: invitation.id,
        memberId: invitation.memberId,
        email: invitation.email,
        role: invitation.role,
        status: invitation.status,
        expiresAt: invitation.expiresAt,
      },
    });
  }

  private async assertCanCreateChildOrganizations(
    ctx: OrganizationContext
  ): ServerResultAsync<{ parentId: string; organizationType: string }> {
    const parentId = ctx.actor.organizationId;
    const role = ctx.actor.organizationRole;
    if (!parentId || !["admin", "owner"].includes(role))
      return this.error("FORBIDDEN", "You are not allowed to create an organization");
    const parent = await this.repository.organization.findById(parentId, undefined, ["type"]);
    if (parent.isErr()) return err(parent.error);
    const organizationType = parent.value?.type ?? "organization";
    if (!["enterprise", "agency"].includes(organizationType))
      return this.error("FORBIDDEN", "You are not allowed to create an organization");
    return ok({ parentId, organizationType });
  }

  private async assertCanManageChildOrganizations(
    ctx: OrganizationContext
  ): ServerResultAsync<{ parentId: string; organizationType: string }> {
    const parentId = ctx.actor.organizationId;
    const role = ctx.actor.organizationRole;

    if (!parentId)
      return this.error(
        "FORBIDDEN",
        "You are not allowed to manage child organizations without a parent organization"
      );

    const parent = await this.repository.organization.findById(parentId, undefined, ["type"]);
    if (parent.isErr()) return err(parent.error);
    const organizationType = parent.value?.type ?? "organization";

    this.logger.info({ parentId, organizationType, role, ctx });
    if (!["enterprise", "agency"].includes(organizationType))
      return this.error(
        "FORBIDDEN",
        "You are not allowed to manage child organizations in this organization type"
      );

    if (!["admin", "owner"].includes(role))
      return this.error(
        "FORBIDDEN",
        "You are not allowed to manage child organizations in this role"
      );

    return ok({ parentId, organizationType });
  }

  // #region Users
  // * =============================================================================
  // * SECTION: Users
  // * =============================================================================

  getOnboarding = this.procedure("getOnboarding")
    .requireAuth()
    .loadResource("user", ({ ctx }) => this.repository.user.findById(ctx.actor.userId))
    .access({
      action: "read",
      entities: ({ state }) => ({
        userId: state.user.id,
      }),
    })
    .handle(({ state }): ServerResult<number> => {
      return ok(state.user.onboarding ?? 0);
    });

  setOnboarding = this.procedure<number>("setOnboarding")
    .requireAuth()
    .loadResource("user", ({ ctx }) => this.repository.user.findById(ctx.actor.userId))
    .access({
      action: "write",
      entities: ({ state }) => ({
        userId: state.user.id,
      }),
    })
    .handle(async ({ ctx, input: onboarding }): ServerResultAsync<number> => {
      posthogCapture({
        distinctId: ctx.actor.userId,
        event: "onboarding_set",
        properties: {
          onboarding,
        },
      });
      const result = await this.repository.user.update({ id: ctx.actor.userId, onboarding });
      if (result.isErr()) return err(result.error);
      return ok(result.value.onboarding as number);
    });

  getPreferences = this.procedure("getPreferences")
    .requireAuth()
    .loadResource("user", ({ ctx }) => this.repository.user.findById(ctx.actor.userId))
    .access({
      action: "read",
      entities: ({ state }) => ({
        userId: state.user.id,
      }),
    })
    .handle(({ state }): ServerResult<Record<string, unknown>> => {
      return ok(state.user.preferences ?? {});
    });

  setPreferences = this.procedure<Record<string, unknown>>("setPreferences")
    .requireAuth()
    .loadResource("user", ({ ctx }) => this.repository.user.findById(ctx.actor.userId))
    .access({
      action: "write",
      entities: ({ state }) => ({
        userId: state.user.id,
      }),
    })
    .handle(async ({ ctx, input, state }): ServerResultAsync<Record<string, unknown>> => {
      const preferences = { ...(state.user.preferences ?? {}), ...input };
      const result = await this.repository.user.update({ id: ctx.actor.userId, preferences });
      if (result.isErr()) return err(result.error);
      return ok(preferences);
    });

  getLocale = this.procedure("getLocale")
    .requireAuth()
    .loadResource("user", ({ ctx }) => this.repository.user.findById(ctx.actor.userId))
    .access({
      action: "read",
      entities: ({ state }) => ({
        userId: state.user.id,
      }),
    })
    .handle(({ state }): ServerResult<string> => {
      return ok(state.user.locale ?? this.resolveDefaultLocale());
    });

  setLocale = this.procedure<{ locale: string }>("setLocale")
    .requireAuth()
    .loadResource("user", ({ ctx }) => this.repository.user.findById(ctx.actor.userId))
    .access({
      action: "write",
      entities: ({ state }) => ({
        userId: state.user.id,
      }),
    })
    .handle(async ({ ctx, input }): ServerResultAsync<string> => {
      if (!this.localeConfig) {
        return this.error("INTERNAL_SERVER_ERROR", "Locale configuration is not available");
      }
      const canonical = toCanonicalLocale(input.locale, getAllowedLocaleCodes(this.localeConfig));
      if (!canonical) {
        return this.error("BAD_REQUEST", "Invalid locale");
      }
      const result = await this.repository.user.update({
        id: ctx.actor.userId,
        locale: canonical,
      });
      if (result.isErr()) return err(result.error);
      return ok(canonical);
    });

  getMetadata = this.procedure("getMetadata")
    .requireAuth()
    .loadResource("user", ({ ctx }) => this.repository.user.findById(ctx.actor.userId))
    .access({
      action: "read",
      entities: ({ state }) => ({
        userId: state.user.id,
      }),
    })
    .handle(({ state }): ServerResult<Record<string, unknown>> => {
      return ok(state.user.metadata ?? {});
    });

  setMetadata = this.procedure<Record<string, unknown>>("setMetadata")
    .requireAuth()
    .loadResource("user", ({ ctx }) => this.repository.user.findById(ctx.actor.userId))
    .access({
      action: "write",
      entities: ({ state }) => ({
        userId: state.user.id,
      }),
    })
    .handle(async ({ ctx, input, state }): ServerResultAsync<Record<string, unknown>> => {
      const metadata = { ...(state.user.metadata ?? {}), ...input };
      const result = await this.repository.user.update({ id: ctx.actor.userId, metadata });
      if (result.isErr()) return err(result.error);
      return ok(metadata);
    });

  getFlags = this.procedure("getFlags")
    .requireAuth()
    .loadResource("user", ({ ctx }) => this.repository.user.findById(ctx.actor.userId))
    .access({
      action: "read",
      entities: ({ state }) => ({
        userId: state.user.id,
      }),
    })
    .handle(({ state }): ServerResult<string[]> => {
      return ok(state.user.flags ?? []);
    });

  setFlags = this.procedure<string[]>("setFlags")
    .requireAuth()
    .loadResource("user", ({ ctx }) => this.repository.user.findById(ctx.actor.userId))
    .access({
      action: "write",
      entities: ({ state }) => ({
        userId: state.user.id,
      }),
    })
    .handle(async ({ ctx, input, state }): ServerResultAsync<string[]> => {
      const flags = Array.from(new Set([...(state.user.flags ?? []), ...input]));
      const result = await this.repository.user.update({ id: ctx.actor.userId, flags });
      if (result.isErr()) return err(result.error);
      return ok(flags);
    });

  // #endregion Users

  // #region Organizations
  // * =============================================================================
  // * SECTION: Organizations
  // * =============================================================================

  async onCreateOrganization({
    organization,
    member,
    user,
    locale,
    orm,
  }: {
    organization: Organization;
    member?: Member;
    user?: User;
    locale?: string;
    orm?: Orm;
  }): ServerResultAsync<void> {
    if (this.hooks?.afterCreateOrganization) {
      try {
        const hookProps = {
          orm: orm ?? this.repository.organization.getOrm(),
          organization,
          member,
          user,
          ...(this.i18n
            ? {
                i18n: this.i18n,
                locale,
                t: this.i18n.getFixedT(locale),
              }
            : {}),
        };
        await this.hooks.afterCreateOrganization(hookProps);
      } catch (error) {
        return this.error("INTERNAL_SERVER_ERROR", "Failed to call afterCreateOrganization hook", {
          cause: error,
        });
      }
    }
    return ok();
  }

  getOrganizationSignupOptions = this.procedure("getOrganizationSignupOptions")
    .output(organizationSignupSchemas.options)
    .requireAuth("user")
    .handle(async ({ ctx }) => {
      const user = await this.verifiedOrganizationSignupUser(ctx.actor.userId);
      if (user.isErr()) return err(user.error);
      const experience = this.selectExperience(ctx);
      if (experience.isErr()) return err(experience.error);
      const organizations = await this.repository.organization.listUserOrganizations(user.value.id);
      if (organizations.isErr()) return err(organizations.error);
      const invitations = await this.repository.invitation.listPendingForEmail(user.value.email);
      if (invitations.isErr()) return err(invitations.error);
      const rows = invitations.value.map((invitation) => ({
        id: invitation.id,
        organizationId: invitation.organizationId,
        name: invitation.name,
        role: invitation.role,
        url: issueAuthFlow({
          ...this.presentation,
          experience: experience.value,
          purpose: "organization-invitation",
          token: invitation.id,
          path: `/organization/accept-invitation?id=${encodeURIComponent(invitation.id)}`,
          expiresAt: invitation.expiresAt,
          webOrigin: this.appUrls?.web,
        }).url,
      }));
      return ok({
        organizations: organizations.value,
        invitations: rows,
        billingRequired: (this.getBillingService()?.catalogCurrencies().currencies.length ?? 0) > 0,
      });
    });

  private async verifiedOrganizationSignupUser(userId: string): ServerResultAsync<User> {
    const user = await this.repository.user.findById(userId);
    if (user.isErr()) return err(user.error);
    if (!user.value || user.value.closedAt) return this.error("NOT_FOUND", "User not found");
    if (!user.value.emailVerified)
      return this.error("FORBIDDEN", "Verify your email before choosing an Organization");
    return ok(user.value);
  }

  createSignupOrganization = this.procedure("createSignupOrganization")
    .input(organizationSignupSchemas.input)
    .output(organizationSchemas.output.single)
    .requireAuth("user")
    .handle(async ({ input, ctx }) => {
      const user = await this.verifiedOrganizationSignupUser(ctx.actor.userId);
      if (user.isErr()) return err(user.error);
      const billing = this.getBillingService();
      const intent = organizationSignupSchemas.intent.safeParse(
        user.value.metadata?.organizationSignup
      );
      const signup = intent.success ? intent.data : {};
      const catalog = billing?.catalogCurrencies();
      const currency = catalog?.currencies.length
        ? resolveOrganizationCurrency({
            requested: signup.currency,
            ownedCurrencies: [],
            defaultCurrency: catalog.defaultCurrency,
            allowedCurrencies: catalog.currencies,
          })
        : undefined;
      if (currency && !currency.ok)
        return this.error("BAD_REQUEST", "Unknown organization currency");
      const locale = user.value.locale ?? this.resolveDefaultLocale();
      const created = await this.throwablePromise(() =>
        this.repository.organization.getOrm().transaction(async (tx) => {
          const result = await this.repository.organization.createSignupOrganization(
            {
              userId: user.value.id,
              name: input.name,
              locale,
              ...(currency?.ok ? { currency: currency.currency } : {}),
            },
            tx
          );
          if (result.isErr()) throw result.error;
          if (result.value.created) {
            const initialized = await this.onCreateOrganization({
              organization: result.value.organization,
              member: result.value.member,
              user: user.value,
              locale,
              orm: tx,
            });
            if (initialized.isErr()) throw initialized.error;
          }
          return result.value;
        })
      );
      if (created.isErr()) return err(created.error);
      const { organization, member } = created.value;
      if (created.value.created) {
        if (catalog?.currencies.length)
          await billing?.createOrganizationHook({
            organizationId: organization.id,
            memberId: member.id,
            email: user.value.email,
            name: user.value.name,
            trialPriceId: signup.trialPriceId,
          });
      }
      const activated = await this.repository.organization.activateOrganizationSession({
        sessionId: ctx.session?.id,
        userId: user.value.id,
        organizationId: organization.id,
        memberId: member.id,
        role: member.role,
        organizationType: organization.type,
      });
      if (activated.isErr()) return err(activated.error);
      return ok(organization);
    });

  createOrganization = this.procedure("createOrganization")
    .input(organizationSchemas.input.create)
    .output(organizationSchemas.output.single)
    .requireAuth("organization")
    .handle(async ({ ctx, input }) => {
      const access = await this.assertCanCreateChildOrganizations(ctx);
      if (access.isErr()) return err(access.error);
      const userResult = await this.repository.user.findById(ctx.actor.userId);
      if (userResult.isErr()) return err(userResult.error);
      const locale = userResult.value?.locale ?? this.resolveDefaultLocale();
      const billing = this.getBillingService();
      const catalog = billing?.catalogCurrencies();
      let organizationCurrency: string | undefined;
      if (catalog) {
        const owned = await this.repository.organization.listOwnedOwnerCurrencies(ctx.actor.userId);
        if (owned.isErr()) return err(owned.error);
        const resolved = resolveOrganizationCurrency({
          requested: input.currency,
          ownedCurrencies: owned.value,
          defaultCurrency: catalog.defaultCurrency,
          allowedCurrencies: catalog.currencies,
        });
        if (!resolved.ok) {
          return this.error(
            "BAD_REQUEST",
            resolved.reason === "mismatch"
              ? "Organization currency does not match owned Organizations"
              : "Unknown organization currency"
          );
        }
        organizationCurrency = resolved.currency;
      }
      const result = await this.repository.organization.createOrganization({
        name: input.name,
        parentId: access.value.parentId,
        userId: ctx.actor.userId,
        role: access.value.organizationType === "agency" ? "admin" : "owner",
        locale,
        currency: organizationCurrency,
      });
      if (result.isErr()) return err(result.error);
      const onCreateOrganizationResult = await this.onCreateOrganization({
        organization: result.value.organization,
        member: result.value.member,
        user: userResult.value,
        locale,
      });
      if (onCreateOrganizationResult.isErr()) return err(onCreateOrganizationResult.error);
      if (billing && userResult.value && result.value.member) {
        await billing.createOrganizationHook({
          organizationId: result.value.organization.id,
          memberId: result.value.member.id,
          email: userResult.value.email,
          name: userResult.value.name,
        });
      }
      return ok(result.value.organization);
    });

  listChildOrganizations = this.procedure("listChildOrganizations")
    .output(organizationSchemas.output.child.array())
    .requireAuth("organization")
    .handle(async ({ ctx }) => {
      const access = await this.assertCanManageChildOrganizations(ctx);
      if (access.isErr()) return err(access.error);
      const result = await this.repository.organization.queryList(
        {
          filters: [
            {
              columnId: "parentId",
              type: "string",
              method: "equals",
              value: access.value.parentId,
            },
          ],
        },
        {
          columns: [
            "id",
            "name",
            "slug",
            "logo",
            "type",
            "parentId",
            "createdAt",
            "metadata",
            "onboarding",
            "locale",
            "currency",
            // Deprecated output until #167: docs/agents/test-plan-migration.md.
            "billingExempt",
            "closedAt",
          ],
        }
      );
      if (result.isErr()) return err(result.error);
      return ok(result.value.rows.filter((row) => row.closedAt == null));
    });

  listUserOrganizations = this.procedure("listUserOrganizations")
    .output(organizationSchemas.output.simple.array())
    .requireAuth()
    .handle(async ({ ctx }) => {
      return this.repository.organization.listUserOrganizations(ctx.actor.userId);
    });

  closeOrganization = this.procedure("closeOrganization")
    .input(closeOrganizationSchemas.input.close)
    .output(closeOrganizationSchemas.output.closed)
    .requireAuth("organization")
    .loadResource("organization", ({ ctx }) =>
      this.repository.organization.findById(ctx.actor.organizationId)
    )
    .access({
      action: "delete",
      entities: ({ ctx }) => ({
        organizationId: ctx.actor.organizationId,
      }),
    })
    .handle(async ({ input, ctx, state }) => {
      if (state.organization.closedAt) {
        return this.error("BAD_REQUEST", "This Organization is already Closed");
      }
      if (input.name !== state.organization.name) {
        return this.error("BAD_REQUEST", "Type the Organization name to confirm");
      }
      return this.closeLiveOrganization(ctx.actor.organizationId);
    });

  adminCloseOrganization = this.procedure("adminCloseOrganization")
    .input(closeOrganizationSchemas.input.id)
    .output(closeOrganizationSchemas.output.closed)
    .requireAuth("admin")
    .handle(async ({ input }) => {
      const organization = await this.repository.organization.findById(input.id);
      if (organization.isErr()) return err(organization.error);
      if (!organization.value) return this.error("NOT_FOUND", "Organization not found");
      if (organization.value.closedAt) {
        return this.error("BAD_REQUEST", "This Organization is already Closed");
      }
      const closed = await this.closeLiveOrganization(input.id);
      if (closed.isErr()) return err(closed.error);
      await this.organizationEmit({
        organizationId: input.id,
        resource: "organization",
        id: input.id,
        change: "updated",
      });
      return closed;
    });

  purgeOrganization = this.procedure("purgeOrganization")
    .input(closeOrganizationSchemas.input.id)
    .output(z.object({ id: z.string() }))
    .requireAuth("admin")
    .handle(async ({ input }) => {
      const organization = await this.repository.organization.findById(input.id);
      if (organization.isErr()) return err(organization.error);
      if (!organization.value) return this.error("NOT_FOUND", "Organization not found");
      return this.performPurgeOrganization(organization.value);
    });

  restoreOrganization = this.procedure("restoreOrganization")
    .input(closeOrganizationSchemas.input.id)
    .output(z.object({ id: z.string(), closedAt: z.date().nullable() }))
    .requireAuth("admin")
    .handle(async ({ input }) => {
      const organization = await this.repository.organization.findById(input.id);
      if (organization.isErr()) return err(organization.error);
      if (!organization.value) return this.error("NOT_FOUND", "Organization not found");
      if (!organization.value.closedAt) {
        return this.error("BAD_REQUEST", "This Organization is not Closed");
      }
      const updated = await this.repository.organization.update({
        id: input.id,
        closedAt: null,
      });
      if (updated.isErr()) return err(updated.error);
      await this.organizationEmit({
        organizationId: input.id,
        resource: "organization",
        id: input.id,
        change: "updated",
      });
      return ok({ id: input.id, closedAt: null });
    });

  updateChildOrganization = this.procedure("updateChildOrganization")
    .input(organizationSchemas.input.updateChild)
    .output(organizationSchemas.output.child)
    .requireAuth("organization")
    .handle(async ({ input, ctx }) => {
      const access = await this.assertCanManageChildOrganizations(ctx);
      if (access.isErr()) return err(access.error);

      const target = await this.repository.organization.findById(input.id, undefined, ["parentId"]);
      if (target.isErr()) return err(target.error);
      if (!target.value) return this.error("NOT_FOUND", "Organization not found");
      if (target.value.parentId !== access.value.parentId) {
        return this.error("FORBIDDEN", "You are not allowed to update this organization");
      }

      const { id, name, metadata } = input;
      if (metadata !== undefined) {
        const current = await this.repository.organization.findById(id, undefined, ["metadata"]);
        if (current.isErr()) return err(current.error);
        return this.repository.organization.update({
          id,
          name,
          metadata: { ...(current.value?.metadata ?? {}), ...metadata },
        });
      }
      return this.repository.organization.update({ id, name });
    });

  createAdminOrganization = this.procedure("createAdminOrganization")
    .input(organizationSchemas.input.createAdmin)
    .output(organizationSchemas.output.admin)
    .requireAuth("admin")
    .handle(async ({ input, ctx }) => {
      if (!this.localeConfig) {
        return this.error("INTERNAL_SERVER_ERROR", "Locale configuration is not available");
      }
      const locale = toCanonicalLocale(input.locale, getAllowedLocaleCodes(this.localeConfig));
      if (!locale) {
        return this.error("BAD_REQUEST", "Invalid locale");
      }

      const organizationResult = await this.repository.organization.create({
        ...input,
        parentId: null,
        locale,
      });
      if (organizationResult.isErr()) return err(organizationResult.error);

      const onCreateOrganizationResult = await this.onCreateOrganization({
        organization: organizationResult.value,
        // FIXME: passing admin user just to fit userId constraints
        user: ctx.user,
        locale,
      });
      if (onCreateOrganizationResult.isErr()) return err(onCreateOrganizationResult.error);
      return ok(organizationResult.value);
    });

  updateAdminOrganization = this.procedure("updateAdminOrganization")
    .input(organizationSchemas.input.updateAdmin)
    .output(organizationSchemas.output.admin)
    .requireAuth("admin")
    .handle(async ({ input }) => {
      return this.repository.organization.update(input);
    });

  listAdminOrganizations = this.procedure("listAdminOrganizations")
    .input(organizationSchemas.input.list)
    .output(organizationSchemas.output.list)
    .requireAuth("admin")
    .handle(async ({ input }) => {
      return this.repository.organization.queryList(input, {
        globalSearchColumns: ["name", "slug"],
      });
    });

  searchAdminUsers = this.procedure("searchAdminUsers")
    .input(organizationSchemas.input.list)
    .output(organizationSchemas.output.adminUsers)
    .requireAuth("admin")
    .handle(async ({ input }) => {
      return this.repository.user.queryList(input, {
        columns: ["id", "name", "email", "role", "banned", "emailVerified", "closedAt"],
        globalSearchColumns: ["name", "email"],
      });
    });

  listAdminOrganizationMembers = this.procedure("listAdminOrganizationMembers")
    .input(organizationSchemas.input.adminMembers)
    .output(organizationSchemas.output.members)
    .requireAuth("admin")
    .handle(async ({ input }) => {
      const organization = await this.repository.organization.findById(
        input.organizationId,
        undefined,
        [
          "id",
          "name",
          "slug",
          "logo",
          "type",
          "parentId",
          "createdAt",
          "onboarding",
          "locale",
          "currency",
          // Deprecated output until #167: docs/agents/test-plan-migration.md.
          "billingExempt",
          "closedAt",
        ]
      );
      if (organization.isErr()) return err(organization.error);
      if (!organization.value) return this.error("NOT_FOUND", "Organization not found");

      const members = await this.repository.organization.listOrganizationMembers(
        input.organizationId
      );
      if (members.isErr()) return err(members.error);

      return ok({ organization: organization.value, members: members.value });
    });

  addAdminOrganizationMember = this.procedure("addAdminOrganizationMember")
    .input(
      z.object({
        organizationId: z.string(),
        userId: z.string(),
        role: z.string(),
      })
    )
    .output(organizationSchemas.output.member)
    .requireAuth("admin")
    .handle(async ({ input }) => {
      const roleCheck = this.validateOrganizationRole(input.role);
      if (roleCheck.isErr()) return err(roleCheck.error);
      if (input.role === "owner") {
        const owners = await this.repository.organization.listLiveOwners(input.organizationId);
        if (owners.isErr()) return err(owners.error);
        if (owners.value.length !== 0) {
          return this.error(
            "BAD_REQUEST",
            "Owner can only be assigned when there is no live Owner"
          );
        }
      }
      return this.repository.organization.addOrganizationMember(input);
    });

  updateAdminOrganizationMemberRole = this.procedure("updateAdminOrganizationMemberRole")
    .input(
      z.object({
        organizationId: z.string(),
        memberId: z.string(),
        role: z.string(),
      })
    )
    .output(organizationSchemas.output.member)
    .requireAuth("admin")
    .handle(async ({ input }) => {
      const roleCheck = this.validateOrganizationRole(input.role);
      if (roleCheck.isErr()) return err(roleCheck.error);
      if (input.role === "owner") {
        return this.error(
          "BAD_REQUEST",
          "Cannot assign the Owner role; transfer ownership instead"
        );
      }
      return this.repository.organization.updateOrganizationMemberRole(input);
    });

  transferOrganizationOwner = this.procedure("transferOrganizationOwner")
    .input(organizationSchemas.input.transferOwner)
    .output(organizationSchemas.output.transferOwner)
    .requireAuth("admin")
    .handle(async ({ input }) => {
      const target = await this.repository.organization.findLiveOrganizationMember({
        organizationId: input.organizationId,
        memberId: input.memberId,
      });
      if (target.isErr()) return err(target.error);
      if (!target.value.userId) {
        return this.error("BAD_REQUEST", "Owner can only be transferred to an active Member");
      }
      if (target.value.role === "owner") {
        return this.error("BAD_REQUEST", "Member is already the Owner");
      }

      const owners = await this.repository.organization.listLiveOwners(input.organizationId);
      if (owners.isErr()) return err(owners.error);
      if (owners.value.length !== 1) {
        return this.error(
          "BAD_REQUEST",
          "Owner can only be transferred when there is exactly one live Owner"
        );
      }

      const [previousOwner] = owners.value;
      const transferred = await this.repository.organization.transferOrganizationOwner({
        organizationId: input.organizationId,
        previousOwnerMemberId: previousOwner.id,
        previousOwnerUserId: previousOwner.userId,
        nextOwnerMemberId: target.value.id,
        nextOwnerUserId: target.value.userId,
      });
      if (transferred.isErr()) return err(transferred.error);

      return ok({
        previousOwner: {
          id: transferred.value.previousOwner.id,
          role: transferred.value.previousOwner.role,
        },
        owner: {
          id: transferred.value.owner.id,
          role: transferred.value.owner.role,
        },
      });
    });

  removeAdminOrganizationMember = this.procedure("removeAdminOrganizationMember")
    .input(organizationSchemas.input.removeAdminMember)
    .output(z.object({ id: z.string() }))
    .requireAuth("admin")
    .handle(async ({ input }) => {
      return this.repository.organization.removeOrganizationMember(input);
    });

  getOrganizationPreferences = this.procedure("getOrganizationPreferences")
    .requireAuth("organization")
    .loadResource("organization", ({ ctx }) =>
      this.repository.organization.findById(ctx.actor.organizationId)
    )
    .access({
      action: "read",
      entities: ({ state }) => ({
        organizationId: state.organization.id,
      }),
    })
    .handle(({ state }): ServerResult<Record<string, unknown>> => {
      return ok(state.organization.preferences ?? {});
    });

  setOrganizationPreferences = this.procedure<Record<string, unknown>>("setOrganizationPreferences")
    .requireAuth("organization")
    .loadResource("organization", ({ ctx }) =>
      this.repository.organization.findById(ctx.actor.organizationId)
    )
    .access({
      action: "write",
      entities: ({ state }) => ({
        organizationId: state.organization.id,
      }),
    })
    .handle(async ({ ctx, input, state }): ServerResultAsync<Record<string, unknown>> => {
      const preferences = { ...(state.organization.preferences ?? {}), ...input };
      const result = await this.repository.organization.update({
        id: ctx.actor.organizationId,
        preferences,
      });
      if (result.isErr()) return err(result.error);
      return ok(preferences);
    });

  getOrganizationFlags = this.procedure("getOrganizationFlags")
    .requireAuth("organization")
    .loadResource("organization", ({ ctx }) =>
      this.repository.organization.findById(ctx.actor.organizationId)
    )
    .access({
      action: "read",
      entities: ({ state }) => ({
        organizationId: state.organization.id,
      }),
    })
    .handle(({ state }): ServerResult<string[]> => {
      return ok(state.organization.flags ?? []);
    });

  setOrganizationFlags = this.procedure<string[]>("setOrganizationFlags")
    .requireAuth("organization")
    .loadResource("organization", ({ ctx }) =>
      this.repository.organization.findById(ctx.actor.organizationId)
    )
    .access({
      action: "write",
      entities: ({ state }) => ({
        organizationId: state.organization.id,
      }),
    })
    .handle(async ({ ctx, input, state }): ServerResultAsync<string[]> => {
      const flags = Array.from(new Set([...(state.organization.flags ?? []), ...input]));
      const result = await this.repository.organization.update({
        id: ctx.actor.organizationId,
        flags,
      });
      if (result.isErr()) return err(result.error);
      return ok(flags);
    });

  getOrganizationOnboarding = this.procedure("getOrganizationOnboarding")
    .requireAuth("organization")
    .loadResource("organization", ({ ctx }) =>
      this.repository.organization.findById(ctx.actor.organizationId)
    )
    .access({
      action: "read",
      entities: ({ state }) => ({
        organizationId: state.organization.id,
      }),
    })
    .handle(({ state }): ServerResult<number> => {
      return ok(state.organization.onboarding ?? 0);
    });

  setOrganizationOnboarding = this.procedure<number>("setOrganizationOnboarding")
    .requireAuth("organization")
    .loadResource("organization", ({ ctx }) =>
      this.repository.organization.findById(ctx.actor.organizationId)
    )
    .access({
      action: "write",
      entities: ({ state }) => ({
        organizationId: state.organization.id,
      }),
    })
    .handle(async ({ ctx, input: onboarding }): ServerResultAsync<number> => {
      const result = await this.repository.organization.update({
        id: ctx.actor.organizationId,
        onboarding,
      });
      if (result.isErr()) return err(result.error);
      return ok(result.value.onboarding ?? onboarding);
    });

  getOrganizationMetadata = this.procedure("getOrganizationMetadata")
    .requireAuth("organization")
    .loadResource("organization", ({ ctx }) =>
      this.repository.organization.findById(ctx.actor.organizationId)
    )
    .access({
      action: "read",
      entities: ({ state }) => ({
        organizationId: state.organization.id,
      }),
    })
    .handle(({ state }): ServerResult<Record<string, unknown>> => {
      return ok(state.organization.metadata ?? {});
    });

  setOrganizationMetadata = this.procedure<Record<string, unknown>>("setOrganizationMetadata")
    .requireAuth("organization")
    .loadResource("organization", ({ ctx }) =>
      this.repository.organization.findById(ctx.actor.organizationId)
    )
    .access({
      action: "write",
      entities: ({ state }) => ({
        organizationId: state.organization.id,
      }),
    })
    .handle(async ({ ctx, input, state }): ServerResultAsync<Record<string, unknown>> => {
      const metadata = { ...(state.organization.metadata ?? {}), ...input };
      const result = await this.repository.organization.update({
        id: ctx.actor.organizationId,
        metadata,
      });
      if (result.isErr()) return err(result.error);
      return ok(metadata);
    });

  getMemberOnboarding = this.procedure("getMemberOnboarding")
    .requireAuth("organization")
    .loadResource("member", ({ ctx }) =>
      this.repository.organization.findMemberByUserAndOrganization({
        userId: ctx.actor.userId,
        organizationId: ctx.actor.organizationId,
      })
    )
    .access({
      action: "read",
      entities: ({ state }) => ({
        memberId: state.member.id,
      }),
    })
    .handle(({ state }): ServerResult<number> => {
      return ok(state.member.onboarding ?? 0);
    });

  setMemberOnboarding = this.procedure<number>("setMemberOnboarding")
    .requireAuth("organization")
    .loadResource("member", ({ ctx }) =>
      this.repository.organization.findMemberByUserAndOrganization({
        userId: ctx.actor.userId,
        organizationId: ctx.actor.organizationId,
      })
    )
    .access({
      action: "write",
      entities: ({ state }) => ({
        memberId: state.member.id,
      }),
    })
    .handle(async ({ input: onboarding, state }): ServerResultAsync<number> => {
      const result = await this.repository.organization.updateMember({
        id: state.member.id,
        onboarding,
      });
      if (result.isErr()) return err(result.error);
      return ok(result.value.onboarding ?? onboarding);
    });

  getMemberPreferences = this.procedure("getMemberPreferences")
    .requireAuth("organization")
    .loadResource("member", ({ ctx }) =>
      this.repository.organization.findMemberByUserAndOrganization({
        userId: ctx.actor.userId,
        organizationId: ctx.actor.organizationId,
      })
    )
    .access({
      action: "read",
      entities: ({ state }) => ({
        memberId: state.member.id,
      }),
    })
    .handle(({ state }): ServerResult<Record<string, unknown>> => {
      return ok(state.member.preferences ?? {});
    });

  setMemberPreferences = this.procedure<Record<string, unknown>>("setMemberPreferences")
    .requireAuth("organization")
    .loadResource("member", ({ ctx }) =>
      this.repository.organization.findMemberByUserAndOrganization({
        userId: ctx.actor.userId,
        organizationId: ctx.actor.organizationId,
      })
    )
    .access({
      action: "write",
      entities: ({ state }) => ({
        memberId: state.member.id,
      }),
    })
    .handle(async ({ input, state }): ServerResultAsync<Record<string, unknown>> => {
      const preferences = { ...(state.member.preferences ?? {}), ...input };
      const result = await this.repository.organization.updateMember({
        id: state.member.id,
        preferences,
      });
      if (result.isErr()) return err(result.error);
      return ok(preferences);
    });

  getMemberMetadata = this.procedure("getMemberMetadata")
    .requireAuth("organization")
    .loadResource("member", ({ ctx }) =>
      this.repository.organization.findMemberByUserAndOrganization({
        userId: ctx.actor.userId,
        organizationId: ctx.actor.organizationId,
      })
    )
    .access({
      action: "read",
      entities: ({ state }) => ({
        memberId: state.member.id,
      }),
    })
    .handle(({ state }): ServerResult<Record<string, unknown>> => {
      return ok(state.member.metadata ?? {});
    });

  setMemberMetadata = this.procedure<Record<string, unknown>>("setMemberMetadata")
    .requireAuth("organization")
    .loadResource("member", ({ ctx }) =>
      this.repository.organization.findMemberByUserAndOrganization({
        userId: ctx.actor.userId,
        organizationId: ctx.actor.organizationId,
      })
    )
    .access({
      action: "write",
      entities: ({ state }) => ({
        memberId: state.member.id,
      }),
    })
    .handle(async ({ input, state }): ServerResultAsync<Record<string, unknown>> => {
      const metadata = { ...(state.member.metadata ?? {}), ...input };
      const result = await this.repository.organization.updateMember({
        id: state.member.id,
        metadata,
      });
      if (result.isErr()) return err(result.error);
      return ok(metadata);
    });

  getMemberFlags = this.procedure("getMemberFlags")
    .requireAuth("organization")
    .loadResource("member", ({ ctx }) =>
      this.repository.organization.findMemberByUserAndOrganization({
        userId: ctx.actor.userId,
        organizationId: ctx.actor.organizationId,
      })
    )
    .access({
      action: "read",
      entities: ({ state }) => ({
        memberId: state.member.id,
      }),
    })
    .handle(({ state }): ServerResult<string[]> => {
      return ok(state.member.flags ?? []);
    });

  setMemberFlags = this.procedure<string[]>("setMemberFlags")
    .requireAuth("organization")
    .loadResource("member", ({ ctx }) =>
      this.repository.organization.findMemberByUserAndOrganization({
        userId: ctx.actor.userId,
        organizationId: ctx.actor.organizationId,
      })
    )
    .access({
      action: "write",
      entities: ({ state }) => ({
        memberId: state.member.id,
      }),
    })
    .handle(async ({ input, state }): ServerResultAsync<string[]> => {
      const flags = Array.from(new Set([...(state.member.flags ?? []), ...input]));
      const result = await this.repository.organization.updateMember({
        id: state.member.id,
        flags,
      });
      if (result.isErr()) return err(result.error);
      return ok(flags);
    });

  // #endregion Organizations

  // #region Waitlist
  // * =============================================================================
  // * SECTION: Waitlist
  // * =============================================================================

  listAdminWaitlist = this.procedure("listAdminWaitlist")
    .output(waitlistSchemas.output.simple.array())
    .requireAuth("admin")
    .loadResource("waitlist", () =>
      this.repository.waitlist.queryList(
        {},
        {
          columns: ["id", "email", "name", "createdAt", "updatedAt", "status"],
        }
      )
    )
    .handle(async ({ state }) => {
      return ok(state.waitlist.rows);
    });

  getUserWaitlistCount = this.procedure("getUserWaitlistCount")
    .requireAuth()
    .handle(async ({ ctx }): ServerResultAsync<number> => {
      return this.repository.waitlist.getUserWaitlistCount(ctx.actor.userId);
    });

  listWaitlist = this.procedure<QueryInput>("listWaitlist")
    .output(waitlistSchemas.output.full.array())
    .requireAuth()
    .addContextFilter(["user"])
    .use("waitlist", ({ input }) => this.repository.waitlist.queryList(input))
    .handle(({ state }) => {
      return ok(state.waitlist.rows);
    });

  addToWaitlist = this.procedure("addToWaitlist")
    .input(waitlistSchemas.input.add)
    .output(waitlistSchemas.output.single)
    .requireAuth("admin")
    .handle(async ({ input }) => {
      return this.repository.waitlist.create(input);
    });

  private waitlistLink(
    entry: InferSelectModel<typeof auth.waitlist>,
    experience?: PublicExperience
  ) {
    return this.presentationResult(() => {
      if (
        !entry.code ||
        !entry.expiresAt ||
        entry.status !== "INVITED" ||
        entry.expiresAt.getTime() <= Date.now()
      )
        throw new ExperienceContextError("Waitlist code is invalid or expired");
      return issueAuthFlow({
        ...this.presentation,
        experience,
        webOrigin: this.appUrls?.web,
        purpose: "waitlist-signup",
        token: entry.code,
        expiresAt: entry.expiresAt,
        path: `/signup?${new URLSearchParams({ code: entry.code, ...(entry.email ? { email: entry.email } : {}) })}`,
      });
    });
  }

  inviteFromWaitlist = this.procedure("inviteFromWaitlist")
    .input(waitlistSchemas.input.inviteFrom)
    .output(waitlistSchemas.output.claim)
    .requireAuth("admin")
    .use("experience", ({ ctx }) => this.selectExperience(ctx))
    .handle(async ({ input, state }) => {
      const waitlist = await this.repository.waitlist.inviteFromWaitlist(input);
      if (waitlist.isErr()) return err(waitlist.error);
      if (!waitlist.value.code) return this.error("BAD_REQUEST");
      if (!waitlist.value.email) return this.error("BAD_REQUEST");
      const link = this.waitlistLink(waitlist.value, state.experience);
      if (link.isErr()) return err(link.error);
      const sent = await this.service.email.sendBrandTemplate(
        waitlist.value.email,
        "waitlistInvite",
        { url: link.value.url },
        { experience: link.value.experience }
      );
      if (sent.isErr()) return err(sent.error);
      return ok(waitlist.value);
    });

  inviteToWaitlist = this.procedure("inviteToWaitlist")
    .input(waitlistSchemas.input.invite)
    .output(waitlistSchemas.output.full)
    .requireAuth()
    .use("experience", ({ ctx }) => this.selectExperience(ctx))
    .handle(async ({ input: { email, name }, ctx, state }) => {
      const count = await this.repository.waitlist.getUserWaitlistCount(ctx.user.id);
      if (count.isErr()) return err(count.error);
      if (count.value >= 3) return this.error("BAD_REQUEST", "Run out of invites");
      const waitlist = await this.repository.waitlist.inviteToWaitlist({
        email,
        userId: ctx.user.id,
        name,
      });
      if (waitlist.isErr()) return err(waitlist.error);
      if (!waitlist.value.code) return this.error("BAD_REQUEST");
      const link = this.waitlistLink(waitlist.value, state.experience);
      if (link.isErr()) return err(link.error);
      const sent = await this.service.email.sendBrandTemplate(
        email,
        "waitlistUserInvite",
        {
          url: link.value.url,
          inviter: ctx.user.name,
          name,
        },
        {
          experience: link.value.experience,
          locale: ctx.user.locale ?? this.resolveDefaultLocale(),
        }
      );
      if (sent.isErr()) return err(sent.error);
      posthogCapture({
        distinctId: ctx.user.id,
        event: "waitlist_invite_sent",
        properties: {
          email,
          name,
        },
      });
      return ok(waitlist.value);
    });

  createWaitlistLink = this.procedure("createWaitlistLink")
    .input(waitlistSchemas.input.link)
    .output(waitlistSchemas.output.link)
    .requireAuth()
    .loadResource("entry", ({ input }) => this.repository.waitlist.findById(input.id))
    .use("experience", ({ ctx }) => this.selectExperience(ctx))
    .handle(({ ctx, state }) => {
      if (state.entry.userId !== ctx.actor.userId)
        return this.error("FORBIDDEN", "This invitation code belongs to another User");
      const link = this.waitlistLink(state.entry, state.experience);
      return link.isErr() ? err(link.error) : ok({ url: link.value.url });
    });

  createWaitlistCode = this.procedure("createWaitlistCode")
    .input(waitlistSchemas.input.create)
    .output(waitlistSchemas.output.full)
    .requireAuth()
    .handle(async ({ input: { name }, ctx }) => {
      const count = await this.repository.waitlist.getUserWaitlistCodeCount(ctx.actor.userId);
      if (count.isErr()) return err(count.error);
      if (count.value >= 3) return this.error("BAD_REQUEST", "Run out of Waitlist codes");
      posthogCapture({
        distinctId: ctx.actor.userId,
        event: "waitlist_invitation_code_created",
        properties: {
          name,
        },
      });
      return this.repository.waitlist.createWaitlistCode({ userId: ctx.actor.userId, name });
    });

  joinWaitlist = this.procedure("joinWaitlist")
    .input(waitlistSchemas.input.join)
    .output(waitlistSchemas.output.single)
    .use("experience", ({ ctx }) => this.selectExperience(ctx))
    .handle(async ({ input, state }) => {
      const registered = await this.repository.waitlist.register({
        email: input.email.trim().toLowerCase(),
        status: "WAITLIST",
      });
      if (registered.isErr()) return err(registered.error);
      const { entry, created } = registered.value;
      if (created) {
        for (const [communication, send] of [
          [
            "confirmation",
            () =>
              this.service.email.sendWaitlistConfirmation(entry.email!, {
                experience: state.experience,
              }),
          ],
          [
            "system-notification",
            () =>
              this.service.email.sendSystemWaitlistNotification(entry.email!, {
                experience: state.experience,
              }),
          ],
        ] as const) {
          const delivered = await this.throwableAsync(send);
          if (delivered.isErr())
            this.logger.error(
              { err: delivered.error, waitlistId: entry.id, communication },
              "Waitlist registration committed; communication delivery failed"
            );
        }
      }
      return ok(waitlistSchemas.output.single.parse(entry));
    });

  removeFromWaitlist = this.procedure("removeFromWaitlist")
    .input(waitlistSchemas.input.remove)
    .output(waitlistSchemas.output.single)
    .requireAuth("admin")
    .handle(async ({ input: { id } }) => {
      return this.repository.waitlist.update({ id, status: "REMOVED" });
    });

  validateWaitlistCode = this.procedure("validateWaitlistCode")
    .input(waitlistSchemas.input.validateCode)
    .handle(async ({ input, ctx }): ServerResultAsync<{ status: string }> => {
      const status = await this.repository.waitlist.validateWaitlistCode(input.code);
      if (status.isErr() || status.value.status !== "VALID") return status;
      const entry = await this.repository.waitlist.queryFind({
        filters: [{ columnId: "code", type: "string", method: "equals", value: input.code }],
      });
      if (entry.isErr()) return err(entry.error);
      if (!entry.value) return ok({ status: "NOT_FOUND" });
      const selected = this.presentationResult(() =>
        verifyWaitlistContinuation({
          ...this.presentation,
          experience: ctx.experience,
          entry: entry.value!,
          proof: input.experienceFlow,
          requestHeaders: ctx.req?.headers,
        })
      );
      if (selected.isErr()) return err(selected.error);
      return status;
    });

  createAccountClaimCode = this.procedure("createAccountClaimCode")
    .input(accountClaimMagicLinkSchemas.input.create)
    .output(accountClaimSchemas.output.claim)
    .requireAuth("admin")
    .handle(async ({ input }) => {
      return this.repository.accountClaim.createAccountClaimCode(input);
    });

  listAccountClaims = this.procedure("listAccountClaims")
    .output(accountClaimSchemas.output.list.array())
    .requireAuth("admin")
    .handle(async () => {
      const result = await this.repository.accountClaim.queryList(
        {
          sort: "createdAt",
          order: "desc",
        },
        {
          columns: [
            "id",
            "claimUserId",
            "status",
            "expiresAt",
            "claimedAt",
            "claimedEmail",
            "createdAt",
            "updatedAt",
          ],
        }
      );
      if (result.isErr()) return err(result.error);
      return ok(result.value.rows);
    });

  getMyAccountClaimStatus = this.procedure("getMyAccountClaimStatus")
    .output(accountClaimSchemas.output.status.nullable())
    .requireAuth()
    .input(accountClaimMagicLinkSchemas.input.continuation)
    .handle(async ({ input, ctx }) => {
      const claim = await this.pendingClaim(input, ctx);
      if (claim.isErr()) return err(claim.error);
      if (!claim.value) return ok(null);
      const credential = await this.repository.user.hasCredentialPassword(ctx.actor.userId);
      return credential.isErr()
        ? err(credential.error)
        : ok({ ...claim.value, hasPassword: credential.value });
    });

  private async pendingClaim(
    input: { claimId?: string; experienceFlow?: string } | undefined,
    ctx: RequestContext
  ) {
    if (this.presentation.registry?.strict && !input?.claimId)
      return this.error("BAD_REQUEST", "The original account claim reference is required");
    const claim = input?.claimId
      ? await this.repository.accountClaim.findAccountClaimById(input.claimId)
      : await this.repository.accountClaim.findPendingAccountClaimForUser(ctx.actor!.userId);
    if (claim.isErr()) return err(claim.error);
    if (!claim.value)
      return this.presentation.registry?.strict
        ? this.error("BAD_REQUEST", "No pending account claim was found")
        : ok(null);
    const row = claim.value;
    if (
      row.claimUserId !== ctx.actor?.userId ||
      row.status !== "INVITED" ||
      !row.expiresAt ||
      row.expiresAt.getTime() <= Date.now()
    )
      return this.error("BAD_REQUEST", "Account claim is invalid or has expired");
    const selected = this.presentationResult(() =>
      verifyClaimContinuation({
        ...this.presentation,
        experience: ctx.experience,
        claim: row,
        userId: ctx.actor!.userId,
        proof: input?.experienceFlow,
        requestHeaders: ctx.req?.headers,
      })
    );
    return selected.isErr() ? err(selected.error) : ok(accountClaimSchemas.output.claim.parse(row));
  }

  setMyAccountClaimEmail = this.procedure("setMyAccountClaimEmail")
    .input(accountClaimMagicLinkSchemas.input.setEmail)
    .requireAuth()
    .handle(async ({ ctx, input }): ServerResultAsync<{ status: boolean }> => {
      const claim = await this.pendingClaim(input, ctx);
      if (claim.isErr()) return err(claim.error);
      return this.repository.accountClaim.setAccountClaimEmail({
        userId: ctx.actor.userId,
        email: input.email,
        claimId: claim.value?.id,
      });
    });

  acceptMyAccountClaim = this.procedure("acceptMyAccountClaim")
    .input(accountClaimMagicLinkSchemas.input.continuation)
    .requireAuth()
    .handle(async ({ ctx, input }): ServerResultAsync<{ status: boolean }> => {
      const pendingClaim = await this.pendingClaim(input, ctx);
      if (pendingClaim.isErr()) return err(pendingClaim.error);

      const accepted = await this.repository.accountClaim.acceptAccountClaim(
        ctx.user.id,
        undefined,
        pendingClaim.value?.id
      );
      if (accepted.isErr()) return err(accepted.error);

      if (pendingClaim.value) {
        const billingService = this.getBillingService();
        if (billingService) {
          const orgs = await this.repository.organization.listUserOrganizations(ctx.user.id);
          if (orgs.isErr()) return err(orgs.error);
          const organization = orgs.value[0];
          if (organization) {
            const members = await this.repository.organization.listOrganizationMembers(
              organization.id
            );
            if (members.isErr()) return err(members.error);
            const membership = members.value.find((row) => row.userId === ctx.user.id);
            if (membership) {
              await billingService.createOrganizationHook({
                organizationId: organization.id,
                memberId: membership.id,
                email: ctx.user.email,
                name: ctx.user.name,
              });
            }
          }
        }
      }

      return ok(accepted.value);
    });

  generateAccountClaimMagicLink = this.procedure("generateAccountClaimMagicLink")
    .input(accountClaimMagicLinkSchemas.input.generateLink)
    .output(accountClaimMagicLinkSchemas.output.single)
    .requireAuth("admin")
    .use("experience", ({ ctx }) => this.selectExperience(ctx))
    .handle(async ({ input: { claimId, email }, state }) => {
      const claim = await this.repository.accountClaim.findAccountClaimById(claimId);
      if (claim.isErr()) return err(claim.error);
      if (!claim.value) return this.error("NOT_FOUND", "Claim not found");
      if (!claim.value.claimUserId) return this.error("BAD_REQUEST", "Claim has no user");
      if (claim.value.status !== "INVITED") {
        return this.error("BAD_REQUEST", "Claim is not pending");
      }
      if (claim.value.expiresAt && claim.value.expiresAt < new Date()) {
        return this.error("BAD_REQUEST", "Claim is expired");
      }

      const targetEmail = email ?? claim.value.claimedEmail ?? undefined;
      if (!targetEmail) {
        return this.error("BAD_REQUEST", "Email required to generate magic link");
      }

      const setEmail = await this.repository.accountClaim.setAccountClaimEmail({
        userId: claim.value.claimUserId,
        claimId,
        email: targetEmail,
      });
      if (setEmail.isErr()) return err(setEmail.error);

      const apiBase = state.experience?.apiOrigin ?? this.appUrls?.api;
      const webBase = state.experience?.webOrigin ?? this.appUrls?.web;
      if (!apiBase || !webBase)
        return this.error("INTERNAL_SERVER_ERROR", "Public API and web origins are required");
      const bound = this.presentationResult(() =>
        issueAuthFlow({
          ...this.presentation,
          experience: state.experience,
          purpose: "account-claim",
          token: accountClaimSubject(claim.value!),
          path: accountClaimPath(claimId),
          expiresAt: claim.value!.expiresAt!,
          webOrigin: webBase,
        })
      );
      if (bound.isErr()) return err(bound.error);
      const callback = new URL(bound.value.url);
      const proof = callback.searchParams.get("experienceFlow");
      callback.searchParams.delete("experienceFlow");
      if (proof) callback.searchParams.set("claimFlow", proof);
      const issuanceId = randomUUID();
      const magicLinkUrl = new URL("/api/auth/sign-in/magic-link", apiBase).toString();

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), ACCOUNT_CLAIM_MAGIC_LINK_FETCH_MS);

      let response: Response;
      try {
        response = await fetch(magicLinkUrl, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: webBase,
            connection: "close",
          },
          body: JSON.stringify({
            email: targetEmail.toLowerCase(),
            callbackURL: callback.toString(),
            metadata: { claimId, issuanceId },
          }),
          keepalive: false,
          signal: controller.signal,
        });
      } catch (cause: unknown) {
        if (cause instanceof Error && cause.name === "AbortError") {
          return this.error("INTERNAL_SERVER_ERROR", "Magic link request timed out", { cause });
        }
        return this.error("INTERNAL_SERVER_ERROR", "Failed to generate magic link", { cause });
      } finally {
        clearTimeout(timeoutId);
      }

      if (!response.ok) {
        return this.error("INTERNAL_SERVER_ERROR", "Failed to generate magic link");
      }

      const latest = await this.repository.accountClaim.latestAccountClaimMagicLink({
        claimId,
        id: issuanceId,
      });
      if (latest.isErr()) return err(latest.error);
      if (!latest.value) return this.error("INTERNAL_SERVER_ERROR");
      return ok(latest.value);
    });

  // #endregion Waitlist

  // #region Invitations
  // * =============================================================================
  // * SECTION: Invitations
  // * =============================================================================

  createOrganizationInvitationLink = this.procedure("createOrganizationInvitationLink")
    .input(invitationSchemas.input.link)
    .output(invitationSchemas.output.link)
    .requireAuth("organization")
    .loadResource("invitation", ({ input }) => this.repository.invitation.findById(input.id))
    .access({
      action: "write",
      entities: ({ state }) => ({ organizationId: state.invitation.organizationId }),
    })
    .use("experience", ({ ctx }) => this.selectExperience(ctx))
    .handle(({ input, state }) => {
      if (
        state.invitation.status !== "pending" ||
        state.invitation.expiresAt.getTime() <= Date.now()
      )
        return this.error("BAD_REQUEST", "Invitation is invalid or has expired");
      return this.presentationResult(() => {
        const origin = state.experience?.webOrigin ?? this.appUrls?.web;
        if (!origin) throw new ExperienceContextError("Public web origin is not configured");
        const path = input.path ?? "/organization/accept-invitation";
        const canonical =
          state.experience && this.presentation.registry
            ? this.presentation.registry.destination(state.experience, path)
            : resolveWebDestination(origin, path);
        let destination: URL;
        try {
          destination = new URL(canonical, origin);
        } catch {
          throw new ExperienceContextError("Invalid invitation destination");
        }
        destination.searchParams.set("id", state.invitation.id);
        return {
          url: issueAuthFlow({
            ...this.presentation,
            experience: state.experience,
            webOrigin: origin,
            purpose: "organization-invitation",
            token: state.invitation.id,
            expiresAt: state.invitation.expiresAt,
            path: destination.href,
          }).url,
        };
      });
    });

  readInvitation = this.procedure("readInvitation")
    .input(invitationSchemas.input.read)
    .output(invitationSchemas.output.read)
    .loadResource("invitation", ({ input }) => this.repository.invitation.findById(input.id))
    .use("experience", ({ input, ctx, state }) =>
      this.verifyInvitationFlow(input, ctx, state.invitation)
    )
    .loadResource("organization", ({ state }) =>
      this.repository.organization.findById(state.invitation.organizationId, undefined, [
        "name",
        "slug",
        "logo",
      ])
    )
    .handle(({ state }) =>
      ok({
        organizationId: state.invitation.organizationId,
        email: state.invitation.email,
        name: state.organization.name,
        slug: state.organization.slug,
        logo: state.organization.logo,
      })
    );

  private verifyInvitationFlow(
    input: { id: string; experienceFlow?: string },
    ctx: Pick<RequestContext, "experience" | "req">,
    invitation: InferSelectModel<typeof auth.invitations>
  ) {
    return this.presentationResult(() =>
      verifyInvitationContinuation({
        ...this.presentation,
        experience: ctx.experience,
        invitation,
        proof: input.experienceFlow,
        requestHeaders: ctx.req?.headers,
      })
    );
  }

  updateMemberName = this.procedure("updateMemberName")
    .input(invitationSchemas.input.updateMemberName)
    .output(invitationSchemas.output.name)
    .requireAuth("organization")
    .access({
      action: "write",
      entities: ({ ctx }) => ({
        organizationId: ctx.actor.organizationId,
      }),
    })
    .handle(async ({ input, ctx }) => {
      const existing = await this.repository.organization.findLiveOrganizationMember({
        organizationId: ctx.actor.organizationId,
        memberId: input.memberId,
      });
      if (existing.isErr()) return err(existing.error);

      const member = await this.repository.organization.updateOrganizationMemberName({
        organizationId: ctx.actor.organizationId,
        memberId: input.memberId,
        name: input.name,
      });
      if (member.isErr()) return err(member.error);

      return ok({ id: member.value.id, name: member.value.name });
    });

  updateMemberRole = this.procedure("updateMemberRole")
    .input(invitationSchemas.input.updateMemberRole)
    .output(invitationSchemas.output.role)
    .requireAuth("organization")
    .access({
      action: "write",
      entities: ({ ctx }) => ({
        organizationId: ctx.actor.organizationId,
      }),
    })
    .handle(async ({ input, ctx }) => {
      if (input.role === "owner") {
        return this.error("BAD_REQUEST", "Cannot assign the Owner role");
      }
      const roleCheck = this.validateOrganizationRole(input.role);
      if (roleCheck.isErr()) return err(roleCheck.error);

      const existing = await this.repository.organization.findLiveOrganizationMember({
        organizationId: ctx.actor.organizationId,
        memberId: input.memberId,
      });
      if (existing.isErr()) return err(existing.error);
      if (existing.value.role === "owner") {
        return this.error("BAD_REQUEST", "Cannot change the Owner role");
      }

      const billing = this.getBillingService();
      if (billing) {
        const billed = await billing.adjustBillableSeatsForRoleChange({
          organizationId: ctx.actor.organizationId,
          fromRole: existing.value.role,
          toRole: input.role,
        });
        if (billed.isErr()) return err(billed.error);
      }

      const member = await this.repository.organization.updateOrganizationMemberRole({
        organizationId: ctx.actor.organizationId,
        memberId: input.memberId,
        role: input.role,
      });
      if (member.isErr()) return err(member.error);

      const pending = await this.repository.invitation.findPendingByMemberId(input.memberId);
      if (pending.isErr()) return err(pending.error);
      if (pending.value) {
        const invitation = await this.repository.invitation.update({
          id: pending.value.id,
          role: input.role,
        });
        if (invitation.isErr()) return err(invitation.error);
      }

      return ok({ id: member.value.id, role: member.value.role });
    });

  inviteOrganizationMember = this.procedure("inviteOrganizationMember")
    .input(invitationSchemas.input.invite)
    .output(invitationSchemas.output.invite)
    .requireAuth("organization")
    .loadResource("organization", ({ ctx }) =>
      this.repository.organization.findById(ctx.actor.organizationId)
    )
    .access({
      action: "write",
      entities: ({ state }) => ({
        organizationId: state.organization.id,
      }),
    })
    .use("experience", ({ ctx }) => this.selectExperience(ctx))
    .handle(async ({ input, ctx, state }) => {
      const email = input.email.trim().toLowerCase();
      if (input.role === "owner") {
        return this.error("BAD_REQUEST", "Cannot invite the Owner role");
      }
      const roleCheck = this.validateOrganizationRole(input.role);
      if (roleCheck.isErr()) return err(roleCheck.error);

      const webUrl = state.experience?.webOrigin ?? this.appUrls?.web;
      if (!webUrl) {
        return this.error("INTERNAL_SERVER_ERROR", "Web URL is not configured");
      }

      const leftovers = await this.repository.invitation.findPendingLeftoverByEmail({
        organizationId: ctx.actor.organizationId,
        email,
      });
      if (leftovers.isErr()) return err(leftovers.error);
      for (const leftover of leftovers.value) {
        const canceled = await this.cancelInvitationSeat(leftover);
        if (canceled.isErr()) return err(canceled.error);
      }

      const existing = await this.repository.organization.findLiveMemberByEmail({
        organizationId: ctx.actor.organizationId,
        email,
      });
      if (existing.isErr()) return err(existing.error);
      if (existing.value?.userId) {
        return this.error("CONFLICT", "A live Membership already exists for this email");
      }

      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      let member = existing.value;
      if (member) {
        if (member.role !== input.role) {
          const updatedSeat = await this.repository.organization.updateOrganizationMemberRole({
            organizationId: ctx.actor.organizationId,
            memberId: member.id,
            role: input.role,
          });
          if (updatedSeat.isErr()) return err(updatedSeat.error);
          member = updatedSeat.value;
        }
        const pending = await this.repository.invitation.findPendingByMemberId(member.id);
        if (pending.isErr()) return err(pending.error);
        const invitation = pending.value
          ? await this.repository.invitation.update({
              id: pending.value.id,
              email,
              role: input.role,
              expiresAt,
            })
          : await this.repository.invitation.create({
              organizationId: ctx.actor.organizationId,
              email,
              role: input.role,
              status: "pending",
              memberId: member.id,
              inviterId: ctx.actor.userId,
              expiresAt,
            });
        if (invitation.isErr()) return err(invitation.error);
        return this.sendOrganizationInviteResult({
          email,
          role: input.role,
          webUrl,
          experience: state.experience,
          organizationName: state.organization.name,
          organizationLocale: state.organization.locale,
          inviterUserId: ctx.actor.userId,
          member,
          invitation: invitation.value,
        });
      }

      const left = await this.repository.organization.findLeftMemberByEmail({
        organizationId: ctx.actor.organizationId,
        email,
      });
      if (left.isErr()) return err(left.error);
      if (left.value) {
        const billed = await this.billingAdjustSeat({
          organizationId: ctx.actor.organizationId,
          role: input.role,
          delta: 1,
        });
        if (billed.isErr()) return err(billed.error);
        const revived = await this.repository.organization.reviveInvitedMember({
          memberId: left.value.id,
          organizationId: ctx.actor.organizationId,
          email,
          role: input.role,
        });
        if (revived.isErr()) return err(revived.error);
        member = revived.value;
      } else {
        const billed = await this.billingAdjustSeat({
          organizationId: ctx.actor.organizationId,
          role: input.role,
          delta: 1,
        });
        if (billed.isErr()) return err(billed.error);
        const created = await this.repository.organization.createInvitedMember({
          organizationId: ctx.actor.organizationId,
          email,
          role: input.role,
        });
        if (created.isErr()) return err(created.error);
        member = created.value;
      }

      const invitation = await this.repository.invitation.create({
        organizationId: ctx.actor.organizationId,
        email,
        role: input.role,
        status: "pending",
        memberId: member.id,
        inviterId: ctx.actor.userId,
        expiresAt,
      });
      if (invitation.isErr()) return err(invitation.error);

      return this.sendOrganizationInviteResult({
        email,
        role: input.role,
        webUrl,
        experience: state.experience,
        organizationName: state.organization.name,
        organizationLocale: state.organization.locale,
        inviterUserId: ctx.actor.userId,
        member,
        invitation: invitation.value,
      });
    });

  listOrganizationMembers = this.procedure("listOrganizationMembers")
    .output(invitationSchemas.output.members)
    .requireAuth("organization")
    .access({
      action: "read",
      entities: ({ ctx }) => ({
        organizationId: ctx.actor.organizationId,
      }),
    })
    .handle(async ({ ctx }) => {
      const expired = await this.repository.invitation.listExpiredPendingByOrganization(
        ctx.actor.organizationId
      );
      if (expired.isErr()) return err(expired.error);
      for (const invitation of expired.value) {
        const canceled = await this.cancelInvitationSeat(invitation);
        if (canceled.isErr()) return err(canceled.error);
      }
      return this.repository.organization.listOrganizationMembers(ctx.actor.organizationId);
    });

  acceptOrganizationInvitation = this.procedure("acceptOrganizationInvitation")
    .input(invitationSchemas.input.accept)
    .output(invitationSchemas.output.accept)
    .requireAuth("user")
    .handle(async ({ input, ctx }) => {
      const invitation = await this.repository.invitation.findById(input.id);
      if (invitation.isErr()) return err(invitation.error);
      if (!invitation.value) return this.error("NOT_FOUND", "Invitation not found");

      if (invitation.value.status !== "pending") {
        return this.error("BAD_REQUEST", "Invitation is not pending");
      }
      if (invitation.value.expiresAt.getTime() <= Date.now()) {
        const canceled = await this.cancelInvitationSeat(invitation.value);
        if (canceled.isErr()) return err(canceled.error);
        return this.error("BAD_REQUEST", "Invitation has expired");
      }
      if (this.presentation.registry?.strict || input.experienceFlow !== undefined) {
        const presentation = this.verifyInvitationFlow(input, ctx, invitation.value);
        if (presentation.isErr()) return err(presentation.error);
      }

      if (!invitation.value.memberId) {
        return this.error("BAD_REQUEST", "Invitation has no Membership");
      }

      const user = await this.repository.user.findById(ctx.actor.userId);
      if (user.isErr()) return err(user.error);
      if (!user.value) return this.error("NOT_FOUND", "User not found");
      const email = (ctx.user?.email ?? user.value.email).trim().toLowerCase();
      if (invitation.value.email.trim().toLowerCase() !== email) {
        return this.error("FORBIDDEN", "Invitation email does not match");
      }

      const attached = await this.repository.organization.findAttachedMemberByUserId({
        organizationId: invitation.value.organizationId,
        userId: ctx.actor.userId,
      });
      if (attached.isErr()) return err(attached.error);
      if (attached.value && attached.value.id !== invitation.value.memberId) {
        return this.error("CONFLICT", "A Membership already exists for this User");
      }

      const member = await this.repository.organization.attachUserToInvitedMember({
        memberId: invitation.value.memberId,
        organizationId: invitation.value.organizationId,
        userId: ctx.actor.userId,
        name: user.value.name,
        email: user.value.email,
        image: user.value.image ?? null,
      });
      if (member.isErr()) return err(member.error);

      const accepted = await this.repository.invitation.update({
        id: invitation.value.id,
        status: "accepted",
      });
      if (accepted.isErr()) return err(accepted.error);

      const organization = await this.repository.organization.findById(
        invitation.value.organizationId,
        undefined,
        ["id", "type"]
      );
      if (organization.isErr()) return err(organization.error);

      const sessionId = ctx.session?.id;
      const activated = await this.repository.organization.activateOrganizationSession({
        sessionId,
        userId: ctx.actor.userId,
        organizationId: invitation.value.organizationId,
        role: member.value.role,
        memberId: member.value.id,
        organizationType: organization.value?.type ?? null,
      });
      if (activated.isErr()) return err(activated.error);

      return ok({
        organizationId: invitation.value.organizationId,
        memberId: member.value.id,
        role: member.value.role,
      });
    });

  cancelOrganizationInvitation = this.procedure("cancelOrganizationInvitation")
    .input(invitationSchemas.input.cancel)
    .output(invitationSchemas.output.cancel)
    .requireAuth("organization")
    .access({
      action: "write",
      entities: ({ ctx }) => ({
        organizationId: ctx.actor.organizationId,
      }),
    })
    .handle(async ({ input, ctx }) => {
      const invitation = await this.repository.invitation.findById(input.invitationId);
      if (invitation.isErr()) return err(invitation.error);
      if (!invitation.value || invitation.value.organizationId !== ctx.actor.organizationId) {
        return this.error("NOT_FOUND", "Invitation not found");
      }
      if (invitation.value.status !== "pending") {
        return this.error("BAD_REQUEST", "Invitation is not pending");
      }
      return this.cancelInvitationSeat(invitation.value);
    });

  removeOrganizationMember = this.procedure("removeOrganizationMember")
    .input(invitationSchemas.input.remove)
    .output(invitationSchemas.output.removed)
    .requireAuth("organization")
    .access({
      action: "write",
      entities: ({ ctx }) => ({
        organizationId: ctx.actor.organizationId,
      }),
    })
    .handle(async ({ input, ctx }) => {
      const member = await this.repository.organization.findLiveOrganizationMember({
        organizationId: ctx.actor.organizationId,
        memberId: input.memberId,
      });
      if (member.isErr()) return err(member.error);
      if (member.value.role === "owner") {
        return this.error("BAD_REQUEST", "Cannot remove the Owner");
      }
      const billed = await this.billingAdjustSeat({
        organizationId: ctx.actor.organizationId,
        role: member.value.role,
        delta: -1,
      });
      if (billed.isErr()) return err(billed.error);
      return this.repository.organization.removeOrganizationMember({
        organizationId: ctx.actor.organizationId,
        memberId: input.memberId,
      });
    });

  leaveOrganization = this.procedure("leaveOrganization")
    .output(invitationSchemas.output.removed)
    .requireAuth("organization")
    .handle(async ({ ctx }) => {
      if (ctx.actor.organizationRole === "owner") {
        return this.error("BAD_REQUEST", "The Owner cannot leave");
      }
      const billed = await this.billingAdjustSeat({
        organizationId: ctx.actor.organizationId,
        role: ctx.actor.organizationRole,
        delta: -1,
      });
      if (billed.isErr()) return err(billed.error);
      return this.repository.organization.removeOrganizationMember({
        organizationId: ctx.actor.organizationId,
        memberId: ctx.actor.memberId,
      });
    });

  closeUser = this.procedure("closeUser")
    .input(closeUserSchemas.input.close)
    .output(closeUserSchemas.output.closed)
    .requireAuth()
    .loadResource("user", ({ ctx }) => this.repository.user.findById(ctx.actor.userId))
    .access({
      action: "delete",
      entities: ({ state }) => ({
        userId: state.user.id,
      }),
    })
    .handle(async ({ input, state }) => {
      if (input.email !== state.user.email) {
        return this.error("BAD_REQUEST", "Type your email to confirm");
      }
      return this.closeLiveUser(state.user);
    });

  adminCloseUser = this.procedure("adminCloseUser")
    .input(closeUserSchemas.input.id)
    .output(closeUserSchemas.output.closed)
    .requireAuth("admin")
    .handle(async ({ input }) => {
      const user = await this.repository.user.findById(input.id);
      if (user.isErr()) return err(user.error);
      if (!user.value) return this.error("NOT_FOUND", "User not found");
      const closed = await this.closeLiveUser(user.value);
      if (closed.isErr()) return err(closed.error);
      this.userEmit({
        userId: user.value.id,
        resource: "user",
        id: user.value.id,
        change: "updated",
        organizationId: null,
      });
      return closed;
    });

  purgeUser = this.procedure("purgeUser")
    .input(closeUserSchemas.input.id)
    .output(z.object({ id: z.string() }))
    .requireAuth("admin")
    .handle(async ({ input }) => {
      const user = await this.repository.user.findById(input.id);
      if (user.isErr()) return err(user.error);
      if (!user.value) return this.error("NOT_FOUND", "User not found");
      return this.performPurgeUser(user.value);
    });

  async purgeExpired(): ServerResultAsync<{ organizations: number; users: number }> {
    const cutoff = new Date(Date.now() - this.closeAfterDays * 24 * 60 * 60 * 1000);
    const organizations = await this.repository.organization.listClosedOrganizationsBefore(cutoff);
    if (organizations.isErr()) return err(organizations.error);
    const remaining = new Map(
      organizations.value.map((organization) => [organization.id, organization])
    );
    let purgedOrganizations = 0;
    while (remaining.size > 0) {
      let progressed = false;
      for (const organization of [...remaining.values()]) {
        const children = await this.repository.organization.listChildOrganizations(organization.id);
        if (children.isErr()) return err(children.error);
        if (children.value.some((child) => !remaining.has(child.id))) {
          remaining.delete(organization.id);
          continue;
        }
        if (children.value.length > 0) continue;
        const purged = await this.performPurgeOrganization(organization);
        if (purged.isErr()) return err(purged.error);
        remaining.delete(organization.id);
        purgedOrganizations += 1;
        progressed = true;
      }
      if (!progressed) break;
    }
    const users = await this.repository.user.listClosedUsersBefore(cutoff);
    if (users.isErr()) return err(users.error);
    let purgedUsers = 0;
    for (const user of users.value) {
      const owned = await this.repository.organization.listOwnedOrganizations(user.id);
      if (owned.isErr()) return err(owned.error);
      if (owned.value.length > 0) continue;
      const purged = await this.performPurgeUser(user);
      if (purged.isErr()) return err(purged.error);
      purgedUsers += 1;
    }
    return ok({ organizations: purgedOrganizations, users: purgedUsers });
  }

  restoreUser = this.procedure("restoreUser")
    .input(closeUserSchemas.input.id)
    .output(z.object({ id: z.string(), closedAt: z.date().nullable() }))
    .requireAuth("admin")
    .handle(async ({ input }) => {
      const user = await this.repository.user.findById(input.id);
      if (user.isErr()) return err(user.error);
      if (!user.value) return this.error("NOT_FOUND", "User not found");
      if (!user.value.closedAt) {
        return this.error("BAD_REQUEST", "This User is not Closed");
      }
      const prepared = await this.prepareUserLifecycle("beforeRestore", input.id);
      if (prepared.isErr()) return err(prepared.error);
      const updated = await this.repository.user.update({ id: input.id, closedAt: null });
      if (updated.isErr()) return err(updated.error);
      this.userEmit({
        userId: input.id,
        resource: "user",
        id: input.id,
        change: "updated",
        organizationId: null,
      });
      return ok({ id: input.id, closedAt: null });
    });

  // #endregion Invitations

  // #region Account Claims
  // * =============================================================================
  // * SECTION: Account Claims
  // * =============================================================================

  listAccountClaimMagicLinks = this.procedure("listAccountClaimMagicLinks")
    .input(accountClaimMagicLinkSchemas.input.listLinks)
    .output(accountClaimMagicLinkSchemas.output.single.array())
    .requireAuth("admin")
    .handle(async ({ input }) => {
      return this.repository.accountClaim.listAccountClaimMagicLinks(input);
    });

  // #endregion Account Claims

  userEmit(input: AuthUserServerEventInput): void {
    const envelope = this.parseServerEventEnvelope(input);
    if (!envelope) return;
    this.serverEvents.emit({ userId: input.userId, payload: envelope });
  }

  batchUserEmit(input: AuthBatchUserServerEventInput): void {
    const envelope = this.parseServerEventEnvelope(input);
    if (!envelope) return;
    this.serverEvents.batchEmit({ userIds: input.userIds, payload: envelope });
  }

  async organizationEmit(input: AuthOrganizationServerEventInput): Promise<void> {
    try {
      const members = await this.repository.organization.listOrganizationMembers(
        input.organizationId
      );
      if (members.isErr()) {
        this.logger.error(
          { err: members.error, organizationId: input.organizationId },
          "Server event organization emit listing failed"
        );
        return;
      }
      const userIds = members.value
        .map((member) => member.userId)
        .filter((userId): userId is string => typeof userId === "string" && userId.length > 0);
      if (userIds.length === 0) {
        this.logger.error(
          { organizationId: input.organizationId },
          "Server event organization emit has no Members"
        );
        return;
      }
      this.batchUserEmit({
        userIds,
        resource: input.resource,
        id: input.id,
        change: input.change,
        organizationId: input.organizationId,
        snapshot: input.snapshot,
      });
    } catch (err: unknown) {
      this.logger.error(
        { err, organizationId: input.organizationId },
        "Server event organization emit listing failed"
      );
    }
  }

  emitServerEvent(input: AuthEmitServerEventInput): void {
    if (input.organizationId !== null) {
      this.organizationEmit({
        organizationId: input.organizationId,
        resource: input.resource,
        id: input.id,
        change: input.change,
        snapshot: input.snapshot,
      });
      return;
    }
    this.userEmit({
      userId: input.userId,
      resource: input.resource,
      id: input.id,
      change: input.change,
      organizationId: null,
      snapshot: input.snapshot,
    });
  }

  private parseServerEventEnvelope(
    input: AuthServerEventFields & { organizationId: string | null }
  ): ServerEventEnvelope | undefined {
    const parsed = serverEventEnvelopeSchema.safeParse({
      resource: input.resource,
      id: input.id,
      change: input.change,
      organizationId: input.organizationId,
      snapshot: input.snapshot,
    });
    if (!parsed.success) {
      this.logger.error({ issues: parsed.error.issues }, "Dropped invalid Server event emit");
      return undefined;
    }
    return parsed.data;
  }
}
