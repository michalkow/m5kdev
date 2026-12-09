import type { PublicExperience } from "@m5kdev/commons/modules/app/experience.schema";
import { unknownCapabilities } from "@m5kdev/commons/modules/billing/billing.entitlements";
import {
  type ActiveSubscription,
  type AdminAccessEvaluation,
  adminProductAccessSchema,
  applyAdminCouponInputSchema,
  type BillingCoupon,
  type BillingSchema,
  billingAdminListInputSchema,
  billingAdminListOutputSchema,
  billingCouponListOutputSchema,
  type CreateAdminSubscriptionInput,
  cancelAdminSubscriptionInputSchema,
  createAdminSubscriptionInputSchema,
  type EntitlementDecision,
  type EntitlementSnapshot,
  type ExperienceAccess,
  type OrganizationAccess,
  organizationAccessSchema,
  organizationIdInputSchema,
  setAdminAllowCardlessTrialInputSchema,
  setAdminBillingExemptInputSchema,
  setAdminTestPlanInputSchema,
  setOrganizationCurrencyInputSchema,
  testPlanSchema,
} from "@m5kdev/commons/modules/billing/billing.schema";
import {
  capabilitiesOfPlan,
  capabilitiesOfProduct,
  catalogCurrencyKeys,
  findDefaultTrialPrice,
  findPriceCurrency,
  resolveTrialDays,
} from "@m5kdev/commons/modules/billing/billing.utils";
import type { InferSelectModel } from "drizzle-orm";
import { err, ok } from "neverthrow";
import type Stripe from "stripe";
import { z } from "zod";
import { ExperienceContextError } from "../../experience";
import { posthogCapture } from "../../utils/posthog";
import type { OrganizationContext } from "../../utils/trpc";
import type * as authTables from "../auth/auth.db";
import { resolveOrganizationCurrency } from "../auth/auth.utils";
import type { AuthenticatedActor } from "../base/base.actor";
import type { ServerResult, ServerResultAsync } from "../base/base.dto";
import type { ResourceGrant } from "../base/base.grants";
import { BasePermissionService, type ServiceProcedureContext } from "../base/base.service";
import type { EmailService } from "../email/email.service";
import {
  type BillingBrowserContext,
  type BillingPresentation,
  type CheckoutFlow,
  type CheckoutPresentation,
  checkoutCompletionInputSchema,
  checkoutNonceKey,
  checkoutStartInputSchema,
  checkoutVersionKey,
  createCheckoutReturnUrls,
  verifyCheckoutReturn,
} from "./billing.checkout";
import {
  type BrowserPortalPresentation,
  createPortalReturnUrl,
  type PortalPresentation,
  portalReturnInputSchema,
  portalStartInputSchema,
  verifyPortalReturn,
} from "./billing.portal";
import type { BillingRepository, OrganizationAccessInputs } from "./billing.repository";

const TRIAL_ENDING_TEMPLATE_KEY = "trialEnding";
const TRIAL_PRICE_ID_METADATA_KEY = "trialPriceId";
const TRIAL_START_FALLBACK_DAYS = 7;
const NO_PAYMENT_METHOD_MESSAGE =
  "The Customer has no payment method: pick a Trial or a 100% Coupon";
const CARDLESS_TRIAL_CARD_ON_ONLY_MESSAGE =
  "allowCardlessTrial is only when Trial requires a payment method";
const CARDLESS_TRIAL_CONSUMED_MESSAGE =
  "This Organization already used a cardless Trial in this Stripe environment";
const CARDLESS_TRIAL_NO_DAYS_MESSAGE = "Trial has no days for this Organization";

type OwnerMember = InferSelectModel<typeof authTables.members> & { email: string };

function couponOfSubscription({
  subscription,
  coupons,
}: {
  subscription: BillingSchema | null;
  coupons: readonly BillingCoupon[];
}): BillingCoupon | null {
  const couponId = subscription?.discounts?.[0];
  if (!couponId) return null;
  return (
    coupons.find((coupon) => coupon.id === couponId) ?? {
      id: couponId,
      name: null,
      percentOff: null,
      amountOff: null,
      currency: null,
      duration: null,
      durationInMonths: null,
      valid: false,
    }
  );
}

const allowedEvents: Stripe.Event.Type[] = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "customer.subscription.pending_update_applied",
  "customer.subscription.pending_update_expired",
  "customer.subscription.trial_will_end",
  "invoice.paid",
  "invoice.payment_failed",
  "invoice.payment_action_required",
  "invoice.upcoming",
  "invoice.marked_uncollectible",
  "invoice.payment_succeeded",
  "payment_intent.succeeded",
  "payment_intent.payment_failed",
  "payment_intent.canceled",
];

export class BillingService extends BasePermissionService<
  { billing: BillingRepository },
  { email: EmailService }
> {
  private readonly processedTrialWillEndEventIds = new Set<string>();

  constructor(
    repositories: { billing: BillingRepository },
    services: { email: EmailService },
    grants: ResourceGrant[],
    private readonly presentation: BillingPresentation = {}
  ) {
    super(repositories, services, grants);
  }

  override handleUnknownError(error: unknown) {
    if (error instanceof ExperienceContextError)
      return this.error(
        "BAD_REQUEST",
        "This billing link is invalid or expired. Return to the original website and Organization, then reopen Billing.",
        { cause: error }
      ).error;
    return super.handleUnknownError(error);
  }

  private async authorizeBillingBrowser(ctx: BillingBrowserContext) {
    const organizationId = ctx.session?.activeOrganizationId;
    if (
      !organizationId ||
      !ctx.session ||
      (ctx.actor && ctx.actor.organizationId !== organizationId)
    )
      return this.error("FORBIDDEN", "Return to your original Organization and reopen Billing");
    const member = await this.repository.billing.getLiveBillingMember({
      organizationId,
      userId: ctx.user.id,
    });
    if (member.isErr()) return err(member.error);
    if (member.value?.role !== "owner")
      return this.error("FORBIDDEN", "Only the Owner can manage billing");
    return ok({
      organizationId,
      memberId: member.value.id,
      organizationRole: member.value.role,
      userId: ctx.user.id,
      sessionId: ctx.session.id,
      email: ctx.user.email,
      name: ctx.user.name,
    });
  }

  /** Shared commercial authority; flow-specific proof and browser/trial selection stay at the caller. */
  private async authorizeBillingReturn(
    resource: Pick<CheckoutFlow, "organizationId" | "environment" | "customerId">,
    browser: Pick<CheckoutFlow, "memberId" | "userId" | "sessionId"> | undefined,
    ctx: BillingBrowserContext
  ) {
    const authorized = await this.authorizeBillingBrowser(ctx);
    if (authorized.isErr()) return err(authorized.error);
    if (
      authorized.value.organizationId !== resource.organizationId ||
      this.repository.billing.environment !== resource.environment ||
      (browser &&
        (authorized.value.memberId !== browser.memberId ||
          authorized.value.userId !== browser.userId ||
          authorized.value.sessionId !== browser.sessionId))
    )
      throw new ExperienceContextError("Billing return browser context changed");
    const customerId = await this.repository.billing.getOrganizationCustomerId(
      resource.organizationId
    );
    if (customerId.isErr()) return err(customerId.error);
    if (customerId.value !== resource.customerId)
      throw new ExperienceContextError("Billing return Customer changed");
    const customer = await this.repository.billing.getStripeCustomer(resource.customerId);
    if (customer.isErr()) return err(customer.error);
    if (customer.value.deleted)
      throw new ExperienceContextError("Billing return Customer was deleted");
    return authorized;
  }

  readonly startCheckout = this.procedure<unknown, BillingBrowserContext>("startCheckout")
    .input(checkoutStartInputSchema)
    .handle(async ({ input, ctx }) => {
      const registry = this.presentation.registry;
      if (!registry)
        return this.error(
          "INTERNAL_SERVER_ERROR",
          "Browser Billing requires app.urls.web / VITE_APP_URL and app.urls.api / VITE_SERVER_URL"
        );
      const experience = registry.require(ctx.experience);
      if (ctx.req) registry.validateCanonicalApiRequest(experience, ctx.req);
      const destination = registry.destination(experience, input.returnPath ?? "/billing");
      if (registry.strict && !this.presentation.flows)
        return this.error("INTERNAL_SERVER_ERROR", "Billing flow signing is not configured");
      if (!this.presentation.flows && input.returnPath !== undefined)
        return this.error(
          "BAD_REQUEST",
          "Custom billing return paths require flow signing to be configured"
        );
      const authorized = await this.authorizeBillingBrowser(ctx);
      if (authorized.isErr()) return err(authorized.error);
      const session = await this.createCheckoutSession(
        { priceId: input.priceId },
        authorized.value,
        { experience, destination, userId: ctx.user.id, sessionId: authorized.value.sessionId }
      );
      if (session.isErr()) return err(session.error);
      if (!session.value.url)
        return this.error("INTERNAL_SERVER_ERROR", "Checkout did not provide a navigation URL");
      return ok({ url: session.value.url });
    });

  readonly completeCheckout = this.procedure<unknown, BillingBrowserContext>("completeCheckout")
    .input(checkoutCompletionInputSchema)
    .handle(async ({ input, ctx }) => {
      const { kind } = input;
      const registry = this.presentation.registry;
      if (!registry)
        return this.error(
          "INTERNAL_SERVER_ERROR",
          "Browser Billing requires app.urls.web / VITE_APP_URL and app.urls.api / VITE_SERVER_URL"
        );
      const raw =
        input.flow === undefined &&
        input.experienceFlow === undefined &&
        input.checkoutSessionId === undefined;
      if (raw) {
        if (registry.strict || kind !== "success")
          throw new ExperienceContextError("Missing Checkout continuation");
        const experience = registry.defaultExperience;
        const authorized = await this.authorizeBillingBrowser(ctx);
        if (authorized.isErr()) return err(authorized.error);
        const synced = await this.syncOrganizationSubscription(authorized.value.organizationId);
        const url = new URL(registry.destination(experience, "/billing"));
        if (synced.isErr()) url.searchParams.set("error", "SYNC_FAILED");
        return ok({ url: url.href });
      }
      if (!this.presentation.flows)
        throw new ExperienceContextError("Missing Checkout signing configuration");
      const bound = verifyCheckoutReturn(input, kind, this.presentation.flows);
      if (ctx.experience && ctx.experience.id !== bound.experience.id)
        throw new ExperienceContextError("Conflicting Checkout Experience");
      if (ctx.req) registry.validateBoundRequest(bound.experience, ctx.req);
      const flow = bound.flow;
      const authorized = await this.authorizeBillingReturn(flow, flow, ctx);
      if (authorized.isErr()) return err(authorized.error);
      if (kind === "cancel") return ok({ url: bound.destination });
      if (!input.checkoutSessionId) throw new ExperienceContextError("Missing Checkout Session");
      const retrieved = await this.repository.billing.getCheckoutSession(input.checkoutSessionId);
      if (retrieved.isErr())
        return this.error(
          "BAD_REQUEST",
          "This billing link is invalid. Reopen Billing from the original website.",
          { cause: retrieved.error }
        );
      const session = retrieved.value;
      const actualCustomer =
        typeof session.customer === "string" ? session.customer : session.customer?.id;
      // Stripe expires open Sessions; completed Sessions remain authoritative under the proof TTL.
      if (
        session.id !== input.checkoutSessionId ||
        actualCustomer !== flow.customerId ||
        session.livemode !== (flow.environment === "production") ||
        session.status !== "complete" ||
        session.metadata?.[checkoutNonceKey] !== flow.nonce ||
        session.metadata?.[checkoutVersionKey] !== "1"
      )
        throw new ExperienceContextError("Checkout Session does not match continuation");
      const synced = await this.syncStripeData({ customerId: flow.customerId });
      const url = new URL(bound.destination);
      if (synced.isErr()) url.searchParams.set("error", "SYNC_FAILED");
      return ok({ url: url.href });
    });

  readonly startPortal = this.procedure<unknown, BillingBrowserContext>("startPortal")
    .input(portalStartInputSchema)
    .handle(async ({ input, ctx }) => {
      const registry = this.presentation.registry;
      if (!registry)
        return this.error(
          "INTERNAL_SERVER_ERROR",
          "Browser Billing requires app.urls.web / VITE_APP_URL and app.urls.api / VITE_SERVER_URL"
        );
      const experience = registry.require(ctx.experience);
      if (ctx.req) registry.validateCanonicalApiRequest(experience, ctx.req);
      const destination = registry.destination(experience, input.returnPath ?? "/billing");
      if (registry.strict && !this.presentation.flows)
        return this.error("INTERNAL_SERVER_ERROR", "Billing flow signing is not configured");
      if (!this.presentation.flows && input.returnPath !== undefined)
        return this.error(
          "BAD_REQUEST",
          "Custom billing return paths require flow signing to be configured"
        );
      const authorized = await this.authorizeBillingBrowser(ctx);
      if (authorized.isErr()) return err(authorized.error);
      const portal = await this.createBillingPortalSession(authorized.value, {
        experience,
        destination,
        source: {
          kind: "browser",
          userId: ctx.user.id,
          sessionId: authorized.value.sessionId,
          memberId: authorized.value.memberId,
        },
      });
      if (portal.isErr()) return err(portal.error);
      return ok({ url: portal.value.url });
    });

  readonly completePortal = this.procedure<unknown, BillingBrowserContext>("completePortal")
    .input(portalReturnInputSchema)
    .handle(async ({ input, ctx }) => {
      const registry = this.presentation.registry;
      if (!registry || !this.presentation.flows)
        throw new ExperienceContextError("Missing Portal signing configuration");
      const bound = verifyPortalReturn(input, this.presentation.flows);
      if (ctx.experience && ctx.experience.id !== bound.experience.id)
        throw new ExperienceContextError("Conflicting Portal Experience");
      if (ctx.req) registry.validateBoundRequest(bound.experience, ctx.req);
      const flow = bound.flow;
      const browser = flow.source.kind === "browser" ? flow.source : undefined;
      const authorized = await this.authorizeBillingReturn(flow, browser, ctx);
      if (authorized.isErr()) return err(authorized.error);
      const synced = await this.syncStripeData({ customerId: flow.customerId });
      const url = new URL(bound.destination);
      if (synced.isErr()) url.searchParams.set("error", "SYNC_FAILED");
      return ok({ url: url.href });
    });

  async createOrganizationCustomer({
    organizationId,
    memberId,
    email,
    name,
    metadata,
  }: {
    organizationId: string;
    memberId: string;
    email: string;
    name?: string;
    metadata?: Record<string, string>;
  }): ServerResultAsync<Stripe.Customer> {
    const existingCustomerId =
      await this.repository.billing.getOrganizationCustomerId(organizationId);
    if (existingCustomerId.isErr()) return err(existingCustomerId.error);
    if (existingCustomerId.value) {
      const customer = await this.repository.billing.getStripeCustomer(existingCustomerId.value);
      if (customer.isErr()) return err(customer.error);
      if (!customer.value.deleted) return ok(customer.value);
    }

    const created = await this.repository.billing.createCustomer({
      email,
      name,
      organizationId,
      memberId,
      metadata,
    });
    if (created.isErr()) return err(created.error);

    const updated = await this.repository.billing.updateOrganizationCustomerId({
      organizationId,
      customerId: created.value.id,
    });
    if (updated.isErr()) return err(updated.error);
    return ok(created.value);
  }

  catalogCurrencies(): { defaultCurrency: string; currencies: string[] } {
    return {
      defaultCurrency: this.repository.billing.defaultCurrency,
      currencies: catalogCurrencyKeys(this.repository.billing.plans),
    };
  }

  trialPriceCurrency(priceId: string): string | undefined {
    const plan = this.repository.billing.getPlanByPriceId(priceId);
    const currency = plan ? findPriceCurrency(plan, priceId) : undefined;
    if (!currency || !this.repository.billing.priceBelongsToTrialPlan(priceId, currency)) {
      return undefined;
    }
    return currency;
  }

  async createOrganizationHook({
    organizationId,
    memberId,
    email,
    name,
    trialPriceId: requestedTrialPriceId,
  }: {
    organizationId: string;
    memberId: string;
    email: string;
    name?: string;
    trialPriceId?: string | null;
  }): ServerResultAsync<boolean> {
    const organization = await this.repository.billing.getOrganizationById(organizationId);
    if (organization.isErr()) return ok(false);
    const currency = organization.value?.currency ?? this.repository.billing.defaultCurrency;

    let pickedTrialPriceId: string | undefined;
    if (requestedTrialPriceId) {
      if (this.repository.billing.priceBelongsToTrialPlan(requestedTrialPriceId, currency)) {
        pickedTrialPriceId = requestedTrialPriceId;
      } else {
        this.logger.info(
          { organizationId, currency, trialPriceId: requestedTrialPriceId },
          "Ignoring a sign-up Price that is not on the Trial Plan for Organization currency"
        );
      }
    }

    const stripeCustomer = await this.createOrganizationCustomer({
      organizationId,
      memberId,
      email,
      name,
      metadata: pickedTrialPriceId
        ? { [TRIAL_PRICE_ID_METADATA_KEY]: pickedTrialPriceId }
        : undefined,
    });
    if (stripeCustomer.isErr()) {
      this.logger.warn(
        { err: stripeCustomer.error, organizationId },
        "Stripe Customer create failed; Organization remains without a Subscription"
      );
      return ok(false);
    }

    if (!this.repository.billing.trialRequiresPaymentMethod) {
      const trialPlan = this.repository.billing.trialPlanFor(currency);
      const trialPriceId =
        pickedTrialPriceId ?? this.repository.billing.defaultTrialPriceId(currency);
      if (trialPlan && !trialPriceId) return ok(false);

      if (trialPlan && trialPriceId) {
        const trialDays = resolveTrialDays({
          plan: trialPlan,
          priceId: trialPriceId,
          fallbackDays: TRIAL_START_FALLBACK_DAYS,
        });
        if (trialDays != null) {
          const existingSubscription =
            await this.repository.billing.getLatestSubscription(organizationId);
          if (existingSubscription.isErr()) return ok(false);
          if (!existingSubscription.value) {
            const subscription = await this.repository.billing.createTrialSubscription({
              customerId: stripeCustomer.value.id,
              organizationId,
              memberId,
              priceId: trialPriceId,
              currency,
              trialDays,
            });
            if (subscription.isErr()) {
              this.logger.warn(
                { err: subscription.error, organizationId },
                "Stripe Trial create failed; Organization remains without a Subscription"
              );
              return ok(false);
            }
          }
          const syncResult = await this.syncStripeData({
            customerId: stripeCustomer.value.id,
            memberId,
          });
          if (syncResult.isErr()) return ok(false);
        }
      }
    }

    return ok(true);
  }

  async evaluate(
    actor: AuthenticatedActor,
    capability: string,
    experience?: PublicExperience
  ): ServerResultAsync<EntitlementDecision> {
    const snapshot = await this.deriveEntitlements(actor, experience);
    if (snapshot.isErr()) return err(snapshot.error);
    const decision = snapshot.value.capabilities[capability];
    if (!decision) {
      return this.error("BAD_REQUEST", `Unknown Capability ${capability}`, {
        context: { kind: "entitlement", capabilities: [capability] },
      });
    }
    return ok(decision);
  }

  async requireAll(
    actor: AuthenticatedActor,
    capabilities: readonly string[],
    experience?: PublicExperience
  ): ServerResultAsync<true> {
    const snapshot = await this.deriveEntitlements(actor, experience);
    if (snapshot.isErr()) return err(snapshot.error);
    const unknown = unknownCapabilities(snapshot.value.capabilities, capabilities);
    if (unknown.length > 0) {
      return this.error("BAD_REQUEST", `Unknown Capability ${unknown[0]}`, {
        context: { kind: "entitlement", capabilities: unknown },
      });
    }
    const missing = capabilities.filter(
      (capability) => snapshot.value.capabilities[capability]?.allowed !== true
    );
    if (missing.length === 0) return ok(true);
    const reason = snapshot.value.capabilities[missing[0] ?? ""]?.reason ?? "missing_capability";
    return this.error("FORBIDDEN", "Entitlement denied", {
      context: { kind: "entitlement", capabilities: missing, reason },
    });
  }

  async snapshot(ctx: OrganizationContext): ServerResultAsync<EntitlementSnapshot> {
    const organizationId = ctx.actor.organizationId;
    if (!organizationId) return this.error("FORBIDDEN", "Organization is required");
    const readGuard = this.accessGuard(ctx.actor, "read", { organizationId });
    if (readGuard.isErr()) return err(readGuard.error);
    return this.deriveEntitlements(ctx.actor, ctx.experience);
  }

  private async deriveEntitlements(
    actor: AuthenticatedActor,
    experience?: PublicExperience
  ): ServerResultAsync<EntitlementSnapshot> {
    const organizationId = actor.organizationId;
    if (!organizationId) return this.error("FORBIDDEN", "Organization is required");

    const access = await this.resolveOrganizationAccess(organizationId);
    if (access.isErr()) return err(access.error);
    const supported = this.productCapabilities(experience);
    const scoped = this.scopeOrganizationAccess(access.value, experience, supported);
    const allowed = new Set(scoped.allowedCapabilities);
    const capabilities = Object.fromEntries(
      Object.keys(this.repository.billing.entitlements?.capabilities ?? {}).map((capability) => {
        const isAllowed = allowed.has(capability);
        return [
          capability,
          {
            capability,
            allowed: isAllowed,
            reason: isAllowed
              ? ("allowed" as const)
              : supported && !supported.has(capability)
                ? ("unsupported_product" as const)
                : access.value.hasAccess
                  ? ("missing_capability" as const)
                  : ("no_subscription" as const),
          },
        ];
      })
    );
    return ok({
      organizationId,
      ...(scoped.experienceId ? { experienceId: scoped.experienceId } : {}),
      allowed: [...allowed],
      capabilities,
    });
  }

  getOrganizationAccess = this.procedure<
    undefined,
    Pick<ServiceProcedureContext, "actor" | "experience" | "memberships">
  >("getOrganizationAccess")
    .output(organizationAccessSchema)
    .requireAuth("organization")
    .access({
      action: "read",
      entities: ({ ctx }) => ({ organizationId: ctx.actor.organizationId }),
    })
    .handle(async ({ ctx }) => {
      const access = await this.resolveOrganizationAccess(ctx.actor.organizationId);
      if (access.isErr()) return err(access.error);
      return ok(
        this.scopeOrganizationAccess(
          access.value,
          ctx.experience,
          this.productCapabilities(ctx.experience)
        )
      );
    });

  private productCapabilities(experience?: PublicExperience): Set<string> | undefined {
    const supported = capabilitiesOfProduct({
      product: experience?.product,
      productBundles: this.repository.billing.productBundles,
      entitlements: this.repository.billing.entitlements,
    });
    return supported === undefined ? undefined : new Set(supported);
  }

  private scopeOrganizationAccess(
    access: OrganizationAccess,
    experience: PublicExperience | undefined,
    supported: ReadonlySet<string> | undefined
  ): OrganizationAccess {
    if (supported === undefined || !experience) return access;
    const allowedCapabilities = access.allowedCapabilities.filter((key) => supported.has(key));
    return {
      ...access,
      experienceId: experience.id,
      allowedCapabilities,
      hasAccess: access.hasAccess && allowedCapabilities.length > 0,
    };
  }

  private async loadOrganizationAccessInputs(
    organizationId: string
  ): ServerResultAsync<OrganizationAccessInputs> {
    const organization = await this.repository.billing.getOrganizationById(organizationId);
    if (organization.isErr()) return err(organization.error);
    if (!organization.value) return this.error("NOT_FOUND", "Organization not found");
    const assignment = await this.repository.billing.getTestPlanAssignment(organizationId);
    if (assignment.isErr()) return err(assignment.error);
    const subscription = await this.repository.billing.getAccessibleSubscription(organizationId);
    if (subscription.isErr()) return err(subscription.error);
    return ok({
      organization: organization.value,
      testPlanName: assignment.value?.testPlanName ?? null,
      subscription: subscription.value,
    });
  }

  private async resolveOrganizationAccess(
    organizationId: string
  ): ServerResultAsync<OrganizationAccess> {
    const inputs = await this.loadOrganizationAccessInputs(organizationId);
    if (inputs.isErr()) return err(inputs.error);
    return this.resolveLoadedOrganizationAccess(inputs.value);
  }

  private resolveLoadedOrganizationAccess({
    organization,
    testPlanName,
    subscription,
  }: OrganizationAccessInputs): ServerResult<OrganizationAccess> {
    const organizationId = organization.id;
    const environment = this.repository.billing.environment;
    const entitlements = this.repository.billing.entitlements;
    if (testPlanName !== null) {
      const plan = this.repository.billing.testPlans.find(
        (candidate) => candidate.name === testPlanName
      );
      if (!plan)
        return this.error("BAD_REQUEST", "The assigned Test plan is not configured", {
          context: { kind: "test_plan", planName: testPlanName },
        });
      return ok({
        organizationId,
        environment,
        source: { kind: "test_plan", planName: plan.name },
        hasAccess: true,
        bundles: [...plan.bundles],
        allowedCapabilities: capabilitiesOfPlan({ plan, entitlements }),
      });
    }
    // Deprecated compatibility only. Delete after every app migrates; docs/agents/test-plan-migration.md.
    if (organization.billingExempt) {
      return ok({
        organizationId,
        environment,
        source: { kind: "legacy_exemption" },
        hasAccess: true,
        bundles: [],
        allowedCapabilities: Object.keys(entitlements?.capabilities ?? {}),
      });
    }
    if (!subscription)
      return ok({
        organizationId,
        environment,
        source: { kind: "none" },
        hasAccess: false,
        bundles: [],
        allowedCapabilities: [],
      });
    const planName = subscription.plan;
    const plan = this.repository.billing.plans.find((candidate) => candidate.name === planName);
    return ok({
      organizationId,
      environment,
      source: { kind: "subscription", planName: subscription.plan },
      hasAccess: true,
      bundles: [...(plan?.bundles ?? [])],
      allowedCapabilities: capabilitiesOfPlan({ plan, entitlements }),
    });
  }

  async getActiveSubscription(
    ctx: OrganizationContext
  ): ServerResultAsync<ActiveSubscription | null> {
    const organizationId = ctx.actor.organizationId;
    if (!organizationId) return this.error("FORBIDDEN", "Organization is required");

    const readGuard = this.accessGuard(ctx.actor, "read", { organizationId });
    if (readGuard.isErr()) return err(readGuard.error);

    const subscription = await this.repository.billing.getAccessibleSubscription(organizationId);
    if (subscription.isErr()) return err(subscription.error);
    if (!subscription.value) return ok(null);

    const ownerMustAddPaymentMethod = await this.ownerMustAddPaymentMethod({
      organizationId,
      organizationRole: ctx.actor.organizationRole,
      subscription: subscription.value,
    });
    if (ownerMustAddPaymentMethod.isErr()) return err(ownerMustAddPaymentMethod.error);
    return ok({
      ...subscription.value,
      ownerMustAddPaymentMethod: ownerMustAddPaymentMethod.value,
    });
  }

  async getTrialPriceId(ctx: OrganizationContext): ServerResultAsync<string | null> {
    const organizationId = ctx.actor.organizationId;
    if (!organizationId) return this.error("FORBIDDEN", "Organization is required");

    const readGuard = this.accessGuard(ctx.actor, "read", { organizationId });
    if (readGuard.isErr()) return err(readGuard.error);

    const organization = await this.repository.billing.getOrganizationById(organizationId);
    if (organization.isErr()) return err(organization.error);
    if (!organization.value) return this.error("NOT_FOUND", "Organization not found");
    const customerId = this.repository.billing.customerIdOf(organization.value);
    if (!customerId) return ok(null);

    const customer = await this.repository.billing.getStripeCustomer(customerId);
    if (customer.isErr()) return err(customer.error);
    if (customer.value.deleted) return ok(null);
    const currency = organization.value.currency ?? this.repository.billing.defaultCurrency;
    return ok(this.pickedTrialPriceId({ customer: customer.value, currency }) ?? null);
  }

  async listInvoices(ctx: OrganizationContext): ServerResultAsync<Stripe.Invoice[]> {
    const organizationId = ctx.actor.organizationId;
    if (!organizationId) return this.error("FORBIDDEN", "Organization is required");

    const readGuard = this.accessGuard(ctx.actor, "read", { organizationId });
    if (readGuard.isErr()) return err(readGuard.error);

    const customerId = await this.repository.billing.getOrganizationCustomerId(organizationId);
    if (customerId.isErr()) return err(customerId.error);
    if (!customerId.value) {
      return this.error("INTERNAL_SERVER_ERROR", "Organization has no stripe customer id");
    }
    return this.repository.billing.listInvoices(customerId.value);
  }

  async createCheckoutSession(
    { priceId }: { priceId: string },
    {
      organizationId,
      memberId,
      organizationRole,
      email,
      name,
    }: {
      organizationId: string;
      memberId: string;
      organizationRole: string;
      email: string;
      name?: string;
    },
    presentationInput?: CheckoutPresentation
  ): ServerResultAsync<Stripe.Checkout.Session> {
    return this.throwableAsync(async () => {
      let presentation = presentationInput;
      const registry = this.presentation.registry;
      if (registry?.strict && !presentation)
        throw new ExperienceContextError("Checkout Experience is required");
      if (registry?.strict && !this.presentation.flows)
        return this.error("INTERNAL_SERVER_ERROR", "Billing flow signing is not configured");
      if (presentation) {
        if (!registry) throw new ExperienceContextError("Checkout registry is not configured");
        const experience = registry.require(presentation.experience);
        presentation = {
          ...presentation,
          experience,
          destination: registry.destination(experience, presentation.destination),
        };
      }

      if (this.presentation.resolveCheckoutSessionCreate && !presentation)
        return this.error(
          "INTERNAL_SERVER_ERROR",
          "Contextual Checkout requires explicit browser presentation context"
        );
      if (organizationRole !== "owner")
        return this.error("FORBIDDEN", "Only the Owner can checkout");

      const live = await this.repository.billing.getLiveBillingMember({
        organizationId,
        memberId,
        userId: presentation?.userId,
      });
      if (live.isErr()) return err(live.error);
      if (live.value?.role !== "owner")
        return this.error("FORBIDDEN", "Only the current Owner can checkout");
      const organization = await this.repository.billing.getOrganizationById(organizationId);
      if (organization.isErr()) return err(organization.error);
      const currency = organization.value?.currency ?? this.repository.billing.defaultCurrency;
      const trialPlan = this.repository.billing.trialPlanFor(currency);
      let checkoutPriceId = priceId;
      let trialDays: number | undefined;
      let collectPaymentMethod = false;
      let usePickedTrialPrice = false;

      if (this.repository.billing.trialRequiresPaymentMethod && trialPlan) {
        const defaultPriceId = this.repository.billing.defaultTrialPriceId(currency);
        if (defaultPriceId) {
          checkoutPriceId = defaultPriceId;
          usePickedTrialPrice = true;
        } else if (!this.repository.billing.priceBelongsToTrialPlan(priceId, currency)) {
          return this.error("NOT_FOUND", "Price not found for this Trial Plan");
        }
        collectPaymentMethod = true;
      }

      if (!this.repository.billing.priceBelongsToCurrency(checkoutPriceId, currency)) {
        return this.error("NOT_FOUND", "Price not found for Organization currency");
      }

      const open = await this.repository.billing.getOpenSubscription(organizationId);
      if (open.isErr()) return err(open.error);
      if (open.value) {
        return this.error("CONFLICT", "Organization already has a Subscription");
      }

      const stripeCustomer = await this.createOrganizationCustomer({
        organizationId,
        memberId,
        email,
        name,
      });
      if (stripeCustomer.isErr()) return err(stripeCustomer.error);
      if (usePickedTrialPrice) {
        checkoutPriceId =
          this.pickedTrialPriceId({ customer: stripeCustomer.value, currency }) ?? checkoutPriceId;
      }

      if (collectPaymentMethod && trialPlan) {
        trialDays = resolveTrialDays({
          plan: trialPlan,
          priceId: checkoutPriceId,
          fallbackDays: TRIAL_START_FALLBACK_DAYS,
        });
      }

      const stripeSubscriptions = await this.repository.billing.listStripeSubscriptions(
        stripeCustomer.value.id
      );
      if (stripeSubscriptions.isErr()) return err(stripeSubscriptions.error);
      const openOnStripe = stripeSubscriptions.value.some((subscription) =>
        ["active", "trialing", "past_due", "unpaid", "paused", "incomplete"].includes(
          subscription.status
        )
      );
      if (openOnStripe) {
        return this.error("CONFLICT", "Organization already has a Subscription");
      }

      let quantity = 1;
      if (this.repository.billing.seatBilling) {
        const count = await this.repository.billing.countBillableMembers(organizationId);
        if (count.isErr()) return err(count.error);
        quantity = Math.max(count.value, 1);
      }

      const contextualOverlay = presentation
        ? await this.presentation.resolveCheckoutSessionCreate?.(
            Object.freeze({
              experience: presentation.experience,
              environment: this.repository.billing.environment,
              organization: Object.freeze({
                id: organizationId,
                currency,
                locale: organization.value?.locale ?? null,
              }),
              customerId: stripeCustomer.value.id,
              source: Object.freeze({
                kind: "browser" as const,
                userId: presentation.userId,
                sessionId: presentation.sessionId,
                memberId,
              }),
              checkout: Object.freeze({
                priceId: checkoutPriceId,
                quantity,
                trialDays,
                collectPaymentMethod,
              }),
            })
          )
        : undefined;
      const returnUrls =
        presentation && this.presentation.flows
          ? createCheckoutReturnUrls({
              flows: this.presentation.flows,
              presentation,
              organizationId,
              memberId,
              customerId: stripeCustomer.value.id,
              environment: this.repository.billing.environment,
            })
          : undefined;
      return this.repository.billing.createCheckoutSession({
        customerId: stripeCustomer.value.id,
        priceId: checkoutPriceId,
        organizationId,
        memberId,
        quantity,
        trialDays,
        collectPaymentMethod,
        returnUrls,
        correlationMetadata: returnUrls?.metadata,
        contextualOverlay,
      });
    });
  }

  async createBillingPortalSession(
    {
      organizationId,
      memberId,
      organizationRole,
      email,
      name,
    }: {
      organizationId: string;
      memberId: string;
      organizationRole: string;
      email: string;
      name?: string;
    },
    presentationInput?: BrowserPortalPresentation
  ): ServerResultAsync<Stripe.BillingPortal.Session> {
    return this.throwableAsync(async () => {
      let presentation = presentationInput;
      const registry = this.presentation.registry;
      if (registry?.strict && !presentation)
        throw new ExperienceContextError("Portal Experience is required");
      if (registry?.strict && !this.presentation.flows)
        return this.error("INTERNAL_SERVER_ERROR", "Billing flow signing is not configured");
      if (presentation) {
        if (!registry) throw new ExperienceContextError("Portal registry is not configured");
        const experience = registry.require(presentation.experience);
        presentation = {
          ...presentation,
          experience,
          destination: registry.destination(experience, presentation.destination),
        };
        if (presentation.source.memberId !== memberId)
          throw new ExperienceContextError("Portal Member changed");
      }
      if (this.presentation.resolveBillingPortalSessionCreate && !presentation)
        return this.error(
          "INTERNAL_SERVER_ERROR",
          "Contextual Portal requires explicit presentation context"
        );
      if (organizationRole !== "owner")
        return this.error("FORBIDDEN", "Only the Owner can open the Billing Portal");
      const live = await this.repository.billing.getLiveBillingMember({
        organizationId,
        memberId,
        userId: presentation?.source.userId,
      });
      if (live.isErr()) return err(live.error);
      if (live.value?.role !== "owner")
        return this.error("FORBIDDEN", "Only the current Owner can open the Billing Portal");
      const organization = await this.repository.billing.getOrganizationById(organizationId);
      if (organization.isErr()) return err(organization.error);
      if (!organization.value) return this.error("NOT_FOUND", "Organization not found");
      const stripeCustomer = await this.createOrganizationCustomer({
        organizationId,
        memberId,
        email,
        name,
      });
      if (stripeCustomer.isErr()) return err(stripeCustomer.error);
      return this.createPresentedPortal({
        organization: organization.value,
        customerId: stripeCustomer.value.id,
        presentation,
      });
    });
  }

  /** Both browser and verified event producers supply their own authoritative source. */
  private async createPresentedPortal({
    organization,
    customerId,
    presentation,
  }: {
    organization: InferSelectModel<typeof authTables.organizations>;
    customerId: string;
    presentation?: PortalPresentation;
  }): ServerResultAsync<Stripe.BillingPortal.Session> {
    return this.throwableAsync(async () => {
      const contextualOverlay = presentation
        ? await this.presentation.resolveBillingPortalSessionCreate?.(
            Object.freeze({
              experience: presentation.experience,
              environment: this.repository.billing.environment,
              organization: Object.freeze({
                id: organization.id,
                currency: organization.currency ?? this.repository.billing.defaultCurrency,
                locale: organization.locale,
              }),
              customerId,
              source: Object.freeze({ ...presentation.source }),
            })
          )
        : undefined;
      const returnUrl =
        presentation && this.presentation.flows
          ? createPortalReturnUrl({
              flows: this.presentation.flows,
              presentation,
              organizationId: organization.id,
              customerId,
              environment: this.repository.billing.environment,
            })
          : undefined;
      return this.repository.billing.createBillingPortalSession(customerId, {
        returnUrl,
        contextualOverlay,
      });
    });
  }

  async adjustBillableSeats({
    organizationId,
    role,
    delta,
  }: {
    organizationId: string;
    role: string;
    delta: 1 | -1;
  }): ServerResultAsync<boolean> {
    if (!this.repository.billing.seatBilling) return ok(false);
    if (!this.repository.billing.isBillableRole(role)) return ok(false);

    const inputs = await this.loadOrganizationAccessInputs(organizationId);
    if (inputs.isErr()) return err(inputs.error);
    // Legacy Seat exemption is independent of the effective access source; see docs/agents/test-plan-migration.md.
    if (inputs.value.organization.billingExempt) return ok(false);
    const subscription = inputs.value.subscription;
    if (!subscription?.stripeSubscriptionId) return ok(false);

    const current = await this.repository.billing.countBillableMembers(organizationId);
    if (current.isErr()) return err(current.error);
    const target = current.value + delta;

    // Test plans can waive admission restrictions without freezing real Subscription maintenance.
    if (delta > 0) {
      const testPlanWaivesAdmission = this.repository.billing.testPlans.some(
        (plan) => plan.name === inputs.value.testPlanName
      );
      // A stale catalog reference grants no waiver; product access still fails closed separately.
      if (!testPlanWaivesAdmission) {
        if (subscription.status === "past_due")
          return this.error("FORBIDDEN", "Cannot add billed Memberships while past_due");
        if (subscription.status === "trialing") {
          const cap = this.repository.billing.trialSeatCap(subscription.plan);
          if (cap != null && target > cap) return this.error("FORBIDDEN", "Trial seat cap reached");
        }
      }
    }
    if (subscription.status === "trialing") return ok(true);

    const stripeSubscriptions = await this.repository.billing.listStripeSubscriptions(
      subscription.stripeCustomerId ?? ""
    );
    if (stripeSubscriptions.isErr()) return err(stripeSubscriptions.error);
    const [stripeSubscription] = stripeSubscriptions.value;
    const item = stripeSubscription?.items.data[0];
    if (!stripeSubscription || !item) {
      return this.error("NOT_FOUND", "Subscription item not found");
    }

    const updated = await this.repository.billing.updateSubscriptionQuantity({
      subscriptionId: stripeSubscription.id,
      itemId: item.id,
      quantity: Math.max(target, 1),
    });
    if (updated.isErr()) return err(updated.error);

    const synced = await this.syncStripeData({
      customerId: subscription.stripeCustomerId ?? "",
    });
    if (synced.isErr()) return err(synced.error);
    return ok(true);
  }

  async adjustBillableSeatsForRoleChange({
    organizationId,
    fromRole,
    toRole,
  }: {
    organizationId: string;
    fromRole: string;
    toRole: string;
  }): ServerResultAsync<boolean> {
    if (!this.repository.billing.seatBilling) return ok(false);
    const fromBillable = this.repository.billing.isBillableRole(fromRole);
    const toBillable = this.repository.billing.isBillableRole(toRole);
    if (fromBillable === toBillable) return ok(false);
    return this.adjustBillableSeats({
      organizationId,
      role: toBillable ? toRole : fromRole,
      delta: toBillable ? 1 : -1,
    });
  }

  async cancelOrganizationSubscription({
    organizationId,
  }: {
    organizationId: string;
  }): ServerResultAsync<boolean> {
    const latest = await this.repository.billing.getLatestSubscription(organizationId);
    if (latest.isErr()) return err(latest.error);
    if (!latest.value?.stripeSubscriptionId) return ok(false);
    if (latest.value.status === "canceled") return ok(false);

    const canceled = await this.repository.billing.cancelStripeSubscription(
      latest.value.stripeSubscriptionId
    );
    if (canceled.isErr()) return err(canceled.error);
    if (latest.value.stripeCustomerId) {
      const synced = await this.syncStripeData({ customerId: latest.value.stripeCustomerId });
      if (synced.isErr()) return err(synced.error);
    }
    return ok(true);
  }

  private evaluateAdminAccess(
    inputs: OrganizationAccessInputs
  ): ServerResult<AdminAccessEvaluation> {
    const result = this.resolveLoadedOrganizationAccess(inputs);
    if (result.isOk()) return ok({ state: "ready", value: result.value });
    // Only the expected catalog-reference failure becomes a recoverable admin diagnostic.
    if (
      result.error.code === "BAD_REQUEST" &&
      result.error.context?.kind === "test_plan" &&
      inputs.testPlanName !== null
    )
      return ok({
        state: "error",
        reason: "unknown_test_plan",
        testPlanName: inputs.testPlanName,
      });
    return err(result.error);
  }

  private experienceAccess(
    experience: PublicExperience,
    evaluation: AdminAccessEvaluation
  ): ExperienceAccess {
    const catalogKeys = Object.keys(this.repository.billing.entitlements?.capabilities ?? {});
    const ceiling = this.productCapabilities(experience);
    const supportedCapabilities = ceiling === undefined ? catalogKeys : [...ceiling];
    const base = {
      id: experience.id,
      name: experience.brand.name,
      product: experience.product,
      supportedCapabilities,
    };
    if (evaluation.state === "error")
      return {
        ...base,
        state: "error",
        reason: evaluation.reason,
        allowedCapabilities: [],
        missingCapabilities: supportedCapabilities,
      };
    const rights = new Set(evaluation.value.allowedCapabilities);
    const allowedCapabilities = supportedCapabilities.filter((key) => rights.has(key));
    const missingCapabilities = supportedCapabilities.filter((key) => !rights.has(key));
    const capabilities = { allowedCapabilities, missingCapabilities };
    if (!evaluation.value.hasAccess)
      return { ...base, ...capabilities, state: "unavailable", reason: "no_access" };
    if (ceiling === undefined && catalogKeys.length === 0)
      return { ...base, ...capabilities, state: "available", reason: "unrestricted" };
    if (supportedCapabilities.length === 0)
      return { ...base, ...capabilities, state: "unavailable", reason: "unsupported_product" };
    if (allowedCapabilities.length === 0)
      return { ...base, ...capabilities, state: "unavailable", reason: "no_capabilities" };
    return {
      ...base,
      ...capabilities,
      state: missingCapabilities.length ? "partial" : "available",
      reason: missingCapabilities.length ? "partial_capabilities" : "all_capabilities",
    };
  }

  getAdminProductAccess = this.procedure("getAdminProductAccess")
    .input(organizationIdInputSchema)
    .output(adminProductAccessSchema)
    .requireAuth("admin")
    .access({ action: "read" })
    .handle(async ({ input }) => {
      const inputs = await this.loadOrganizationAccessInputs(input.organizationId);
      if (inputs.isErr()) return err(inputs.error);
      const access = this.evaluateAdminAccess(inputs.value);
      if (access.isErr()) return err(access.error);
      const subscription = await this.repository.billing.getLatestSubscription(
        input.organizationId
      );
      if (subscription.isErr()) return err(subscription.error);
      const registry = this.presentation.registry;
      const experiences = registry
        ? Object.entries(registry.config.definitions)
            .filter(([, definition]) => !definition.disabled)
            .map(([id]) => this.experienceAccess(registry.get(id), access.value))
        : [];
      return ok({
        organizationId: input.organizationId,
        environment: this.repository.billing.environment,
        access: access.value,
        subscription: subscription.value,
        experiences,
      });
    });

  listAdminOrganizationBilling = this.procedure("listAdminOrganizationBilling")
    .input(billingAdminListInputSchema)
    .output(billingAdminListOutputSchema)
    .requireAuth("admin")
    .access({ action: "read" })
    .handle(async ({ input }) => {
      const listed = await this.repository.billing.listOrganizationBilling(input);
      if (listed.isErr()) return err(listed.error);
      const hasCoupons = listed.value.rows.some(
        (row) => (row.subscription?.discounts?.length ?? 0) > 0
      );
      let coupons: BillingCoupon[] = [];
      if (hasCoupons) {
        const listedCoupons = await this.repository.billing.listCoupons();
        if (listedCoupons.isErr()) return err(listedCoupons.error);
        coupons = listedCoupons.value;
      }
      const rows = [];
      for (const { accessInputs, ...row } of listed.value.rows) {
        const access = this.evaluateAdminAccess(accessInputs);
        if (access.isErr()) return err(access.error);
        rows.push({
          ...row,
          access: access.value,
          defaultTrialDays: this.defaultTrialDaysFor(row.currency),
          coupon: couponOfSubscription({ subscription: row.subscription, coupons }),
        });
      }
      return ok({
        environment: this.repository.billing.environment,
        total: listed.value.total,
        rows,
      });
    });

  listAdminTestPlans = this.procedure("listAdminTestPlans")
    .output(z.array(testPlanSchema))
    .requireAuth("admin")
    .access({ action: "read" })
    .handle(async () =>
      ok(this.repository.billing.testPlans.map((plan) => ({ ...plan, bundles: [...plan.bundles] })))
    );

  setAdminTestPlan = this.procedure("setAdminTestPlan")
    .input(setAdminTestPlanInputSchema, true)
    .requireAuth("admin")
    .access({ action: "write" })
    .handle(async ({ input }) => {
      const organization = await this.repository.billing.getOrganizationById(input.organizationId);
      if (organization.isErr()) return err(organization.error);
      if (!organization.value) return this.error("NOT_FOUND", "Organization not found");
      if (
        input.testPlanName !== null &&
        !this.repository.billing.testPlans.some((plan) => plan.name === input.testPlanName)
      ) {
        return this.error("BAD_REQUEST", "Unknown Test plan");
      }
      const saved = await this.repository.billing.setTestPlanAssignment(
        input.organizationId,
        input.testPlanName
      );
      if (saved.isErr()) return err(saved.error);
      return this.resolveOrganizationAccess(input.organizationId);
    });

  listAdminCoupons = this.procedure("listAdminCoupons")
    .output(billingCouponListOutputSchema)
    .requireAuth("admin")
    .access({ action: "read" })
    .handle(async () => {
      const coupons = await this.repository.billing.listCoupons();
      if (coupons.isErr()) return err(coupons.error);
      return ok(coupons.value.filter((coupon) => coupon.valid));
    });

  createAdminCustomer = this.procedure("createAdminCustomer")
    .input(organizationIdInputSchema)
    .requireAuth("admin")
    .access({ action: "write" })
    .handle(async ({ input }) => {
      const owner = await this.requireOwner(input.organizationId);
      if (owner.isErr()) return err(owner.error);
      const customer = await this.createOrganizationCustomer({
        organizationId: input.organizationId,
        memberId: owner.value.id,
        email: owner.value.email,
        name: owner.value.name || undefined,
      });
      if (customer.isErr()) return err(customer.error);
      return ok(true);
    });

  setAdminOrganizationCurrency = this.procedure("setAdminOrganizationCurrency")
    .input(setOrganizationCurrencyInputSchema)
    .requireAuth("admin")
    .access({ action: "write" })
    .handle(async ({ input }) => {
      return this.setOrganizationCurrency(input);
    });

  /** @deprecated Compatibility only; retirement #167 after all apps migrate. See docs/agents/test-plan-migration.md. */
  setAdminBillingExempt = this.procedure("setAdminBillingExempt")
    .input(setAdminBillingExemptInputSchema)
    .requireAuth("admin")
    .access({ action: "write" })
    .handle(async ({ input }) => {
      const organization = await this.repository.billing.getOrganizationById(input.organizationId);
      if (organization.isErr()) return err(organization.error);
      if (!organization.value) return this.error("NOT_FOUND", "Organization not found");
      return this.repository.billing.setBillingExempt(input);
    });

  setAdminAllowCardlessTrial = this.procedure("setAdminAllowCardlessTrial")
    .input(setAdminAllowCardlessTrialInputSchema)
    .requireAuth("admin")
    .access({ action: "write" })
    .handle(async ({ input }) => {
      return this.setAllowCardlessTrialForOrganization(input);
    });

  createAdminSubscription = this.procedure("createAdminSubscription")
    .input(createAdminSubscriptionInputSchema)
    .requireAuth("admin")
    .access({ action: "write" })
    .handle(async ({ input }) => {
      return this.createSubscriptionForOrganization(input);
    });

  applyAdminCoupon = this.procedure("applyAdminCoupon")
    .input(applyAdminCouponInputSchema)
    .requireAuth("admin")
    .access({ action: "write" })
    .handle(async ({ input }) => {
      return this.setSubscriptionCoupon(input);
    });

  removeAdminCoupon = this.procedure("removeAdminCoupon")
    .input(organizationIdInputSchema)
    .requireAuth("admin")
    .access({ action: "write" })
    .handle(async ({ input }) => {
      return this.setSubscriptionCoupon({ organizationId: input.organizationId, couponId: null });
    });

  cancelAdminSubscription = this.procedure("cancelAdminSubscription")
    .input(cancelAdminSubscriptionInputSchema)
    .requireAuth("admin")
    .access({ action: "delete" })
    .handle(async ({ input }) => {
      return this.cancelAdminSubscriptionForOrganization(input);
    });

  async syncOrganizationSubscription(organizationId: string): ServerResultAsync<boolean> {
    const customerId = await this.repository.billing.getOrganizationCustomerId(organizationId);
    if (customerId.isErr()) return err(customerId.error);
    if (!customerId.value) {
      return this.error("NOT_FOUND", "Organization has no stripe customer id");
    }
    return this.syncStripeData({ customerId: customerId.value });
  }

  constructEvent(body: Buffer | string, signature: string): ServerResult<Stripe.Event> {
    if (!process.env.STRIPE_WEBHOOK_SECRET)
      return this.error("INTERNAL_SERVER_ERROR", "Stripe webhook secret is not set");
    return this.repository.billing.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  }

  async syncStripeData({
    customerId,
    eventType,
    memberId,
  }: {
    customerId: string;
    eventType?: string;
    memberId?: string;
  }): ServerResultAsync<boolean> {
    const organization = await this.repository.billing.getOrganizationByCustomerId(customerId);
    if (organization.isErr()) return err(organization.error);
    if (!organization.value) return this.error("NOT_FOUND", "Organization not found");

    if (eventType) {
      posthogCapture({
        distinctId: organization.value.id,
        event: `stripe.${eventType}`,
        properties: {
          customerId,
        },
      });
    }
    return this.repository.billing.syncStripeData({
      customerId,
      organizationId: organization.value.id,
      memberId,
    });
  }

  async processEvent(event: Stripe.Event): ServerResultAsync<boolean> {
    if (!allowedEvents.includes(event.type)) return ok(false);

    const { customer: customerId } = event.data.object as {
      customer: string;
    };

    if (typeof customerId !== "string") {
      return this.error(
        "INTERNAL_SERVER_ERROR",
        `[STRIPE HOOK] Unexpected event structure: customer ID is not a string. Event type: ${event.type}`
      );
    }

    // Stripe delivers account-wide events, including Customers owned by other apps.
    const organization = await this.repository.billing.getOrganizationByCustomerId(customerId);
    if (organization.isErr()) return err(organization.error);
    if (!organization.value) {
      this.logger.debug(
        { eventId: event.id, eventType: event.type, customerId },
        "Ignoring Stripe event for a Customer not linked to this environment"
      );
      return ok(false);
    }

    const result = await this.syncStripeData({ customerId, eventType: event.type });
    if (result.isErr()) return err(result.error);

    if (event.type === "customer.subscription.trial_will_end") {
      const trialEnding = await this.sendTrialEndingWarning({
        customerId,
        eventId: event.id,
        subscription: event.data.object as Stripe.Subscription,
      });
      if (trialEnding.isErr()) return err(trialEnding.error);
    }

    if (event.type === "customer.subscription.updated") {
      const data = event.data as Stripe.CustomerSubscriptionUpdatedEvent.Data;
      const snapped = await this.snapQuantityAfterTrialConvert(data);
      if (snapped.isErr()) return err(snapped.error);
    }

    return ok(true);
  }

  private async requireOwner(organizationId: string): ServerResultAsync<OwnerMember> {
    const organization = await this.repository.billing.getOrganizationById(organizationId);
    if (organization.isErr()) return err(organization.error);
    if (!organization.value) return this.error("NOT_FOUND", "Organization not found");

    const owner = await this.repository.billing.getOwnerMember(organizationId);
    if (owner.isErr()) return err(owner.error);
    if (!owner.value?.email) return this.error("NOT_FOUND", "Organization Owner not found");
    return ok({ ...owner.value, email: owner.value.email });
  }

  private async setAllowCardlessTrialForOrganization({
    organizationId,
    allowCardlessTrial,
  }: {
    organizationId: string;
    allowCardlessTrial: boolean;
  }): ServerResultAsync<boolean> {
    const organization = await this.repository.billing.getOrganizationById(organizationId);
    if (organization.isErr()) return err(organization.error);
    if (!organization.value) return this.error("NOT_FOUND", "Organization not found");

    if (!allowCardlessTrial) {
      return this.repository.billing.setAllowCardlessTrial({
        organizationId,
        allowCardlessTrial: false,
      });
    }

    if (!this.repository.billing.trialRequiresPaymentMethod) {
      return this.error("BAD_REQUEST", CARDLESS_TRIAL_CARD_ON_ONLY_MESSAGE);
    }

    const open = await this.repository.billing.getOpenSubscription(organizationId);
    if (open.isErr()) return err(open.error);
    if (open.value) {
      return this.repository.billing.setAllowCardlessTrial({
        organizationId,
        allowCardlessTrial: true,
      });
    }

    if (organization.value.cardlessTrialConsumed?.[this.repository.billing.environment]) {
      const recovered = await this.recoverConsumedCardlessTrial(organizationId);
      if (recovered.isErr()) return err(recovered.error);
      if (recovered.value) {
        return this.repository.billing.setAllowCardlessTrial({
          organizationId,
          allowCardlessTrial: true,
        });
      }
      return this.error("CONFLICT", CARDLESS_TRIAL_CONSUMED_MESSAGE);
    }

    const owner = await this.requireOwner(organizationId);
    if (owner.isErr()) return err(owner.error);

    const currency = organization.value.currency ?? this.repository.billing.defaultCurrency;
    const stripeCustomer = await this.createOrganizationCustomer({
      organizationId,
      memberId: owner.value.id,
      email: owner.value.email,
      name: owner.value.name || undefined,
    });
    if (stripeCustomer.isErr()) return err(stripeCustomer.error);

    const started = await this.startCardlessTrial({
      organizationId,
      memberId: owner.value.id,
      customerId: stripeCustomer.value.id,
      currency,
      customer: stripeCustomer.value,
    });
    if (started.isErr()) return err(started.error);
    if (!started.value) return this.error("BAD_REQUEST", CARDLESS_TRIAL_NO_DAYS_MESSAGE);

    const consumed = await this.repository.billing.markCardlessTrialConsumed(organizationId);
    if (consumed.isErr()) return err(consumed.error);
    return this.repository.billing.setAllowCardlessTrial({
      organizationId,
      allowCardlessTrial: true,
    });
  }

  private async startCardlessTrial({
    organizationId,
    memberId,
    customerId,
    currency,
    customer,
  }: {
    organizationId: string;
    memberId: string;
    customerId: string;
    currency: string;
    customer: Stripe.Customer;
  }): ServerResultAsync<boolean> {
    const trialPlan = this.repository.billing.trialPlanFor(currency);
    const trialPriceId =
      this.pickedTrialPriceId({ customer, currency }) ??
      this.repository.billing.defaultTrialPriceId(currency);
    if (!trialPlan || !trialPriceId) return ok(false);

    const trialDays = resolveTrialDays({
      plan: trialPlan,
      priceId: trialPriceId,
      fallbackDays: TRIAL_START_FALLBACK_DAYS,
    });
    if (trialDays == null) return ok(false);

    const subscription = await this.repository.billing.createTrialSubscription({
      customerId,
      organizationId,
      memberId,
      priceId: trialPriceId,
      currency,
      trialDays,
    });
    if (subscription.isErr()) return err(subscription.error);

    const consumed = await this.repository.billing.markCardlessTrialConsumed(organizationId);
    if (consumed.isErr()) return err(consumed.error);

    const syncResult = await this.syncStripeData({
      customerId,
      memberId,
    });
    if (syncResult.isErr()) return err(syncResult.error);
    return ok(true);
  }

  private async recoverConsumedCardlessTrial(organizationId: string): ServerResultAsync<boolean> {
    const customerId = await this.repository.billing.getOrganizationCustomerId(organizationId);
    if (customerId.isErr()) return err(customerId.error);
    if (!customerId.value) return ok(false);

    const synced = await this.syncStripeData({ customerId: customerId.value });
    if (synced.isErr()) return err(synced.error);

    const open = await this.repository.billing.getOpenSubscription(organizationId);
    if (open.isErr()) return err(open.error);
    return ok(Boolean(open.value));
  }

  private async ownerMustAddPaymentMethod({
    organizationId,
    organizationRole,
    subscription,
  }: {
    organizationId: string;
    organizationRole: string | null;
    subscription: BillingSchema;
  }): ServerResultAsync<boolean> {
    if (organizationRole !== "owner" || subscription.status !== "trialing") return ok(false);
    if (!this.repository.billing.trialRequiresPaymentMethod) return ok(false);

    const organization = await this.repository.billing.getOrganizationById(organizationId);
    if (organization.isErr()) return err(organization.error);
    if (!organization.value || organization.value.allowCardlessTrial) return ok(false);
    if (!organization.value.cardlessTrialConsumed?.[this.repository.billing.environment]) {
      return ok(false);
    }

    const customerId = this.repository.billing.customerIdOf(organization.value);
    if (!customerId) return ok(false);

    const customer = await this.repository.billing.getStripeCustomer(customerId);
    if (customer.isErr()) return ok(false);
    if (customer.value.deleted) return ok(false);
    return ok(
      !this.defaultPaymentMethodId(customer.value.invoice_settings?.default_payment_method)
    );
  }

  private async setOrganizationCurrency({
    organizationId,
    currency,
  }: {
    organizationId: string;
    currency: string;
  }): ServerResultAsync<boolean> {
    const organization = await this.repository.billing.getOrganizationById(organizationId);
    if (organization.isErr()) return err(organization.error);
    if (!organization.value) return this.error("NOT_FOUND", "Organization not found");
    if (organization.value.currency) {
      return this.error("CONFLICT", "Organization currency is already set");
    }

    const owner = await this.repository.billing.getOwnerMember(organizationId);
    if (owner.isErr()) return err(owner.error);
    let ownedCurrencies: (string | null)[] = [];
    if (owner.value?.userId) {
      const owned = await this.repository.billing.listOtherOwnedCurrencies({
        userId: owner.value.userId,
        organizationId,
      });
      if (owned.isErr()) return err(owned.error);
      ownedCurrencies = owned.value;
    }

    const resolved = resolveOrganizationCurrency({
      requested: currency,
      ownedCurrencies,
      defaultCurrency: this.repository.billing.defaultCurrency,
      allowedCurrencies: catalogCurrencyKeys(this.repository.billing.plans),
    });
    if (!resolved.ok) {
      return this.error(
        "BAD_REQUEST",
        resolved.reason === "mismatch"
          ? "Organization currency does not match owned Organizations"
          : "Unknown organization currency"
      );
    }

    const updated = await this.repository.billing.setOrganizationCurrencyIfUnset({
      organizationId,
      currency: resolved.currency,
    });
    if (updated.isErr()) return err(updated.error);
    if (!updated.value) return this.error("CONFLICT", "Organization currency is already set");
    return ok(true);
  }

  private async createSubscriptionForOrganization({
    organizationId,
    priceId,
    couponId,
    trialDays,
  }: CreateAdminSubscriptionInput): ServerResultAsync<boolean> {
    if (trialDays && couponId) {
      return this.error("BAD_REQUEST", "Pick either a Trial or a Coupon, not both");
    }
    const organization = await this.repository.billing.getOrganizationById(organizationId);
    if (organization.isErr()) return err(organization.error);
    if (!organization.value) return this.error("NOT_FOUND", "Organization not found");
    const currency = organization.value.currency;
    if (!currency) {
      return this.error("BAD_REQUEST", "Set Organization currency before picking a Price");
    }
    if (!this.repository.billing.priceBelongsToCurrency(priceId, currency)) {
      return this.error("NOT_FOUND", "Price not found for Organization currency");
    }

    const open = await this.repository.billing.getOpenSubscription(organizationId);
    if (open.isErr()) return err(open.error);
    if (open.value) return this.error("CONFLICT", "Organization already has a Subscription");

    let fullyDiscounted = false;
    if (couponId) {
      const coupon = await this.repository.billing.getCoupon(couponId);
      if (coupon.isErr()) return err(coupon.error);
      if (!coupon.value) return this.error("NOT_FOUND", "Coupon not found");
      fullyDiscounted = coupon.value.percentOff === 100;
    }

    const needsPaymentMethod = !trialDays && !fullyDiscounted;
    if (needsPaymentMethod) {
      const existingCustomerId =
        await this.repository.billing.getOrganizationCustomerId(organizationId);
      if (existingCustomerId.isErr()) return err(existingCustomerId.error);
      if (!existingCustomerId.value) return this.error("BAD_REQUEST", NO_PAYMENT_METHOD_MESSAGE);
    }

    const owner = await this.requireOwner(organizationId);
    if (owner.isErr()) return err(owner.error);

    const stripeCustomer = await this.createOrganizationCustomer({
      organizationId,
      memberId: owner.value.id,
      email: owner.value.email,
      name: owner.value.name || undefined,
    });
    if (stripeCustomer.isErr()) return err(stripeCustomer.error);

    if (
      needsPaymentMethod &&
      !this.defaultPaymentMethodId(stripeCustomer.value.invoice_settings?.default_payment_method)
    ) {
      return this.error("BAD_REQUEST", NO_PAYMENT_METHOD_MESSAGE);
    }

    let quantity = 1;
    if (this.repository.billing.seatBilling) {
      const count = await this.repository.billing.countBillableMembers(organizationId);
      if (count.isErr()) return err(count.error);
      quantity = Math.max(count.value, 1);
    }

    const created = await this.repository.billing.createSubscription({
      customerId: stripeCustomer.value.id,
      priceId,
      quantity,
      organizationId,
      memberId: owner.value.id,
      trialDays,
      ...(couponId ? { discounts: [{ coupon: couponId }] } : {}),
    });
    if (created.isErr()) return err(created.error);

    const synced = await this.syncStripeData({
      customerId: stripeCustomer.value.id,
      memberId: owner.value.id,
    });
    if (synced.isErr()) return err(synced.error);
    return ok(true);
  }

  private async setSubscriptionCoupon({
    organizationId,
    couponId,
  }: {
    organizationId: string;
    couponId: string | null;
  }): ServerResultAsync<boolean> {
    const open = await this.repository.billing.getOpenSubscription(organizationId);
    if (open.isErr()) return err(open.error);
    if (!open.value?.stripeSubscriptionId || !open.value.stripeCustomerId) {
      return this.error("NOT_FOUND", "Subscription not found");
    }

    const updated = await this.repository.billing.updateSubscriptionDiscounts({
      subscriptionId: open.value.stripeSubscriptionId,
      discounts: couponId ? [{ coupon: couponId }] : "",
    });
    if (updated.isErr()) return err(updated.error);

    const synced = await this.syncStripeData({ customerId: open.value.stripeCustomerId });
    if (synced.isErr()) return err(synced.error);
    return ok(true);
  }

  private async cancelAdminSubscriptionForOrganization({
    organizationId,
    when,
  }: {
    organizationId: string;
    when: "immediate" | "period_end";
  }): ServerResultAsync<boolean> {
    const latest = await this.repository.billing.getLatestSubscription(organizationId);
    if (latest.isErr()) return err(latest.error);
    if (!latest.value?.stripeSubscriptionId) {
      return this.error("NOT_FOUND", "Subscription not found");
    }
    if (latest.value.status === "canceled") return ok(false);

    if (when === "period_end") {
      const updated = await this.repository.billing.updateSubscriptionCancelAtPeriodEnd({
        subscriptionId: latest.value.stripeSubscriptionId,
        cancelAtPeriodEnd: true,
      });
      if (updated.isErr()) return err(updated.error);
    } else {
      const canceled = await this.repository.billing.cancelStripeSubscription(
        latest.value.stripeSubscriptionId
      );
      if (canceled.isErr()) return err(canceled.error);
    }

    if (latest.value.stripeCustomerId) {
      const synced = await this.syncStripeData({ customerId: latest.value.stripeCustomerId });
      if (synced.isErr()) return err(synced.error);
    }
    return ok(true);
  }

  private async snapQuantityAfterTrialConvert(
    data: Stripe.CustomerSubscriptionUpdatedEvent.Data
  ): ServerResultAsync<void> {
    if (!this.repository.billing.seatBilling) return ok();
    const previousStatus = (data.previous_attributes as { status?: string } | undefined)?.status;
    const subscription = data.object;
    if (previousStatus !== "trialing" || subscription.status !== "active") return ok();

    const customerId =
      typeof subscription.customer === "string" ? subscription.customer : undefined;
    if (!customerId) return ok();

    const organization = await this.repository.billing.getOrganizationByCustomerId(customerId);
    if (organization.isErr()) return err(organization.error);
    if (!organization.value) return ok();
    // Only the legacy billing exemption skips real quantity maintenance; Test plans change access.
    // Remove this compatibility branch under #167; see docs/agents/test-plan-migration.md.
    if (organization.value.billingExempt) return ok();

    const count = await this.repository.billing.countBillableMembers(organization.value.id);
    if (count.isErr()) return err(count.error);

    const item = subscription.items.data[0];
    if (!item) return ok();

    const updated = await this.repository.billing.updateSubscriptionQuantity({
      subscriptionId: subscription.id,
      itemId: item.id,
      quantity: Math.max(count.value, 1),
    });
    if (updated.isErr()) return err(updated.error);
    const synced = await this.syncStripeData({ customerId });
    if (synced.isErr()) return err(synced.error);
    return ok();
  }

  private defaultTrialDaysFor(currency: string | null): number | null {
    if (!currency) return null;
    const trialPlan = this.repository.billing.trialPlanFor(currency);
    if (!trialPlan) return null;
    return (
      resolveTrialDays({
        plan: trialPlan,
        price: findDefaultTrialPrice({ plan: trialPlan, currency }),
      }) ?? null
    );
  }

  private pickedTrialPriceId({
    customer,
    currency,
  }: {
    customer: Stripe.Customer;
    currency: string;
  }): string | undefined {
    const priceId = customer.metadata?.[TRIAL_PRICE_ID_METADATA_KEY];
    if (!priceId || !this.repository.billing.priceBelongsToTrialPlan(priceId, currency)) {
      return undefined;
    }
    return priceId;
  }

  private defaultPaymentMethodId(
    value: string | Stripe.PaymentMethod | null | undefined
  ): string | undefined {
    if (!value) return undefined;
    if (typeof value === "string") return value;
    if ("deleted" in value && value.deleted) return undefined;
    return value.id;
  }

  private async sendTrialEndingWarning({
    customerId,
    eventId,
    subscription,
  }: {
    customerId: string;
    eventId: string;
    subscription: Stripe.Subscription;
  }): ServerResultAsync<void> {
    if (this.processedTrialWillEndEventIds.has(eventId)) return ok();

    const available = this.service.email.hasTemplate({
      scope: "any",
      templateKey: TRIAL_ENDING_TEMPLATE_KEY,
    });
    if (available.isErr()) return err(available.error);
    if (!available.value) return ok();

    if (subscription.trial_settings?.end_behavior?.missing_payment_method !== "cancel") {
      return ok();
    }

    if (this.defaultPaymentMethodId(subscription.default_payment_method)) {
      return ok();
    }

    const customer = await this.repository.billing.getStripeCustomer(customerId);
    if (customer.isErr()) return err(customer.error);
    if (
      !customer.value.deleted &&
      this.defaultPaymentMethodId(customer.value.invoice_settings?.default_payment_method)
    ) {
      return ok();
    }

    const organization = await this.repository.billing.getOrganizationByCustomerId(customerId);
    if (organization.isErr()) return err(organization.error);
    if (!organization.value) return this.error("NOT_FOUND", "Organization not found");

    if (organization.value.closedAt) return this.error("FORBIDDEN", "Organization is closed");
    if (customer.value.deleted) return this.error("NOT_FOUND", "Customer was deleted");
    const email = customer.value.email;
    if (!email) return ok();
    const selected = await this.service.email.resolveCommunicationExperience({
      context: {
        event: "billing.trial-will-end",
        eventId,
        organizationId: organization.value.id,
        resourceId: subscription.id,
      },
    });
    if (selected.isErr()) return err(selected.error);
    const experience = selected.value;
    const hasTemplate = this.service.email.hasTemplate({
      scope: "experience",
      templateKey: TRIAL_ENDING_TEMPLATE_KEY,
      experienceId: experience.id,
    });
    if (hasTemplate.isErr()) return err(hasTemplate.error);
    if (!hasTemplate.value) return ok();
    if (this.presentation.registry?.strict && !this.presentation.flows)
      return this.error("INTERNAL_SERVER_ERROR", "Billing flow signing is not configured");
    const destination = this.presentation.registry?.destination(experience, "/billing");
    if (!destination)
      return this.error(
        "INTERNAL_SERVER_ERROR",
        "Browser Billing requires app.urls.web / VITE_APP_URL and app.urls.api / VITE_SERVER_URL"
      );
    const portal = await this.createPresentedPortal({
      organization: organization.value,
      customerId,
      presentation: {
        experience,
        destination,
        source: { kind: "trial-ending", eventId, subscriptionId: subscription.id },
      },
    });
    if (portal.isErr()) return err(portal.error);
    const trialEnd =
      subscription.trial_end != null
        ? new Date(subscription.trial_end * 1000).toISOString().slice(0, 10)
        : undefined;

    const sent = await this.service.email.sendBrandTemplate(
      email,
      TRIAL_ENDING_TEMPLATE_KEY,
      { url: portal.value.url, trialEnd },
      { experience, locale: organization.value.locale ?? undefined }
    );
    if (sent.isErr()) return err(sent.error);
    this.processedTrialWillEndEventIds.add(eventId);
    return ok();
  }
}
