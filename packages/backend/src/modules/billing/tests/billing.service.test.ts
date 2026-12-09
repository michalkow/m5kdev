import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { ExperienceRegistryConfig } from "@m5kdev/commons/modules/app/experience.schema";
import {
  booleanCapability,
  composeCapabilities,
  defineBundles,
  defineCapabilities,
} from "@m5kdev/commons/modules/billing/billing.entitlements";
import type {
  ResolvedStripePlans,
  StripePlan,
} from "@m5kdev/commons/modules/billing/billing.types";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { ok } from "neverthrow";
import type { Pool } from "pg";
import type { FunctionComponent } from "react";
import type Stripe from "stripe";
import { createBackendApp } from "../../../app";
import { createServiceActor } from "../../../base/base.actor";
import type { ResourceGrant } from "../../../base/base.grants";
import { ExperienceRegistry } from "../../../experience";
import { experienceConfig, prepareExperienceTables } from "../../../test/experience.fixtures";
import { createTestPool } from "../../../test/postgresql";
import * as authTables from "../../auth/auth.db";
import { EmailModule } from "../../email/email.module";
import type { EmailTemplates } from "../../email/email.service";
import * as billingTables from "../billing.db";
import { BillingModule } from "../billing.module";
import { BillingPermissionService } from "../billing.permission-service";
import type { BillingService } from "../billing.service";

jest.mock("@m5kdev/commons/utils/trpc", () => ({
  transformer: {
    serialize: (value: unknown) => value,
    deserialize: (value: unknown) => value,
  },
}));

jest.mock("better-auth/node", () => ({
  toNodeHandler: () => () => undefined,
  fromNodeHeaders: (headers: unknown) => headers,
}));

const PRICE_ID = "price_usd_month";
const PRICE_USD_QUARTER = "price_usd_quarter";
const PRICE_USD_YEAR = "price_usd_year";
const PRICE_PLN_MONTH = "price_pln_month";
const PRICE_TEAM_MONTH = "price_team_usd_month";
const PRICE_CAD_YEAR = "price_cad_year";
const CUSTOMER_ID = "cus_trial";
const ORG_ID = "org_trial";
const MEMBER_ID = "member_owner";
const USER_ID = "user_trial";
const USER_EMAIL = "pat@example.com";
const PORTAL_URL = "https://billing.stripe.com/p/session/test_portal";
const CHECKOUT_URL = "https://checkout.stripe.com/c/pay/test";
const FREE_FOREVER_COUPON = { id: "free_forever", name: "Free", percent_off: 100 };
const HALF_OFF_COUPON = { id: "half_off", name: "Half off", percent_off: 50 };

const Template: FunctionComponent<Record<string, unknown>> = ({ previewText }) =>
  previewText as never;

const requiredTemplates: EmailTemplates = {
  accountDeletion: { id: "account-deletion", react: Template },
  verification: { id: "verification", react: Template },
  waitlistConfirmation: { id: "waitlist-confirmation", react: Template },
  passwordReset: { id: "password-reset", react: Template },
  systemWaitlistNotification: { id: "system-waitlist-notification", react: Template },
  waitlistInvite: { id: "waitlist-invite", react: Template },
  waitlistUserInvite: { id: "waitlist-user-invite", react: Template },
  organizationInvite: { id: "organization-invite", react: Template },
};

const trialEndingTemplates: EmailTemplates = {
  ...requiredTemplates,
  trialEnding: {
    id: "trial-ending",
    subject: "trialEnding.subject",
    previewText: "trialEnding.previewText",
    react: Template,
  },
};

const plan: StripePlan = {
  name: "pro",
  products: {
    usd: {
      id: "prod_usd",
      defaultPriceId: PRICE_ID,
      prices: [
        { priceId: PRICE_ID, interval: "month", intervalCount: 1, unitAmount: 3900 },
        { priceId: PRICE_USD_QUARTER, interval: "month", intervalCount: 3, unitAmount: 9900 },
      ],
    },
    pln: {
      id: "prod_pln",
      defaultPriceId: PRICE_PLN_MONTH,
      prices: [
        { priceId: PRICE_PLN_MONTH, interval: "month", intervalCount: 1, unitAmount: 14900 },
      ],
    },
    cad: {
      id: "prod_cad",
      prices: [{ priceId: PRICE_CAD_YEAR, interval: "year", intervalCount: 1, unitAmount: 39000 }],
    },
  },
  freeTrial: { days: 7 },
};

function catalog(overrides: Partial<ResolvedStripePlans> = {}): ResolvedStripePlans {
  return {
    environment: "production",
    plans: [plan],
    trialPlanName: { usd: "pro", pln: "pro" },
    trialRequiresPaymentMethod: false,
    defaultCurrency: "usd",
    seatBilling: false,
    nonBillableRoleKeys: [],
    ...overrides,
  };
}

function perPriceTrialPlan({
  monthDays = 14,
  quarterDays = 0,
  yearDays = 0,
  planDays = 14,
}: {
  monthDays?: number;
  quarterDays?: number;
  yearDays?: number;
  planDays?: number;
} = {}): StripePlan {
  return {
    name: "pro",
    products: {
      usd: {
        id: "prod_usd",
        defaultPriceId: PRICE_ID,
        prices: [
          {
            priceId: PRICE_ID,
            interval: "month",
            intervalCount: 1,
            unitAmount: 3900,
            freeTrialDays: monthDays,
          },
          {
            priceId: PRICE_USD_QUARTER,
            interval: "month",
            intervalCount: 3,
            unitAmount: 9900,
            freeTrialDays: quarterDays,
          },
          {
            priceId: PRICE_USD_YEAR,
            interval: "year",
            intervalCount: 1,
            unitAmount: 34800,
            freeTrialDays: yearDays,
          },
        ],
      },
    },
    freeTrial: { days: planDays },
  };
}

function periodFields(now: number) {
  return {
    current_period_start: now,
    current_period_end: now + 60 * 60 * 24 * 30,
  };
}

function createStripeStub(options: {
  subscriptionDefaultPaymentMethod?: string | null;
  customerDefaultPaymentMethod?: string | null;
  failCustomerCreate?: boolean;
  failSubscriptionListTimes?: number;
  subscriptionStatus?: Stripe.Subscription.Status;
  quantity?: number;
  coupons?: Array<Partial<Stripe.Coupon> & { id: string }>;
}): Stripe & {
  state: {
    quantity: number;
    status: string;
    created: boolean;
    priceId: string;
    intervalPicked: boolean;
    discounts: string[];
    cancelAtPeriodEnd: boolean;
  };
} {
  const now = Math.floor(Date.now() / 1000);
  const state = {
    quantity: options.quantity ?? 1,
    status: options.subscriptionStatus ?? "trialing",
    created: false,
    priceId: PRICE_ID,
    intervalPicked: false,
    discounts: [] as string[],
    cancelAtPeriodEnd: false,
  };

  const subscriptionItem = () => ({
    id: "si_trial",
    quantity: state.quantity,
    ...periodFields(now),
    price: {
      id: state.priceId,
      unit_amount: 3900,
      recurring: {
        interval: "month" as const,
        interval_count: state.priceId === PRICE_USD_QUARTER ? 3 : 1,
      },
    },
  });

  const subscription = () => ({
    id: "sub_trial",
    customer: CUSTOMER_ID,
    status: state.status,
    default_payment_method: options.subscriptionDefaultPaymentMethod ?? null,
    items: { data: [subscriptionItem()] },
    discounts: state.discounts.map((coupon) => ({
      id: `di_${coupon}`,
      source: { type: "coupon", coupon },
    })),
    cancel_at_period_end: state.cancelAtPeriodEnd,
    cancel_at: null,
    canceled_at: state.status === "canceled" ? now : null,
    metadata: {
      organizationId: ORG_ID,
      intervalPicked: state.intervalPicked ? "true" : "false",
    },
    trial_start: now - 60 * 60 * 24 * 4,
    trial_end: now + 60 * 60 * 24 * 3,
    trial_settings: {
      end_behavior: { missing_payment_method: "cancel" as const },
    },
  });

  const couponData = (options.coupons ?? [FREE_FOREVER_COUPON]).map((coupon) => ({
    name: null,
    percent_off: null,
    amount_off: null,
    currency: null,
    duration: "forever",
    duration_in_months: null,
    valid: true,
    ...coupon,
  }));

  let createdCustomers = 0;
  let customerMetadata: Record<string, string> = {};
  let subscriptionListFailsLeft = options.failSubscriptionListTimes ?? 0;
  const stripe = {
    state,
    subscriptions: {
      list: jest.fn().mockImplementation(async () => {
        if (subscriptionListFailsLeft > 0) {
          subscriptionListFailsLeft -= 1;
          throw new Error("stripe list down");
        }
        return { data: state.created ? [subscription()] : [] };
      }),
      create: jest
        .fn()
        .mockImplementation(
          async (params: {
            items: Array<{ price?: string; quantity?: number }>;
            trial_period_days?: number;
            discounts?: Array<{ coupon?: string }>;
          }) => {
            if (options.failCustomerCreate) throw new Error("stripe down");
            state.created = true;
            state.quantity = params.items[0]?.quantity ?? 1;
            state.priceId = params.items[0]?.price ?? PRICE_ID;
            state.status = params.trial_period_days != null ? "trialing" : "active";
            state.intervalPicked = false;
            state.discounts = (params.discounts ?? [])
              .map((discount) => discount.coupon)
              .filter((coupon): coupon is string => Boolean(coupon));
            return subscription();
          }
        ),
      update: jest.fn().mockImplementation(
        async (
          _id: string,
          params: {
            items?: Array<{ price?: string; quantity?: number }>;
            metadata?: Record<string, string>;
            discounts?: Array<{ coupon?: string }> | string;
            cancel_at_period_end?: boolean;
          }
        ) => {
          state.quantity = params.items?.[0]?.quantity ?? state.quantity;
          if (params.items?.[0]?.price) state.priceId = params.items[0].price;
          if (params.metadata?.intervalPicked === "true") state.intervalPicked = true;
          if (params.discounts === "") {
            state.discounts = [];
          } else if (Array.isArray(params.discounts)) {
            state.discounts = params.discounts
              .map((discount) => discount.coupon)
              .filter((coupon): coupon is string => Boolean(coupon));
          }
          if (params.cancel_at_period_end != null) {
            state.cancelAtPeriodEnd = params.cancel_at_period_end;
          }
          return subscription();
        }
      ),
      cancel: jest.fn().mockImplementation(async () => {
        state.status = "canceled";
        return subscription();
      }),
    },
    customers: {
      list: jest.fn().mockResolvedValue({ data: [] }),
      create: jest
        .fn()
        .mockImplementation(async (params: { metadata?: Record<string, string> }) => {
          if (options.failCustomerCreate) throw new Error("stripe down");
          createdCustomers += 1;
          customerMetadata = params.metadata ?? {};
          return {
            id: createdCustomers === 1 ? CUSTOMER_ID : `cus_org_${createdCustomers}`,
            email: USER_EMAIL,
            deleted: false,
            metadata: customerMetadata,
          };
        }),
      retrieve: jest.fn().mockImplementation(async () => ({
        id: CUSTOMER_ID,
        email: USER_EMAIL,
        deleted: false,
        metadata: customerMetadata,
        invoice_settings: {
          default_payment_method: options.customerDefaultPaymentMethod ?? null,
        },
      })),
    },
    checkout: {
      sessions: {
        create: jest.fn().mockResolvedValue({ url: CHECKOUT_URL }),
      },
    },
    billingPortal: {
      sessions: {
        create: jest.fn().mockResolvedValue({ url: PORTAL_URL }),
      },
    },
    invoices: {
      list: jest.fn().mockResolvedValue({ data: [] }),
    },
    coupons: {
      list: jest.fn().mockImplementation(() => ({ autoPagingToArray: async () => couponData })),
      retrieve: jest.fn().mockImplementation(async (id: string) => {
        const coupon = couponData.find((item) => item.id === id);
        if (coupon) return coupon;
        const error = new Error(`No such coupon: '${id}'`) as Error & { code: string };
        error.code = "resource_missing";
        throw error;
      }),
    },
  };

  return stripe as unknown as Stripe & { state: typeof state };
}

function trialWillEndEvent(
  id: string,
  subscription?: {
    defaultPaymentMethod?: string | null;
  }
): Stripe.Event {
  const now = Math.floor(Date.now() / 1000);
  return {
    id,
    type: "customer.subscription.trial_will_end",
    data: {
      object: {
        customer: CUSTOMER_ID,
        default_payment_method: subscription?.defaultPaymentMethod ?? null,
        trial_end: now + 60 * 60 * 24 * 3,
        trial_settings: {
          end_behavior: {
            missing_payment_method: "cancel",
          },
        },
      },
    },
  } as Stripe.Event;
}

function trialConvertedEvent(): Stripe.Event {
  const now = Math.floor(Date.now() / 1000);
  return {
    id: "evt_convert",
    type: "customer.subscription.updated",
    data: {
      previous_attributes: { status: "trialing" },
      object: {
        id: "sub_trial",
        customer: CUSTOMER_ID,
        status: "active",
        items: {
          data: [
            {
              id: "si_trial",
              quantity: 5,
              ...periodFields(now),
              price: { id: PRICE_ID, unit_amount: 3900, recurring: { interval: "month" } },
            },
          ],
        },
        discounts: [],
        cancel_at_period_end: false,
        metadata: {},
      },
    },
  } as unknown as Stripe.Event;
}

async function createTables(client: Pool): Promise<void> {
  const namespace = await prepareExperienceTables(client, {
    users: authTables.users,
    billingTestPlanAssignments: billingTables.billingTestPlanAssignments,
  });
  await client.query(`CREATE UNIQUE INDEX billing_test_plan_organization_environment_unique
    ON "${namespace}".billing_test_plan_assignments (organization_id, environment)`);
  await client.query(`
    CREATE TABLE "${namespace}".organizations (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      slug TEXT UNIQUE,
      logo TEXT,
      type TEXT,
      parent_id TEXT,
      created_at TIMESTAMPTZ NOT NULL,
      onboarding INTEGER,
      preferences JSONB DEFAULT '{}',
      metadata JSONB DEFAULT '{}',
      flags TEXT[] DEFAULT '{}',
      locale TEXT,
      currency TEXT,
      stripe_customer_id TEXT UNIQUE,
      stripe_sandbox_customer_id TEXT UNIQUE,
      billing_exempt BOOLEAN NOT NULL DEFAULT false,
      allow_cardless_trial BOOLEAN NOT NULL DEFAULT false,
      cardless_trial_consumed JSONB DEFAULT '{}',
      closed_at TIMESTAMPTZ
    );
  `);
  await client.query(`
    CREATE TABLE "${namespace}".members (
      id TEXT PRIMARY KEY NOT NULL,
      organization_id TEXT NOT NULL,
      user_id TEXT,
      email TEXT,
      name TEXT NOT NULL DEFAULT '',
      image TEXT,
      role TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      deleted_at TIMESTAMPTZ,
      preferences JSONB DEFAULT '{}',
      metadata JSONB DEFAULT '{}',
      onboarding INTEGER,
      flags TEXT[] DEFAULT '{}'
    );
  `);
  await client.query(`
    CREATE TABLE "${namespace}".subscriptions (
      id TEXT PRIMARY KEY NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ,
      plan TEXT NOT NULL,
      reference_id TEXT NOT NULL,
      stripe_customer_id TEXT,
      stripe_subscription_id TEXT,
      status TEXT NOT NULL,
      period_start TIMESTAMPTZ,
      period_end TIMESTAMPTZ,
      price_id TEXT,
      interval TEXT,
      interval_count INTEGER,
      interval_picked BOOLEAN DEFAULT false,
      unit_amount INTEGER,
      discounts TEXT[],
      cancel_at_period_end BOOLEAN,
      cancel_at TIMESTAMPTZ,
      canceled_at TIMESTAMPTZ,
      seats INTEGER,
      member_id TEXT,
      trial_start TIMESTAMPTZ,
      trial_end TIMESTAMPTZ,
      environment TEXT
    );
  `);
  await client.query(`
    CREATE UNIQUE INDEX subscriptions_reference_environment_unique
    ON "${namespace}".subscriptions (reference_id, environment)
    WHERE environment IS NOT NULL;
  `);
}

async function seedOrg(client: Pool, memberCount = 1): Promise<void> {
  const orm = drizzle(client, {
    schema: {
      users: authTables.users,
      organizations: authTables.organizations,
      members: authTables.members,
    },
  });
  await orm.insert(authTables.users).values({
    id: USER_ID,
    name: "Pat",
    email: USER_EMAIL,
    emailVerified: true,
  });
  await orm.insert(authTables.organizations).values({
    id: ORG_ID,
    name: "Acme",
    currency: "usd",
  });
  for (let i = 0; i < memberCount; i += 1) {
    await orm.insert(authTables.members).values({
      id: i === 0 ? MEMBER_ID : `member_${i}`,
      organizationId: ORG_ID,
      userId: i === 0 ? USER_ID : null,
      email: i === 0 ? USER_EMAIL : `member${i}@example.com`,
      name: `Member ${i}`,
      role: i === 0 ? "owner" : "member",
    });
  }
}

async function insertOrgSubscription(
  client: Pool,
  values: {
    id: string;
    environment?: "production" | "sandbox" | null;
    stripeCustomerId?: string | null;
    stripeSubscriptionId?: string;
    status?: string;
    priceId?: string;
  }
): Promise<void> {
  const orm = drizzle(client, { schema: { subscriptions: billingTables.subscriptions } });
  await orm.insert(billingTables.subscriptions).values({
    id: values.id,
    plan: "pro",
    referenceId: ORG_ID,
    environment: values.environment === undefined ? "sandbox" : values.environment,
    stripeCustomerId: values.stripeCustomerId ?? "cus_sandbox",
    stripeSubscriptionId: values.stripeSubscriptionId ?? "sub_sandbox",
    status: values.status ?? "trialing",
    priceId: values.priceId ?? PRICE_ID,
  });
}

async function bootBilling(options: {
  client: Pool;
  templates: EmailTemplates;
  outputDirectory: string;
  stripe: Stripe;
  catalog?: ResolvedStripePlans;
  experiences?: ExperienceRegistryConfig;
  checkoutSessionCreate?: Partial<Stripe.Checkout.SessionCreateParams>;
  billingPortalSessionCreate?: Partial<Stripe.BillingPortal.SessionCreateParams>;
}): Promise<BillingService> {
  const built = createBackendApp(
    {
      db: { client: options.client },
      schema: { ...authTables, ...billingTables },
      app: options.experiences
        ? { experiences: options.experiences }
        : {
            name: "Legacy Billing",
            urls: { web: "https://billing.example.test", api: "https://billing.example.test" },
          },
      email: {
        mode: "store",
        from: "no-reply@example.com",
        outputDirectory: options.outputDirectory,
      },
    },
    [
      new EmailModule(options.templates),
      new BillingModule(
        {
          stripe: options.stripe,
          checkoutSessionCreate: options.checkoutSessionCreate,
          billingPortalSessionCreate: options.billingPortalSessionCreate,
        },
        options.catalog ?? catalog()
      ),
    ] as const
  );

  return built.modules.billing.services.billing;
}

function memberCtx() {
  return {
    actor: createServiceActor({
      userId: USER_ID,
      userRole: "user",
      organizationId: ORG_ID,
      organizationRole: "member",
      memberId: MEMBER_ID,
    }),
    user: { id: USER_ID, email: USER_EMAIL, name: "Pat" },
    session: { id: "sess", userId: USER_ID, activeOrganizationId: ORG_ID },
  } as never;
}

function ownerCtx() {
  return {
    actor: createServiceActor({
      userId: USER_ID,
      userRole: "user",
      organizationId: ORG_ID,
      organizationRole: "owner",
      memberId: MEMBER_ID,
    }),
    user: { id: USER_ID, email: USER_EMAIL, name: "Pat" },
    session: { id: "sess", userId: USER_ID, activeOrganizationId: ORG_ID },
  } as never;
}

function adminCtx() {
  return {
    actor: createServiceActor({
      userId: "admin-1",
      userRole: "admin",
    }),
    user: { id: "admin-1", email: "admin@example.com", name: "Admin" },
  } as never;
}

function invoicePaymentFailedEvent(): Stripe.Event {
  return {
    id: "evt_invoice_failed",
    type: "invoice.payment_failed",
    data: {
      object: {
        customer: CUSTOMER_ID,
        subscription: "sub_trial",
      },
    },
  } as unknown as Stripe.Event;
}

describe("BillingService.processEvent trial_will_end", () => {
  let client: Pool;
  let outputDirectory: string;

  beforeEach(async () => {
    client = createTestPool();
    outputDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "m5kdev-billing-email-"));
    await createTables(client);
    await seedOrg(client);
  });

  afterEach(async () => {
    await client.end();
    await fs.rm(outputDirectory, { recursive: true, force: true });
  });

  async function linkCustomer(
    stripe: ReturnType<typeof createStripeStub>
  ): Promise<BillingService> {
    stripe.state.created = true;
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ stripeCustomerId: CUSTOMER_ID })
      .where(eq(authTables.organizations.id, ORG_ID));
    return bootBilling({
      client,
      templates: trialEndingTemplates,
      outputDirectory,
      stripe,
    });
  }

  it("emails the Billing Portal URL when Stripe would cancel, and still syncs", async () => {
    const stripe = createStripeStub({});
    const billing = await linkCustomer(stripe);

    const result = await billing.processEvent(trialWillEndEvent("evt_trial_1"));

    expect(result.isOk()).toBe(true);

    const files = await fs.readdir(outputDirectory);
    expect(files).toHaveLength(1);
    const first = files[0];
    if (!first) throw new Error("Expected trial-ending email to be stored");

    const payload = JSON.parse(await fs.readFile(path.join(outputDirectory, first), "utf8")) as {
      to: string | string[];
      templateId: string;
      props: { url?: string };
    };

    expect(payload.templateId).toBe("trial-ending");
    expect(payload.to).toEqual(USER_EMAIL);
    expect(payload.props.url).toBe(PORTAL_URL);

    const orm = drizzle(client, { schema: billingTables });
    const rows = await orm
      .select()
      .from(billingTables.subscriptions)
      .where(eq(billingTables.subscriptions.referenceId, ORG_ID));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("trialing");
  });

  it("does not email when a usable default payment method exists, and still syncs", async () => {
    const stripe = createStripeStub({ subscriptionDefaultPaymentMethod: "pm_card" });
    const billing = await linkCustomer(stripe);

    const result = await billing.processEvent(
      trialWillEndEvent("evt_trial_pm", { defaultPaymentMethod: "pm_card" })
    );

    expect(result.isOk()).toBe(true);
    expect(await fs.readdir(outputDirectory)).toHaveLength(0);
  });

  it("succeeds and skips send when the trial-ending template is unregistered", async () => {
    const stripe = createStripeStub({});
    stripe.state.created = true;
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ stripeCustomerId: CUSTOMER_ID })
      .where(eq(authTables.organizations.id, ORG_ID));
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });

    const result = await billing.processEvent(trialWillEndEvent("evt_trial_no_template"));

    expect(result.isOk()).toBe(true);
    expect(await fs.readdir(outputDirectory)).toHaveLength(0);
  });

  it("sends once per Stripe event id and again for a later distinct id", async () => {
    const stripe = createStripeStub({});
    const billing = await linkCustomer(stripe);

    const first = await billing.processEvent(trialWillEndEvent("evt_trial_same"));
    const retry = await billing.processEvent(trialWillEndEvent("evt_trial_same"));
    const later = await billing.processEvent(trialWillEndEvent("evt_trial_extended"));

    expect(first.isOk()).toBe(true);
    expect(retry.isOk()).toBe(true);
    expect(later.isOk()).toBe(true);
    expect(await fs.readdir(outputDirectory)).toHaveLength(2);
  });
});

describe("BillingService Organization paywall", () => {
  let client: Pool;
  let outputDirectory: string;

  beforeEach(async () => {
    client = createTestPool();
    outputDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "m5kdev-billing-org-"));
    await createTables(client);
    await seedOrg(client);
  });

  afterEach(async () => {
    await client.end();
    await fs.rm(outputDirectory, { recursive: true, force: true });
  });

  it("throws when a Plan is missing the defaultCurrency Product", async () => {
    const stripe = createStripeStub({});
    const broken: StripePlan = {
      name: "pro",
      products: {
        pln: {
          id: "prod_pln",
          prices: [
            { priceId: PRICE_PLN_MONTH, interval: "month", intervalCount: 1, unitAmount: 14900 },
          ],
        },
      },
    };
    expect(() =>
      createBackendApp(
        {
          db: { client },
          schema: { ...authTables, ...billingTables },
          email: { mode: "store", from: "no-reply@example.com", outputDirectory },
        },
        [
          new EmailModule(requiredTemplates),
          new BillingModule({ stripe }, catalog({ plans: [broken], trialPlanName: {} })),
        ] as const
      )
    ).toThrow("Plan pro is missing Product for defaultCurrency");
  });

  it("throws when card-off Trial Plan has no default Price", async () => {
    const stripe = createStripeStub({});
    const yearlyOnly: StripePlan = {
      name: "pro",
      products: {
        usd: {
          id: "prod_usd",
          prices: [{ priceId: PRICE_ID, interval: "year", intervalCount: 1, unitAmount: 34800 }],
        },
      },
    };
    expect(() =>
      createBackendApp(
        {
          db: { client },
          schema: { ...authTables, ...billingTables },
          email: { mode: "store", from: "no-reply@example.com", outputDirectory },
        },
        [
          new EmailModule(requiredTemplates),
          new BillingModule(
            { stripe },
            catalog({ plans: [yearlyOnly], trialPlanName: { usd: "pro" } })
          ),
        ] as const
      )
    ).toThrow("Trial Plan pro requires a default Price for usd");
  });

  it("throws when the Trial Plan name is missing from the catalog", async () => {
    const stripe = createStripeStub({});
    expect(() =>
      createBackendApp(
        {
          db: { client },
          schema: { ...authTables, ...billingTables },
          email: { mode: "store", from: "no-reply@example.com", outputDirectory },
        },
        [
          new EmailModule(requiredTemplates),
          new BillingModule({ stripe }, catalog({ trialPlanName: { usd: "enterprise" } })),
        ] as const
      )
    ).toThrow("Trial Plan enterprise not found");
  });

  it("boots card-required Trial without a default Price", async () => {
    const stripe = createStripeStub({});
    const noDefault: StripePlan = {
      name: "pro",
      products: {
        usd: {
          id: "prod_usd",
          prices: [{ priceId: PRICE_ID, interval: "year", intervalCount: 1, unitAmount: 34800 }],
        },
      },
      freeTrial: { days: 7 },
    };
    expect(() =>
      createBackendApp(
        {
          db: { client },
          schema: { ...authTables, ...billingTables },
          email: { mode: "store", from: "no-reply@example.com", outputDirectory },
        },
        [
          new EmailModule(requiredTemplates),
          new BillingModule(
            { stripe },
            catalog({
              plans: [noDefault],
              trialPlanName: { usd: "pro" },
              trialRequiresPaymentMethod: true,
            })
          ),
        ] as const
      )
    ).not.toThrow();
  });

  it("creates an Organization-keyed Trial Subscription", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });

    const result = await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
      name: "Pat",
    });
    expect(result.isOk()).toBe(true);
    expect(result._unsafeUnwrap()).toBe(true);

    const accessible = await billing.getActiveSubscription(memberCtx());
    expect(accessible.isOk()).toBe(true);
    expect(accessible._unsafeUnwrap()?.referenceId).toBe(ORG_ID);
    expect(accessible._unsafeUnwrap()?.status).toBe("trialing");
    expect(accessible._unsafeUnwrap()?.seats).toBe(1);
    expect(
      (await billing.getActiveSubscription(ownerCtx()))._unsafeUnwrap()?.ownerMustAddPaymentMethod
    ).toBe(false);
    expect(stripe.subscriptions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [{ price: PRICE_ID, quantity: 1 }],
        trial_period_days: 7,
      })
    );
  });

  it("does not fail Organization create when Stripe is down", async () => {
    const stripe = createStripeStub({ failCustomerCreate: true });
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });

    const result = await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    expect(result.isOk()).toBe(true);
    expect(result._unsafeUnwrap()).toBe(false);

    const accessible = await billing.getActiveSubscription(memberCtx());
    expect(accessible._unsafeUnwrap()).toBeNull();
  });

  it("refuses Checkout while a Trial exists", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const checkout = await billing.createCheckoutSession(
      { priceId: PRICE_ID },
      {
        organizationId: ORG_ID,
        memberId: MEMBER_ID,
        organizationRole: "owner",
        email: USER_EMAIL,
      }
    );
    expect(checkout.isErr()).toBe(true);
    if (checkout.isErr()) expect(checkout.error.code).toBe("CONFLICT");
  });

  it("refuses Checkout and Billing Portal for non-Owners", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });

    const checkout = await billing.createCheckoutSession(
      { priceId: PRICE_ID },
      {
        organizationId: ORG_ID,
        memberId: MEMBER_ID,
        organizationRole: "admin",
        email: USER_EMAIL,
      }
    );
    expect(checkout.isErr()).toBe(true);
    if (checkout.isErr()) expect(checkout.error.code).toBe("FORBIDDEN");
  });

  it("treats past_due as access", async () => {
    const stripe = createStripeStub({ subscriptionStatus: "past_due" });
    stripe.state.created = true;
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ stripeCustomerId: CUSTOMER_ID })
      .where(eq(authTables.organizations.id, ORG_ID));
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });
    await billing.syncStripeData({ customerId: CUSTOMER_ID });

    const accessible = await billing.getActiveSubscription(memberCtx());
    expect(accessible._unsafeUnwrap()?.status).toBe("past_due");
  });

  it("ignores Membership count when Seat billing is off", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const adjusted = await billing.adjustBillableSeats({
      organizationId: ORG_ID,
      role: "member",
      delta: 1,
    });
    expect(adjusted.isOk()).toBe(true);
    expect(adjusted._unsafeUnwrap()).toBe(false);
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
  });

  it("blocks Trial invites above freeTrial.seats when Seat billing is on", async () => {
    const seatedPlan: StripePlan = {
      ...plan,
      freeTrial: { days: 14, seats: 1 },
    };
    const stripe = createStripeStub({ quantity: 1 });
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({
        plans: [seatedPlan],
        seatBilling: true,
      }),
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const adjusted = await billing.adjustBillableSeats({
      organizationId: ORG_ID,
      role: "member",
      delta: 1,
    });
    expect(adjusted.isErr()).toBe(true);
    if (adjusted.isErr()) expect(adjusted.error.code).toBe("FORBIDDEN");
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
  });

  it("refuses billed Membership increases while past_due", async () => {
    const seatedPlan: StripePlan = { ...plan, freeTrial: { days: 14, seats: 5 } };
    const stripe = createStripeStub({ subscriptionStatus: "past_due", quantity: 1 });
    stripe.state.created = true;
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ stripeCustomerId: CUSTOMER_ID })
      .where(eq(authTables.organizations.id, ORG_ID));
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({
        plans: [seatedPlan],
        seatBilling: true,
      }),
    });
    await billing.syncStripeData({ customerId: CUSTOMER_ID });

    const adjusted = await billing.adjustBillableSeats({
      organizationId: ORG_ID,
      role: "member",
      delta: 1,
    });
    expect(adjusted.isErr()).toBe(true);
    if (adjusted.isErr()) expect(adjusted.error.code).toBe("FORBIDDEN");
  });

  it("snaps Stripe quantity to billable Memberships when Trial converts", async () => {
    const seatedPlan: StripePlan = { ...plan, freeTrial: { days: 14, seats: 5 } };
    const stripe = createStripeStub({ quantity: 5, subscriptionStatus: "active" });
    stripe.state.created = true;
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ stripeCustomerId: CUSTOMER_ID })
      .where(eq(authTables.organizations.id, ORG_ID));
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({
        plans: [seatedPlan],
        seatBilling: true,
      }),
    });

    const result = await billing.processEvent(trialConvertedEvent());
    expect(result.isOk()).toBe(true);
    expect(stripe.subscriptions.update).toHaveBeenCalledWith(
      "sub_trial",
      expect.objectContaining({
        items: [expect.objectContaining({ quantity: 1 })],
      })
    );
  });

  it("cancels the Stripe Subscription when the Organization is deleted", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const canceled = await billing.cancelOrganizationSubscription({ organizationId: ORG_ID });
    expect(canceled.isOk()).toBe(true);
    expect(stripe.subscriptions.cancel).toHaveBeenCalledWith("sub_trial");
  });

  it("uses freeTrial.seats as Trial Stripe quantity when Seat billing is on", async () => {
    const seatedPlan: StripePlan = { ...plan, freeTrial: { days: 14, seats: 5 } };
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({
        plans: [seatedPlan],
        seatBilling: true,
      }),
    });

    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    expect(stripe.subscriptions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [{ price: PRICE_ID, quantity: 5 }],
      })
    );
  });

  it("does not change Stripe quantity for Trial decreases when Seat billing is on", async () => {
    const seatedPlan: StripePlan = { ...plan, freeTrial: { days: 14, seats: 5 } };
    const stripe = createStripeStub({ quantity: 5 });
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({
        plans: [seatedPlan],
        seatBilling: true,
      }),
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const adjusted = await billing.adjustBillableSeats({
      organizationId: ORG_ID,
      role: "member",
      delta: -1,
    });
    expect(adjusted.isOk()).toBe(true);
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
  });

  it("updates Stripe quantity before a paid Membership increase", async () => {
    const seatedPlan: StripePlan = { ...plan, freeTrial: { days: 14, seats: 5 } };
    const stripe = createStripeStub({ subscriptionStatus: "active", quantity: 1 });
    stripe.state.created = true;
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ stripeCustomerId: CUSTOMER_ID })
      .where(eq(authTables.organizations.id, ORG_ID));
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({
        plans: [seatedPlan],
        seatBilling: true,
      }),
    });
    await billing.syncStripeData({ customerId: CUSTOMER_ID });

    const adjusted = await billing.adjustBillableSeats({
      organizationId: ORG_ID,
      role: "member",
      delta: 1,
    });
    expect(adjusted.isOk()).toBe(true);
    expect(stripe.subscriptions.update).toHaveBeenCalledWith(
      "sub_trial",
      expect.objectContaining({
        items: [expect.objectContaining({ quantity: 2 })],
      })
    );
  });

  it("Checkouts quantity 1 when Seat billing is off and there is no Subscription", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({ trialPlanName: {} }),
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const checkout = await billing.createCheckoutSession(
      { priceId: PRICE_ID },
      {
        organizationId: ORG_ID,
        memberId: MEMBER_ID,
        organizationRole: "owner",
        email: USER_EMAIL,
      }
    );
    expect(checkout.isOk()).toBe(true);
    expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [{ price: PRICE_ID, quantity: 1 }],
        metadata: { organizationId: ORG_ID, memberId: MEMBER_ID },
        subscription_data: {
          metadata: { organizationId: ORG_ID, memberId: MEMBER_ID },
        },
      })
    );
  });

  it("overlays checkoutSessionCreate onto Kernel Checkout params", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({ trialPlanName: {} }),
      checkoutSessionCreate: {
        tax_id_collection: { enabled: true, required: "if_supported" },
        metadata: { campaign: "spring" },
      },
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const checkout = await billing.createCheckoutSession(
      { priceId: PRICE_ID },
      {
        organizationId: ORG_ID,
        memberId: MEMBER_ID,
        organizationRole: "owner",
        email: USER_EMAIL,
      }
    );
    expect(checkout.isOk()).toBe(true);
    expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tax_id_collection: { enabled: true, required: "if_supported" },
        line_items: [{ price: PRICE_ID, quantity: 1 }],
        metadata: { organizationId: ORG_ID, memberId: MEMBER_ID, campaign: "spring" },
        subscription_data: {
          metadata: { organizationId: ORG_ID, memberId: MEMBER_ID },
        },
      })
    );
  });

  it("lets checkoutSessionCreate replace Kernel line_items", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({ trialPlanName: {} }),
      checkoutSessionCreate: {
        line_items: [{ price: PRICE_USD_YEAR, quantity: 3 }],
      },
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const checkout = await billing.createCheckoutSession(
      { priceId: PRICE_ID },
      {
        organizationId: ORG_ID,
        memberId: MEMBER_ID,
        organizationRole: "owner",
        email: USER_EMAIL,
      }
    );
    expect(checkout.isOk()).toBe(true);
    expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [{ price: PRICE_USD_YEAR, quantity: 3 }],
      })
    );
  });

  it("overlays billingPortalSessionCreate onto Kernel Portal params", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      billingPortalSessionCreate: { locale: "auto" },
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const portal = await billing.createBillingPortalSession({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      organizationRole: "owner",
      email: USER_EMAIL,
    });
    expect(portal.isOk()).toBe(true);
    expect(stripe.billingPortal.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        customer: CUSTOMER_ID,
        locale: "auto",
      })
    );
  });

  it("upserts the Organization Subscription instead of inserting a duplicate after cancel", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    await billing.cancelOrganizationSubscription({ organizationId: ORG_ID });

    const deleted = await billing.processEvent({
      id: "evt_deleted",
      type: "customer.subscription.deleted",
      data: { object: { customer: CUSTOMER_ID, id: "sub_trial" } },
    } as Stripe.Event);
    expect(deleted.isOk()).toBe(true);

    const orm = drizzle(client, { schema: { subscriptions: billingTables.subscriptions } });
    const rows = await orm.select().from(billingTables.subscriptions);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("canceled");
    expect(rows[0]?.referenceId).toBe(ORG_ID);
  });

  it("creates a distinct Stripe Customer per Organization", async () => {
    const stripe = createStripeStub({});
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm.insert(authTables.organizations).values({
      id: "org_other",
      name: "Other",
    });
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({ trialPlanName: {} }),
    });

    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    await billing.createOrganizationHook({
      organizationId: "org_other",
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    expect(stripe.customers.create).toHaveBeenCalledTimes(2);
    expect(stripe.customers.list).not.toHaveBeenCalled();
  });

  it("does not block Membership changes when Seat billing is on and there is no Subscription", async () => {
    const seatedPlan: StripePlan = { ...plan, freeTrial: { days: 14, seats: 5 } };
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({
        plans: [seatedPlan],
        seatBilling: true,
      }),
    });

    const adjusted = await billing.adjustBillableSeats({
      organizationId: ORG_ID,
      role: "member",
      delta: 1,
    });
    expect(adjusted.isOk()).toBe(true);
    expect(adjusted._unsafeUnwrap()).toBe(false);
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
  });

  it("does not change Stripe quantity when a Role change stays billable", async () => {
    const seatedPlan: StripePlan = { ...plan, freeTrial: { days: 14, seats: 5 } };
    const stripe = createStripeStub({ subscriptionStatus: "active", quantity: 2 });
    stripe.state.created = true;
    const orm = drizzle(client, {
      schema: { organizations: authTables.organizations, members: authTables.members },
    });
    await orm
      .update(authTables.organizations)
      .set({ stripeCustomerId: CUSTOMER_ID })
      .where(eq(authTables.organizations.id, ORG_ID));
    await orm.insert(authTables.members).values({
      id: "member_admin",
      organizationId: ORG_ID,
      email: "admin@example.com",
      name: "Admin",
      role: "admin",
    });
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({
        plans: [seatedPlan],
        seatBilling: true,
      }),
    });
    await billing.syncStripeData({ customerId: CUSTOMER_ID });

    const adjusted = await billing.adjustBillableSeatsForRoleChange({
      organizationId: ORG_ID,
      fromRole: "admin",
      toRole: "member",
    });
    expect(adjusted.isOk()).toBe(true);
    expect(adjusted._unsafeUnwrap()).toBe(false);
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
  });

  it("starts Trial on the default Price of the Organization currency", async () => {
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ currency: "pln" })
      .where(eq(authTables.organizations.id, ORG_ID));
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });

    const result = await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    expect(result.isOk()).toBe(true);
    expect(stripe.subscriptions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [expect.objectContaining({ price: PRICE_PLN_MONTH })],
        trial_period_days: 7,
      })
    );
  });

  it("creates Trial on a yearly default Price", async () => {
    const yearlyPlan: StripePlan = {
      name: "pro",
      products: {
        usd: {
          id: "prod_usd",
          defaultPriceId: PRICE_ID,
          prices: [{ priceId: PRICE_ID, interval: "year", intervalCount: 1, unitAmount: 34800 }],
        },
      },
      freeTrial: { days: 15 },
    };
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({ plans: [yearlyPlan], trialPlanName: { usd: "pro" } }),
    });

    const result = await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    expect(result.isOk()).toBe(true);
    expect(stripe.subscriptions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [{ price: PRICE_ID, quantity: 1 }],
        trial_period_days: 15,
      })
    );
  });

  it("skips Trial when the Organization currency has no Trial Plan", async () => {
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ currency: "cad" })
      .where(eq(authTables.organizations.id, ORG_ID));
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });

    const result = await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    expect(result.isOk()).toBe(true);
    expect(result._unsafeUnwrap()).toBe(true);
    expect(stripe.subscriptions.create).not.toHaveBeenCalled();
  });

  it("does not create Trial at Organization create when Trial requires a payment method", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({ trialRequiresPaymentMethod: true }),
    });

    const result = await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    expect(result.isOk()).toBe(true);
    expect(result._unsafeUnwrap()).toBe(true);
    expect(stripe.customers.create).toHaveBeenCalled();
    expect(stripe.subscriptions.create).not.toHaveBeenCalled();

    const accessible = await billing.getActiveSubscription(memberCtx());
    expect(accessible._unsafeUnwrap()).toBeNull();
  });

  it("Checkouts the default Trial Price with a card when Trial requires a payment method", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({ trialRequiresPaymentMethod: true }),
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const checkout = await billing.createCheckoutSession(
      { priceId: PRICE_USD_QUARTER },
      {
        organizationId: ORG_ID,
        memberId: MEMBER_ID,
        organizationRole: "owner",
        email: USER_EMAIL,
      }
    );
    expect(checkout.isOk()).toBe(true);
    expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        payment_method_collection: "always",
        line_items: [{ price: PRICE_ID, quantity: 1 }],
        subscription_data: expect.objectContaining({
          trial_period_days: 7,
          metadata: { organizationId: ORG_ID, memberId: MEMBER_ID },
        }),
      })
    );
  });

  it("Checkouts the Trial Price picked at sign-up instead of the default Price", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({ trialRequiresPaymentMethod: true }),
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
      trialPriceId: PRICE_USD_QUARTER,
    });
    expect(stripe.customers.create).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: {
          trialPriceId: PRICE_USD_QUARTER,
          organizationId: ORG_ID,
          memberId: MEMBER_ID,
        },
      })
    );
    expect(stripe.subscriptions.create).not.toHaveBeenCalled();

    const picked = await billing.getTrialPriceId(memberCtx());
    expect(picked._unsafeUnwrap()).toBe(PRICE_USD_QUARTER);

    const checkout = await billing.createCheckoutSession(
      { priceId: PRICE_ID },
      {
        organizationId: ORG_ID,
        memberId: MEMBER_ID,
        organizationRole: "owner",
        email: USER_EMAIL,
      }
    );
    expect(checkout.isOk()).toBe(true);
    expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [{ price: PRICE_USD_QUARTER, quantity: 1 }],
        subscription_data: expect.objectContaining({ trial_period_days: 7 }),
      })
    );
  });

  it("starts card-off Trial on the Trial Price picked at sign-up", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });

    const result = await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
      trialPriceId: PRICE_USD_QUARTER,
    });
    expect(result._unsafeUnwrap()).toBe(true);
    expect(stripe.subscriptions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [expect.objectContaining({ price: PRICE_USD_QUARTER })],
        trial_period_days: 7,
      })
    );
  });

  it("omits trial_period_days for a quarterly Price with freeTrialDays 0", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({
        plans: [perPriceTrialPlan()],
        trialPlanName: { usd: "pro" },
      }),
    });

    const result = await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
      trialPriceId: PRICE_USD_QUARTER,
    });
    expect(result._unsafeUnwrap()).toBe(true);
    expect(stripe.subscriptions.create).not.toHaveBeenCalled();
  });

  it("starts card-off Trial with plan days on the monthly default Price of a mixed catalog", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({
        plans: [perPriceTrialPlan()],
        trialPlanName: { usd: "pro" },
      }),
    });

    const result = await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    expect(result._unsafeUnwrap()).toBe(true);
    expect(stripe.subscriptions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [{ price: PRICE_ID, quantity: 1 }],
        trial_period_days: 14,
      })
    );
  });

  it("lets Price freeTrialDays win over plan freeTrial.days on Trial start", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({
        plans: [perPriceTrialPlan({ monthDays: 30, planDays: 14 })],
        trialPlanName: { usd: "pro" },
      }),
    });

    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    expect(stripe.subscriptions.create).toHaveBeenCalledWith(
      expect.objectContaining({ trial_period_days: 30 })
    );
  });

  it("lets Price freeTrialDays win over plan freeTrial.days on Checkout", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({
        plans: [perPriceTrialPlan({ monthDays: 30, planDays: 14 })],
        trialPlanName: { usd: "pro" },
        trialRequiresPaymentMethod: true,
      }),
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const checkout = await billing.createCheckoutSession(
      { priceId: PRICE_ID },
      {
        organizationId: ORG_ID,
        memberId: MEMBER_ID,
        organizationRole: "owner",
        email: USER_EMAIL,
      }
    );
    expect(checkout.isOk()).toBe(true);
    expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [{ price: PRICE_ID, quantity: 1 }],
        subscription_data: expect.objectContaining({ trial_period_days: 30 }),
      })
    );
  });

  it("still sends plan-level trial days for every Price when the catalog omits per-Price days", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });

    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
      trialPriceId: PRICE_USD_QUARTER,
    });
    expect(stripe.subscriptions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [expect.objectContaining({ price: PRICE_USD_QUARTER })],
        trial_period_days: 7,
      })
    );
  });

  it("Checkouts monthly default with trial days from a mixed catalog", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({
        plans: [perPriceTrialPlan()],
        trialPlanName: { usd: "pro" },
        trialRequiresPaymentMethod: true,
      }),
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const monthly = await billing.createCheckoutSession(
      { priceId: PRICE_USD_QUARTER },
      {
        organizationId: ORG_ID,
        memberId: MEMBER_ID,
        organizationRole: "owner",
        email: USER_EMAIL,
      }
    );
    expect(monthly.isOk()).toBe(true);
    expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [{ price: PRICE_ID, quantity: 1 }],
        subscription_data: expect.objectContaining({ trial_period_days: 14 }),
      })
    );
  });

  it("Checkouts the picked sign-up Price without trial_period_days when that Price sets 0", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({
        plans: [perPriceTrialPlan()],
        trialPlanName: { usd: "pro" },
        trialRequiresPaymentMethod: true,
      }),
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
      trialPriceId: PRICE_USD_QUARTER,
    });

    const checkout = await billing.createCheckoutSession(
      { priceId: PRICE_ID },
      {
        organizationId: ORG_ID,
        memberId: MEMBER_ID,
        organizationRole: "owner",
        email: USER_EMAIL,
      }
    );
    expect(checkout.isOk()).toBe(true);
    expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [{ price: PRICE_USD_QUARTER, quantity: 1 }],
        subscription_data: expect.not.objectContaining({
          trial_period_days: expect.anything(),
        }),
      })
    );
  });

  it("ignores a sign-up Price outside the Trial Plan of Organization currency", async () => {
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ currency: "pln" })
      .where(eq(authTables.organizations.id, ORG_ID));
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });

    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
      trialPriceId: PRICE_USD_QUARTER,
    });
    expect(stripe.customers.create).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: { organizationId: ORG_ID, memberId: MEMBER_ID },
      })
    );
    expect(stripe.subscriptions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [expect.objectContaining({ price: PRICE_PLN_MONTH })],
      })
    );
    expect((await billing.getTrialPriceId(memberCtx()))._unsafeUnwrap()).toBeNull();
  });

  it("resolves the currency of a Trial Plan Price", async () => {
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
    });

    expect(billing.trialPriceCurrency(PRICE_USD_QUARTER)).toBe("usd");
    expect(billing.trialPriceCurrency(PRICE_PLN_MONTH)).toBe("pln");
    expect(billing.trialPriceCurrency(PRICE_CAD_YEAR)).toBeUndefined();
    expect(billing.trialPriceCurrency("price_unknown")).toBeUndefined();
  });

  it("Checkouts the requested Trial Price with a card when no default Price is set", async () => {
    const noDefault: StripePlan = {
      name: "pro",
      products: {
        usd: {
          id: "prod_usd",
          prices: [
            { priceId: PRICE_ID, interval: "month", intervalCount: 1, unitAmount: 3900 },
            { priceId: PRICE_USD_QUARTER, interval: "month", intervalCount: 3, unitAmount: 9900 },
          ],
        },
      },
      freeTrial: { days: 7 },
    };
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({
        plans: [noDefault],
        trialPlanName: { usd: "pro" },
        trialRequiresPaymentMethod: true,
      }),
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const checkout = await billing.createCheckoutSession(
      { priceId: PRICE_USD_QUARTER },
      {
        organizationId: ORG_ID,
        memberId: MEMBER_ID,
        organizationRole: "owner",
        email: USER_EMAIL,
      }
    );
    expect(checkout.isOk()).toBe(true);
    expect(stripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        payment_method_collection: "always",
        line_items: [{ price: PRICE_USD_QUARTER, quantity: 1 }],
        subscription_data: expect.objectContaining({
          trial_period_days: 7,
        }),
      })
    );
  });

  it("refuses card-required Checkout of a Price from a different Plan", async () => {
    const otherPlan: StripePlan = {
      name: "team",
      products: {
        usd: {
          id: "prod_team_usd",
          prices: [
            { priceId: PRICE_TEAM_MONTH, interval: "month", intervalCount: 1, unitAmount: 9900 },
          ],
        },
      },
    };
    const noDefault: StripePlan = {
      name: "pro",
      products: {
        usd: {
          id: "prod_usd",
          prices: [{ priceId: PRICE_ID, interval: "month", intervalCount: 1, unitAmount: 3900 }],
        },
      },
      freeTrial: { days: 7 },
    };
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog({
        plans: [noDefault, otherPlan],
        trialPlanName: { usd: "pro" },
        trialRequiresPaymentMethod: true,
      }),
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const checkout = await billing.createCheckoutSession(
      { priceId: PRICE_TEAM_MONTH },
      {
        organizationId: ORG_ID,
        memberId: MEMBER_ID,
        organizationRole: "owner",
        email: USER_EMAIL,
      }
    );
    expect(checkout.isErr()).toBe(true);
    if (checkout.isErr()) expect(checkout.error.code).toBe("NOT_FOUND");
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("keeps a Trial that converts to paid", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const converted = await billing.processEvent(trialConvertedEvent());
    expect(converted.isOk()).toBe(true);
    expect(stripe.subscriptions.cancel).not.toHaveBeenCalled();
  });

  it("resolves a Plan from a quarterly Price on webhook sync", async () => {
    const stripe = createStripeStub({});
    stripe.state.created = true;
    stripe.state.priceId = PRICE_USD_QUARTER;
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ stripeCustomerId: CUSTOMER_ID })
      .where(eq(authTables.organizations.id, ORG_ID));
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });

    const synced = await billing.syncStripeData({ customerId: CUSTOMER_ID });
    expect(synced.isOk()).toBe(true);
    const accessible = await billing.getActiveSubscription(memberCtx());
    expect(accessible._unsafeUnwrap()?.plan).toBe("pro");
    expect(accessible._unsafeUnwrap()?.priceId).toBe(PRICE_USD_QUARTER);
    expect(accessible._unsafeUnwrap()?.intervalCount).toBe(3);
  });

  it("resolves a Plan from a Price on a second Product", async () => {
    const stripe = createStripeStub({});
    stripe.state.created = true;
    stripe.state.priceId = PRICE_PLN_MONTH;
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ stripeCustomerId: CUSTOMER_ID, currency: "pln" })
      .where(eq(authTables.organizations.id, ORG_ID));
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
    });

    const synced = await billing.syncStripeData({ customerId: CUSTOMER_ID });
    expect(synced.isOk()).toBe(true);
    const accessible = await billing.getActiveSubscription(memberCtx());
    expect(accessible._unsafeUnwrap()?.plan).toBe("pro");
    expect(accessible._unsafeUnwrap()?.priceId).toBe(PRICE_PLN_MONTH);
  });
});

describe("BillingService Billing Module admin", () => {
  let client: Pool;
  let outputDirectory: string;

  beforeEach(async () => {
    client = createTestPool();
    outputDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "m5kdev-billing-admin-"));
    await createTables(client);
    await seedOrg(client);
  });

  afterEach(async () => {
    await client.end();
    await fs.rm(outputDirectory, { recursive: true, force: true });
  });

  async function linkCustomer(): Promise<void> {
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ stripeCustomerId: CUSTOMER_ID })
      .where(eq(authTables.organizations.id, ORG_ID));
  }

  function boot(stripe: Stripe, overrides: Partial<ResolvedStripePlans> = {}) {
    return bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: catalog(overrides),
    });
  }

  it("refuses a full-price Subscription when the Customer has no payment method", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe);

    const refused = await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_USD_QUARTER },
      adminCtx()
    );
    expect(refused._unsafeUnwrapErr().code).toBe("BAD_REQUEST");
    expect(stripe.customers.create).not.toHaveBeenCalled();
    expect(stripe.subscriptions.create).not.toHaveBeenCalled();
  });

  it("refuses a full-price Subscription when the linked Customer has no card", async () => {
    await linkCustomer();
    const stripe = createStripeStub({});
    const billing = await boot(stripe);

    const refused = await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID },
      adminCtx()
    );
    expect(refused._unsafeUnwrapErr().code).toBe("BAD_REQUEST");
    expect(stripe.subscriptions.create).not.toHaveBeenCalled();
  });

  it("starts an Admin Trial with billable Membership quantity when Seat billing is on", async () => {
    const orm = drizzle(client, { schema: { members: authTables.members } });
    await orm.insert(authTables.members).values([
      { id: "member_a", organizationId: ORG_ID, email: "a@example.com", name: "A", role: "member" },
      { id: "member_b", organizationId: ORG_ID, email: "b@example.com", name: "B", role: "member" },
    ]);
    const stripe = createStripeStub({});
    const billing = await boot(stripe, {
      plans: [{ ...plan, freeTrial: { days: 7, seats: 5 } }],
      seatBilling: true,
    });

    const created = await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_USD_QUARTER, trialDays: 21 },
      adminCtx()
    );
    expect(created.isOk()).toBe(true);
    expect(stripe.subscriptions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [{ price: PRICE_USD_QUARTER, quantity: 3 }],
        trial_period_days: 21,
      })
    );
  });

  it("refuses a partial Coupon when the Customer has no payment method", async () => {
    const stripe = createStripeStub({ coupons: [HALF_OFF_COUPON] });
    const billing = await boot(stripe);

    const refused = await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID, couponId: "half_off" },
      adminCtx()
    );
    expect(refused._unsafeUnwrapErr().code).toBe("BAD_REQUEST");
    expect(stripe.subscriptions.create).not.toHaveBeenCalled();
  });

  it("creates a full-price Subscription when the Customer has a card", async () => {
    await linkCustomer();
    const stripe = createStripeStub({ customerDefaultPaymentMethod: "pm_card" });
    const billing = await boot(stripe);

    const created = await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_USD_QUARTER },
      adminCtx()
    );
    expect(created.isOk()).toBe(true);

    expect(stripe.customers.create).not.toHaveBeenCalled();
    const accessible = (await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap();
    expect(accessible?.status).toBe("active");
    expect(accessible?.priceId).toBe(PRICE_USD_QUARTER);
    expect(accessible?.memberId).toBe(MEMBER_ID);
    expect(accessible?.discounts ?? []).toHaveLength(0);
  });

  it("creates a 100% Coupon Subscription when the Customer has no payment method", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe);

    const created = await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID, couponId: "free_forever" },
      adminCtx()
    );
    expect(created.isOk()).toBe(true);
    expect(stripe.subscriptions.create).toHaveBeenCalledWith(
      expect.not.objectContaining({ trial_period_days: expect.anything() })
    );
    const accessible = (await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap();
    expect(accessible?.status).toBe("active");
    expect(accessible?.discounts).toEqual(["free_forever"]);
  });

  it("starts an Admin Trial with entered days on any catalog Price without a card", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe);

    const created = await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_USD_QUARTER, trialDays: 30 },
      adminCtx()
    );
    expect(created.isOk()).toBe(true);
    expect(stripe.subscriptions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        trial_period_days: 30,
        trial_settings: { end_behavior: { missing_payment_method: "cancel" } },
      })
    );
    const accessible = (await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap();
    expect(accessible?.status).toBe("trialing");
    expect(accessible?.priceId).toBe(PRICE_USD_QUARTER);
  });

  it("refuses a Trial and a Coupon together", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe);

    const refused = await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID, trialDays: 14, couponId: "free_forever" },
      adminCtx()
    );
    expect(refused._unsafeUnwrapErr().code).toBe("BAD_REQUEST");
    expect(stripe.subscriptions.create).not.toHaveBeenCalled();
  });

  it("lists the catalog environment and the Trial Plan days for each Organization", async () => {
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .insert(authTables.organizations)
      .values({ id: "org_cad", name: "Maple", currency: "cad" });
    const billing = await boot(createStripeStub({}), { environment: "sandbox" });

    const listed = (await billing.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    expect(listed.environment).toBe("sandbox");
    expect(listed.rows.find((row) => row.organizationId === ORG_ID)?.defaultTrialDays).toBe(7);
    expect(
      listed.rows.find((row) => row.organizationId === "org_cad")?.defaultTrialDays
    ).toBeNull();
  });

  it("lists defaultTrialDays from the Trial Plan default Price, not a sibling Price", async () => {
    const billing = await boot(createStripeStub({}), {
      plans: [perPriceTrialPlan({ monthDays: 14, quarterDays: 0, planDays: 14 })],
      trialPlanName: { usd: "pro" },
    });

    const listed = (await billing.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    expect(listed.rows.find((row) => row.organizationId === ORG_ID)?.defaultTrialDays).toBe(14);
  });

  it("lists defaultTrialDays as null when the Trial Plan default Price sets freeTrialDays 0", async () => {
    const noDefaultTrial: StripePlan = {
      name: "pro",
      products: {
        usd: {
          id: "prod_usd",
          defaultPriceId: PRICE_USD_QUARTER,
          prices: [
            {
              priceId: PRICE_ID,
              interval: "month",
              intervalCount: 1,
              unitAmount: 3900,
              freeTrialDays: 14,
            },
            {
              priceId: PRICE_USD_QUARTER,
              interval: "month",
              intervalCount: 3,
              unitAmount: 9900,
              freeTrialDays: 0,
            },
          ],
        },
      },
      freeTrial: { days: 14 },
    };
    const billing = await boot(createStripeStub({}), {
      plans: [noDefaultTrial],
      trialPlanName: { usd: "pro" },
    });

    const listed = (await billing.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    expect(listed.rows.find((row) => row.organizationId === ORG_ID)?.defaultTrialDays).toBeNull();
  });

  it("creates a Subscription with a Coupon and lists that Coupon on the Organization", async () => {
    await linkCustomer();
    const stripe = createStripeStub({
      customerDefaultPaymentMethod: "pm_card",
      coupons: [
        {
          id: "half_off",
          name: "Half off",
          percent_off: 50,
          duration: "repeating",
          duration_in_months: 3,
        },
      ],
    });
    const billing = await boot(stripe);

    const created = await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID, couponId: "half_off" },
      adminCtx()
    );
    expect(created.isOk()).toBe(true);

    const listed = (await billing.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    const row = listed.rows.find((item) => item.organizationId === ORG_ID);
    expect(row?.stripeCustomerId).toBe(CUSTOMER_ID);
    expect(row?.openSubscription).toBe(true);
    expect(row?.subscription?.status).toBe("active");
    expect(row?.coupon).toEqual({
      id: "half_off",
      name: "Half off",
      percentOff: 50,
      amountOff: null,
      currency: null,
      duration: "repeating",
      durationInMonths: 3,
      valid: true,
    });
  });

  it("shows an attached Coupon that Stripe no longer marks valid", async () => {
    await linkCustomer();
    const stripe = createStripeStub({
      customerDefaultPaymentMethod: "pm_card",
      coupons: [{ id: "launch", name: "Launch", percent_off: 20, valid: false }],
    });
    const billing = await boot(stripe);
    await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID, couponId: "launch" },
      adminCtx()
    );

    const listed = (await billing.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    expect(listed.rows[0]?.coupon?.name).toBe("Launch");
    expect(listed.rows[0]?.coupon?.percentOff).toBe(20);
  });

  it("lists Coupons from the Stripe account", async () => {
    const stripe = createStripeStub({
      coupons: [
        { id: "free_forever", percent_off: 100 },
        { id: "expired", percent_off: 10, valid: false },
      ],
    });
    const billing = await boot(stripe);

    const coupons = (await billing.listAdminCoupons(undefined, adminCtx()))._unsafeUnwrap();
    expect(coupons.map((coupon) => coupon.id)).toEqual(["free_forever"]);
  });

  it("refuses a Price until Organization currency is set, then creates on that currency", async () => {
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ currency: null })
      .where(eq(authTables.organizations.id, ORG_ID));
    const stripe = createStripeStub({});
    const billing = await boot(stripe);

    const refused = await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_PLN_MONTH },
      adminCtx()
    );
    expect(refused._unsafeUnwrapErr().code).toBe("BAD_REQUEST");

    const set = await billing.setAdminOrganizationCurrency(
      { organizationId: ORG_ID, currency: "pln" },
      adminCtx()
    );
    expect(set.isOk()).toBe(true);

    const created = await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_PLN_MONTH, trialDays: 14 },
      adminCtx()
    );
    expect(created.isOk()).toBe(true);
    const accessible = (await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap();
    expect(accessible?.priceId).toBe(PRICE_PLN_MONTH);
  });

  it("refuses to change an Organization currency that is already set", async () => {
    const billing = await boot(createStripeStub({}));

    const set = await billing.setAdminOrganizationCurrency(
      { organizationId: ORG_ID, currency: "pln" },
      adminCtx()
    );
    expect(set._unsafeUnwrapErr().code).toBe("CONFLICT");
  });

  it("refuses a currency that differs from the Owner's other live Organizations", async () => {
    const orm = drizzle(client, {
      schema: { organizations: authTables.organizations, members: authTables.members },
    });
    await orm
      .update(authTables.organizations)
      .set({ currency: null })
      .where(eq(authTables.organizations.id, ORG_ID));
    await orm
      .insert(authTables.organizations)
      .values({ id: "org_other", name: "Other", currency: "usd" });
    await orm.insert(authTables.members).values({
      id: "member_other_owner",
      organizationId: "org_other",
      userId: USER_ID,
      email: USER_EMAIL,
      name: "Pat",
      role: "owner",
    });
    const billing = await boot(createStripeStub({}));

    const mismatch = await billing.setAdminOrganizationCurrency(
      { organizationId: ORG_ID, currency: "pln" },
      adminCtx()
    );
    expect(mismatch._unsafeUnwrapErr().code).toBe("BAD_REQUEST");

    const matched = await billing.setAdminOrganizationCurrency(
      { organizationId: ORG_ID, currency: "usd" },
      adminCtx()
    );
    expect(matched.isOk()).toBe(true);
  });

  it("refuses a Price that does not match Organization currency", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe);

    const refused = await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_PLN_MONTH },
      adminCtx()
    );
    expect(refused._unsafeUnwrapErr().code).toBe("NOT_FOUND");
    expect(stripe.subscriptions.create).not.toHaveBeenCalled();
  });

  it("applies a Coupon to a Trial without changing Price and refuses a second Subscription", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe);
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const second = await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_USD_QUARTER },
      adminCtx()
    );
    expect(second._unsafeUnwrapErr().code).toBe("CONFLICT");

    const applied = await billing.applyAdminCoupon(
      { organizationId: ORG_ID, couponId: "free_forever" },
      adminCtx()
    );
    expect(applied.isOk()).toBe(true);
    expect(stripe.subscriptions.cancel).not.toHaveBeenCalled();

    const accessible = (await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap();
    expect(accessible?.status).toBe("trialing");
    expect(accessible?.priceId).toBe(PRICE_ID);
    expect(accessible?.discounts).toEqual(["free_forever"]);
  });

  it("replaces the Coupon instead of stacking a second one", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe);
    await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID, couponId: "free_forever" },
      adminCtx()
    );

    await billing.applyAdminCoupon({ organizationId: ORG_ID, couponId: "half_off" }, adminCtx());

    const accessible = (await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap();
    expect(accessible?.discounts).toEqual(["half_off"]);
  });

  it("removes the Coupon without canceling when there is no payment method", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe);
    await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID, couponId: "free_forever" },
      adminCtx()
    );

    const removed = await billing.removeAdminCoupon({ organizationId: ORG_ID }, adminCtx());
    expect(removed.isOk()).toBe(true);
    expect(stripe.subscriptions.cancel).not.toHaveBeenCalled();

    const accessible = (await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap();
    expect(accessible?.status).toBe("active");
    expect(accessible?.discounts ?? []).toHaveLength(0);
  });

  it("keeps past_due access when an invoice fails and there is no payment method", async () => {
    const stripe = createStripeStub({ subscriptionStatus: "past_due" });
    stripe.state.created = true;
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ stripeCustomerId: CUSTOMER_ID })
      .where(eq(authTables.organizations.id, ORG_ID));
    const billing = await boot(stripe);

    const processed = await billing.processEvent(invoicePaymentFailedEvent());
    expect(processed.isOk()).toBe(true);
    expect(stripe.subscriptions.cancel).not.toHaveBeenCalled();

    const accessible = (await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap();
    expect(accessible?.status).toBe("past_due");
  });

  it("cancels at period end or immediately", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe);
    await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID, couponId: "free_forever" },
      adminCtx()
    );

    const periodEnd = await billing.cancelAdminSubscription(
      { organizationId: ORG_ID, when: "period_end" },
      adminCtx()
    );
    expect(periodEnd.isOk()).toBe(true);
    expect(stripe.subscriptions.update).toHaveBeenCalledWith(
      "sub_trial",
      expect.objectContaining({ cancel_at_period_end: true })
    );

    const immediate = await billing.cancelAdminSubscription(
      { organizationId: ORG_ID, when: "immediate" },
      adminCtx()
    );
    expect(immediate.isOk()).toBe(true);
    expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()).toBeNull();
  });

  it("creates Seat billing quantity from billable Memberships", async () => {
    const orm = drizzle(client, { schema: { members: authTables.members } });
    await orm.insert(authTables.members).values([
      {
        id: "member_1",
        organizationId: ORG_ID,
        email: "m1@example.com",
        name: "M1",
        role: "member",
      },
      {
        id: "member_2",
        organizationId: ORG_ID,
        email: "m2@example.com",
        name: "M2",
        role: "member",
      },
    ]);
    const stripe = createStripeStub({});
    const billing = await boot(stripe, {
      plans: [{ ...plan, freeTrial: { days: 7, seats: 5 } }],
      seatBilling: true,
    });

    await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID, couponId: "free_forever" },
      adminCtx()
    );

    expect(stripe.subscriptions.create).toHaveBeenCalledWith(
      expect.objectContaining({ items: [{ price: PRICE_ID, quantity: 3 }] })
    );
  });

  it("creates a sandbox Customer without overriding the production Customer", async () => {
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ stripeCustomerId: "cus_live" })
      .where(eq(authTables.organizations.id, ORG_ID));
    const stripe = createStripeStub({});
    const billing = await boot(stripe, { environment: "sandbox" });

    const listedBefore = (
      await billing.listAdminOrganizationBilling({}, adminCtx())
    )._unsafeUnwrap();
    expect(listedBefore.rows[0]?.stripeCustomerId).toBeNull();

    const created = await billing.createAdminCustomer({ organizationId: ORG_ID }, adminCtx());
    expect(created.isOk()).toBe(true);
    const again = await billing.createAdminCustomer({ organizationId: ORG_ID }, adminCtx());
    expect(again.isOk()).toBe(true);
    expect(stripe.customers.create).toHaveBeenCalledTimes(1);

    const [organization] = await orm
      .select()
      .from(authTables.organizations)
      .where(eq(authTables.organizations.id, ORG_ID));
    expect(organization?.stripeCustomerId).toBe("cus_live");
    expect(organization?.stripeSandboxCustomerId).toBe(CUSTOMER_ID);

    const listed = (await billing.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    expect(listed.rows[0]?.stripeCustomerId).toBe(CUSTOMER_ID);
  });

  it("starts a cardless Trial when AdminActor sets allowCardlessTrial on a card-on catalog", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe, { trialRequiresPaymentMethod: true });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    expect(stripe.subscriptions.create).not.toHaveBeenCalled();
    expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()).toBeNull();

    const set = await billing.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: true },
      adminCtx()
    );
    expect(set.isOk()).toBe(true);
    expect(stripe.subscriptions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [{ price: PRICE_ID, quantity: 1 }],
        trial_period_days: 7,
      })
    );
    expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()?.status).toBe(
      "trialing"
    );
    const listed = (await billing.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    expect(listed.rows[0]?.allowCardlessTrial).toBe(true);
  });

  it("starts cardless Trial on the Trial Price picked at sign-up", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe, { trialRequiresPaymentMethod: true });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
      trialPriceId: PRICE_USD_QUARTER,
    });

    const set = await billing.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: true },
      adminCtx()
    );
    expect(set.isOk()).toBe(true);
    expect(stripe.subscriptions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [{ price: PRICE_USD_QUARTER, quantity: 1 }],
        trial_period_days: 7,
      })
    );
  });

  it("refuses allowCardlessTrial on a card-off catalog", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe);

    const refused = await billing.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: true },
      adminCtx()
    );
    expect(refused._unsafeUnwrapErr().code).toBe("BAD_REQUEST");
    expect(stripe.subscriptions.create).not.toHaveBeenCalled();
  });

  it("refuses allowCardlessTrial when the Trial Price has no days", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe, {
      trialRequiresPaymentMethod: true,
      plans: [perPriceTrialPlan({ monthDays: 0, planDays: 14 })],
      trialPlanName: { usd: "pro" },
    });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const refused = await billing.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: true },
      adminCtx()
    );
    expect(refused._unsafeUnwrapErr().code).toBe("BAD_REQUEST");
    expect(stripe.subscriptions.create).not.toHaveBeenCalled();
    const listed = (await billing.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    expect(listed.rows[0]?.allowCardlessTrial).toBe(false);
  });

  it("sets allowCardlessTrial on an open Subscription without creating another", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe, { trialRequiresPaymentMethod: true });
    await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID, trialDays: 14 },
      adminCtx()
    );
    expect(stripe.subscriptions.create).toHaveBeenCalledTimes(1);

    const set = await billing.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: true },
      adminCtx()
    );
    expect(set.isOk()).toBe(true);
    expect(stripe.subscriptions.create).toHaveBeenCalledTimes(1);
    const listed = (await billing.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    expect(listed.rows[0]?.allowCardlessTrial).toBe(true);
  });

  it("starts a cardless Trial while the Organization is billingExempt", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe, { trialRequiresPaymentMethod: true });
    await billing.setAdminBillingExempt(
      { organizationId: ORG_ID, billingExempt: true },
      adminCtx()
    );
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const set = await billing.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: true },
      adminCtx()
    );
    expect(set.isOk()).toBe(true);
    expect(stripe.subscriptions.create).toHaveBeenCalledTimes(1);
    expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()?.status).toBe(
      "trialing"
    );
  });

  it("keeps Trial access when clearing allowCardlessTrial and gates the Owner to add a payment method", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe, { trialRequiresPaymentMethod: true });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    await billing.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: true },
      adminCtx()
    );

    const cleared = await billing.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: false },
      adminCtx()
    );
    expect(cleared.isOk()).toBe(true);
    expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()).toEqual(
      expect.objectContaining({ status: "trialing", ownerMustAddPaymentMethod: false })
    );
    expect((await billing.getActiveSubscription(ownerCtx()))._unsafeUnwrap()).toEqual(
      expect.objectContaining({ status: "trialing", ownerMustAddPaymentMethod: true })
    );

    const reenabled = await billing.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: true },
      adminCtx()
    );
    expect(reenabled.isOk()).toBe(true);
    expect(stripe.subscriptions.create).toHaveBeenCalledTimes(1);
    expect((await billing.getActiveSubscription(ownerCtx()))._unsafeUnwrap()).toEqual(
      expect.objectContaining({ status: "trialing", ownerMustAddPaymentMethod: false })
    );
  });

  it("does not gate the Owner after an Admin Trial when allowCardlessTrial was never set", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe, { trialRequiresPaymentMethod: true });
    await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID, trialDays: 14 },
      adminCtx()
    );

    expect((await billing.getActiveSubscription(ownerCtx()))._unsafeUnwrap()).toEqual(
      expect.objectContaining({ status: "trialing", ownerMustAddPaymentMethod: false })
    );
  });

  it("does not create a second Stripe Trial when sync fails then Admin retries", async () => {
    const stripe = createStripeStub({ failSubscriptionListTimes: 1 });
    const billing = await boot(stripe, { trialRequiresPaymentMethod: true });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });

    const first = await billing.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: true },
      adminCtx()
    );
    expect(first.isErr()).toBe(true);
    expect(stripe.subscriptions.create).toHaveBeenCalledTimes(1);

    const retried = await billing.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: true },
      adminCtx()
    );
    expect(retried.isOk()).toBe(true);
    expect(stripe.subscriptions.create).toHaveBeenCalledTimes(1);
    expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()?.status).toBe(
      "trialing"
    );
  });

  it("keeps Trial access when Stripe Customer retrieve fails", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe, { trialRequiresPaymentMethod: true });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    await billing.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: true },
      adminCtx()
    );
    await billing.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: false },
      adminCtx()
    );
    (stripe.customers.retrieve as jest.Mock).mockRejectedValueOnce(new Error("stripe down"));

    const accessible = (await billing.getActiveSubscription(ownerCtx()))._unsafeUnwrap();
    expect(accessible?.status).toBe("trialing");
    expect(accessible?.ownerMustAddPaymentMethod).toBe(false);
  });

  it("does not start a second cardless Trial after the first is canceled", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe, { trialRequiresPaymentMethod: true });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    await billing.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: true },
      adminCtx()
    );
    await billing.cancelAdminSubscription(
      { organizationId: ORG_ID, when: "immediate" },
      adminCtx()
    );
    expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()).toBeNull();

    const refused = await billing.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: true },
      adminCtx()
    );
    expect(refused._unsafeUnwrapErr().code).toBe("CONFLICT");
    expect(stripe.subscriptions.create).toHaveBeenCalledTimes(1);
  });

  it("still lets AdminActor start a Trial with trialDays after cardless Trial is consumed", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe, { trialRequiresPaymentMethod: true });
    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    await billing.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: true },
      adminCtx()
    );
    await billing.cancelAdminSubscription(
      { organizationId: ORG_ID, when: "immediate" },
      adminCtx()
    );

    const created = await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID, trialDays: 21 },
      adminCtx()
    );
    expect(created.isOk()).toBe(true);
    expect(stripe.subscriptions.create).toHaveBeenCalledTimes(2);
    expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()?.status).toBe(
      "trialing"
    );
  });

  it("does not consume production cardless Trial when sandbox starts one", async () => {
    const sandboxStripe = createStripeStub({});
    const sandbox = await boot(sandboxStripe, {
      trialRequiresPaymentMethod: true,
      environment: "sandbox",
    });
    await sandbox.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    const sandboxSet = await sandbox.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: true },
      adminCtx()
    );
    expect(sandboxSet.isOk()).toBe(true);

    const productionStripe = createStripeStub({});
    const production = await boot(productionStripe, { trialRequiresPaymentMethod: true });
    await production.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    const productionSet = await production.setAdminAllowCardlessTrial(
      { organizationId: ORG_ID, allowCardlessTrial: true },
      adminCtx()
    );
    expect(productionSet.isOk()).toBe(true);
    expect(productionStripe.subscriptions.create).toHaveBeenCalledTimes(1);
  });

  it("lists billingExempt false for a new Organization", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe);

    const listed = (await billing.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    expect(listed.rows[0]?.billingExempt).toBe(false);
    expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()).toBeNull();
  });

  it("lets AdminActor set and clear billingExempt without a Subscription", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe);

    const set = await billing.setAdminBillingExempt(
      { organizationId: ORG_ID, billingExempt: true },
      adminCtx()
    );
    expect(set.isOk()).toBe(true);

    const listedExempt = (
      await billing.listAdminOrganizationBilling({}, adminCtx())
    )._unsafeUnwrap();
    expect(listedExempt.rows[0]?.billingExempt).toBe(true);
    expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()).toBeNull();

    const cleared = await billing.setAdminBillingExempt(
      { organizationId: ORG_ID, billingExempt: false },
      adminCtx()
    );
    expect(cleared.isOk()).toBe(true);
    const listedCleared = (
      await billing.listAdminOrganizationBilling({}, adminCtx())
    )._unsafeUnwrap();
    expect(listedCleared.rows[0]?.billingExempt).toBe(false);
  });

  it("lets AdminActor set billingExempt on an ACCESS_STATUS Organization", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe);
    await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID, couponId: "free_forever" },
      adminCtx()
    );

    const set = await billing.setAdminBillingExempt(
      { organizationId: ORG_ID, billingExempt: true },
      adminCtx()
    );
    expect(set.isOk()).toBe(true);
    const listed = (await billing.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    expect(listed.rows[0]?.billingExempt).toBe(true);
    expect(listed.rows[0]?.subscription?.status).toBe("active");
  });

  it("does not refuse Trial seat caps or update Stripe quantity while billingExempt", async () => {
    const seatedPlan: StripePlan = { ...plan, freeTrial: { days: 14, seats: 1 } };
    const stripe = createStripeStub({ quantity: 1 });
    const billing = await boot(stripe, {
      plans: [seatedPlan],
      seatBilling: true,
    });
    await billing.setAdminBillingExempt(
      { organizationId: ORG_ID, billingExempt: true },
      adminCtx()
    );

    const withoutSub = await billing.adjustBillableSeats({
      organizationId: ORG_ID,
      role: "member",
      delta: 1,
    });
    expect(withoutSub.isOk()).toBe(true);
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();

    await billing.createOrganizationHook({
      organizationId: ORG_ID,
      memberId: MEMBER_ID,
      email: USER_EMAIL,
    });
    const overTrialCap = await billing.adjustBillableSeats({
      organizationId: ORG_ID,
      role: "member",
      delta: 1,
    });
    expect(overTrialCap.isOk()).toBe(true);
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
  });

  it("does not update Stripe quantity on a paid Subscription while billingExempt", async () => {
    const stripe = createStripeStub({
      customerDefaultPaymentMethod: "pm_card",
      subscriptionStatus: "active",
    });
    const billing = await boot(stripe, {
      plans: [{ ...plan, freeTrial: { days: 7, seats: 5 } }],
      seatBilling: true,
    });
    await linkCustomer();
    await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID },
      adminCtx()
    );
    await billing.setAdminBillingExempt(
      { organizationId: ORG_ID, billingExempt: true },
      adminCtx()
    );

    const adjusted = await billing.adjustBillableSeats({
      organizationId: ORG_ID,
      role: "member",
      delta: 1,
    });
    expect(adjusted.isOk()).toBe(true);
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
  });

  it("does not snap Stripe quantity on Trial convert while billingExempt", async () => {
    const seatedPlan: StripePlan = { ...plan, freeTrial: { days: 14, seats: 5 } };
    const stripe = createStripeStub({ quantity: 5, subscriptionStatus: "active" });
    stripe.state.created = true;
    await linkCustomer();
    const billing = await boot(stripe, {
      plans: [seatedPlan],
      seatBilling: true,
    });
    await billing.setAdminBillingExempt(
      { organizationId: ORG_ID, billingExempt: true },
      adminCtx()
    );

    const result = await billing.processEvent(trialConvertedEvent());
    expect(result.isOk()).toBe(true);
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
  });

  it("does not snap Stripe quantity on Trial convert while billingExempt", async () => {
    const seatedPlan: StripePlan = { ...plan, freeTrial: { days: 14, seats: 5 } };
    const stripe = createStripeStub({ quantity: 5, subscriptionStatus: "active" });
    stripe.state.created = true;
    await linkCustomer();
    const billing = await boot(stripe, {
      plans: [seatedPlan],
      seatBilling: true,
    });
    await billing.setAdminBillingExempt(
      { organizationId: ORG_ID, billingExempt: true },
      adminCtx()
    );

    const result = await billing.processEvent(trialConvertedEvent());
    expect(result.isOk()).toBe(true);
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
  });

  it("creates an Admin Subscription while the Organization is billingExempt", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe);
    await billing.setAdminBillingExempt(
      { organizationId: ORG_ID, billingExempt: true },
      adminCtx()
    );

    const created = await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID, couponId: "free_forever" },
      adminCtx()
    );
    expect(created.isOk()).toBe(true);
    const accessible = (await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap();
    expect(accessible?.status).toBe("active");
  });

  it("refuses AdminActor Procedures for Owner and Member Actors", async () => {
    const stripe = createStripeStub({});
    const billing = await boot(stripe);

    for (const ctx of [ownerCtx(), memberCtx()]) {
      const created = await billing.createAdminSubscription(
        { organizationId: ORG_ID, priceId: PRICE_ID },
        ctx
      );
      expect(created._unsafeUnwrapErr().code).toBe("FORBIDDEN");
      const listed = await billing.listAdminCoupons(undefined, ctx);
      expect(listed._unsafeUnwrapErr().code).toBe("FORBIDDEN");
      const exempt = await billing.setAdminBillingExempt(
        { organizationId: ORG_ID, billingExempt: true },
        ctx
      );
      expect(exempt._unsafeUnwrapErr().code).toBe("FORBIDDEN");
      const cardless = await billing.setAdminAllowCardlessTrial(
        { organizationId: ORG_ID, allowCardlessTrial: true },
        ctx
      );
      expect(cardless._unsafeUnwrapErr().code).toBe("FORBIDDEN");
    }
    expect(stripe.subscriptions.create).not.toHaveBeenCalled();
  });

  it("hides a sandbox Subscription on production admin list and paywall", async () => {
    await insertOrgSubscription(client, { id: "sub_row_sandbox" });
    const billing = await boot(createStripeStub({}));

    const listed = (await billing.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    expect(listed.environment).toBe("production");
    expect(listed.rows[0]?.subscription).toBeNull();
    expect(listed.rows[0]?.openSubscription).toBe(false);
    expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()).toBeNull();
  });

  it("shows the sandbox Subscription on sandbox admin list and paywall", async () => {
    await insertOrgSubscription(client, { id: "sub_row_sandbox" });
    const billing = await boot(createStripeStub({}), { environment: "sandbox" });

    const listed = (await billing.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    expect(listed.environment).toBe("sandbox");
    expect(listed.rows[0]?.subscription?.stripeSubscriptionId).toBe("sub_sandbox");
    expect(listed.rows[0]?.subscription?.environment).toBe("sandbox");
    expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()?.status).toBe(
      "trialing"
    );
  });

  it("keeps production and sandbox Subscriptions as separate rows", async () => {
    await insertOrgSubscription(client, {
      id: "sub_row_live",
      environment: "production",
      stripeCustomerId: CUSTOMER_ID,
      stripeSubscriptionId: "sub_live",
      status: "active",
    });
    const stripe = createStripeStub({
      subscriptionStatus: "trialing",
      customerDefaultPaymentMethod: "pm_card",
    });
    const sandbox = await boot(stripe, { environment: "sandbox" });
    const created = await sandbox.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID, trialDays: 7 },
      adminCtx()
    );
    expect(created.isOk()).toBe(true);

    const production = await boot(createStripeStub({}), { environment: "production" });
    const listed = (await production.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    expect(listed.rows[0]?.subscription?.stripeSubscriptionId).toBe("sub_live");
    expect(listed.rows[0]?.subscription?.status).toBe("active");
    expect((await production.getActiveSubscription(memberCtx()))._unsafeUnwrap()?.status).toBe(
      "active"
    );

    const sandboxListed = (
      await sandbox.listAdminOrganizationBilling({}, adminCtx())
    )._unsafeUnwrap();
    expect(sandboxListed.rows[0]?.subscription?.id).not.toBe("sub_row_live");
    expect(sandboxListed.rows[0]?.subscription?.environment).toBe("sandbox");
    expect(sandboxListed.rows[0]?.subscription?.priceId).toBe(PRICE_ID);
  });

  it("allows production Checkout and Admin create while a sandbox Subscription is open", async () => {
    await insertOrgSubscription(client, { id: "sub_row_sandbox", status: "trialing" });
    const stripe = createStripeStub({ customerDefaultPaymentMethod: "pm_card" });
    const billing = await boot(stripe);

    const checkout = await billing.createCheckoutSession(
      { priceId: PRICE_ID },
      {
        organizationId: ORG_ID,
        memberId: MEMBER_ID,
        organizationRole: "owner",
        email: USER_EMAIL,
      }
    );
    expect(checkout.isOk()).toBe(true);

    const created = await billing.createAdminSubscription(
      { organizationId: ORG_ID, priceId: PRICE_ID, trialDays: 7 },
      adminCtx()
    );
    expect(created.isOk()).toBe(true);
    expect(
      (await billing.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap().rows[0]
        ?.subscription?.environment
    ).toBe("production");
  });

  it("cancels only the current-environment Stripe Subscription", async () => {
    await insertOrgSubscription(client, { id: "sub_row_sandbox", status: "trialing" });
    await insertOrgSubscription(client, {
      id: "sub_row_live",
      environment: "production",
      stripeCustomerId: CUSTOMER_ID,
      stripeSubscriptionId: "sub_live",
      status: "active",
    });
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ stripeCustomerId: CUSTOMER_ID })
      .where(eq(authTables.organizations.id, ORG_ID));
    const stripe = createStripeStub({});
    stripe.state.created = true;
    const billing = await boot(stripe);

    const canceled = await billing.cancelOrganizationSubscription({ organizationId: ORG_ID });
    expect(canceled.isOk()).toBe(true);
    expect(stripe.subscriptions.cancel).toHaveBeenCalledWith("sub_live");
    expect(stripe.subscriptions.cancel).not.toHaveBeenCalledWith("sub_sandbox");
  });

  it("leaves a null-environment Subscription unreadable until the current env claims it", async () => {
    await insertOrgSubscription(client, {
      id: "sub_row_orphan",
      environment: null,
      stripeCustomerId: CUSTOMER_ID,
      stripeSubscriptionId: "sub_trial",
      status: "trialing",
    });
    const production = await boot(createStripeStub({}));
    expect(
      (await production.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap().rows[0]
        ?.subscription
    ).toBeNull();

    const stripe = createStripeStub({});
    stripe.state.created = true;
    const sandbox = await boot(stripe, { environment: "sandbox" });
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ stripeSandboxCustomerId: CUSTOMER_ID })
      .where(eq(authTables.organizations.id, ORG_ID));

    const synced = await sandbox.syncStripeData({ customerId: CUSTOMER_ID });
    expect(synced.isOk()).toBe(true);
    const listed = (await sandbox.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    expect(listed.rows[0]?.subscription?.id).toBe("sub_row_orphan");
    expect(listed.rows[0]?.subscription?.environment).toBe("sandbox");
    expect(listed.rows[0]?.subscription?.stripeSubscriptionId).toBe("sub_trial");
  });

  it("does not overwrite a production Subscription when sandbox syncs Stripe", async () => {
    await insertOrgSubscription(client, {
      id: "sub_row_live",
      environment: "production",
      stripeCustomerId: CUSTOMER_ID,
      stripeSubscriptionId: "sub_live",
      status: "active",
      priceId: PRICE_USD_QUARTER,
    });
    const orm = drizzle(client, { schema: { organizations: authTables.organizations } });
    await orm
      .update(authTables.organizations)
      .set({ stripeSandboxCustomerId: CUSTOMER_ID })
      .where(eq(authTables.organizations.id, ORG_ID));
    const stripe = createStripeStub({});
    stripe.state.created = true;
    const sandbox = await boot(stripe, { environment: "sandbox" });

    const synced = await sandbox.syncStripeData({ customerId: CUSTOMER_ID });
    expect(synced.isOk()).toBe(true);

    const production = await boot(createStripeStub({}), { environment: "production" });
    const listed = (await production.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    expect(listed.rows[0]?.subscription?.id).toBe("sub_row_live");
    expect(listed.rows[0]?.subscription?.stripeSubscriptionId).toBe("sub_live");
    expect(listed.rows[0]?.subscription?.status).toBe("active");
    expect(listed.rows[0]?.subscription?.priceId).toBe(PRICE_USD_QUARTER);

    const sandboxListed = (
      await sandbox.listAdminOrganizationBilling({}, adminCtx())
    )._unsafeUnwrap();
    expect(sandboxListed.rows[0]?.subscription?.stripeSubscriptionId).toBe("sub_trial");
    expect(sandboxListed.rows[0]?.subscription?.environment).toBe("sandbox");
  });
});

const resourceCapabilities = defineCapabilities({
  "resources.analyze": booleanCapability(),
});
const typeOrbCapabilities = defineCapabilities({
  "apps.typeorb": booleanCapability(),
  "typeorb.publish": booleanCapability(),
});
const knowledgeCapabilities = defineCapabilities({
  "apps.knowledge": booleanCapability(),
});
const entitlementCatalog = defineBundles(
  composeCapabilities(resourceCapabilities, typeOrbCapabilities, knowledgeCapabilities),
  {
    "brain@1": ["resources.analyze"],
    "typeorb@1": ["apps.typeorb", "typeorb.publish", "resources.analyze"],
    "knowledge@1": ["apps.knowledge", "resources.analyze"],
  }
);

function entitledCatalog(overrides: Partial<ResolvedStripePlans> = {}): ResolvedStripePlans {
  return catalog({
    entitlements: entitlementCatalog,
    plans: [{ ...plan, bundles: ["typeorb@1"] }],
    ...overrides,
  });
}

describe("BillingService Organization Entitlements", () => {
  let client: Pool;
  let outputDirectory: string;

  beforeEach(async () => {
    client = createTestPool();
    outputDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "m5kdev-billing-entitlements-"));
    await createTables(client);
    await seedOrg(client);
  });

  afterEach(async () => {
    await client.end();
    await fs.rm(outputDirectory, { recursive: true, force: true });
  });

  it("authenticates and authorizes Organization access through the public Procedure", async () => {
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog(),
    });
    const memberAccess = await billing.getOrganizationAccess(undefined, memberCtx());
    expect(memberAccess._unsafeUnwrap()).toMatchObject({
      organizationId: ORG_ID,
      source: { kind: "none" },
      hasAccess: false,
    });
    const unauthenticated = await billing.getOrganizationAccess(undefined, { actor: null });
    expect(unauthenticated._unsafeUnwrapErr().code).toBe("UNAUTHORIZED");
    const missingOrganization = await billing.getOrganizationAccess(undefined, adminCtx());
    expect(missingOrganization._unsafeUnwrapErr().code).toBe("BAD_REQUEST");
    billing.grants = [];
    const denied = await billing.getOrganizationAccess(undefined, memberCtx());
    expect(denied._unsafeUnwrapErr().code).toBe("FORBIDDEN");
  });

  it("limits full-suite Test-plan capabilities to the entered product while neutral calls retain access", async () => {
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog({
        testPlans: [{ name: "Suite test", bundles: ["typeorb@1", "knowledge@1"] }],
        productBundles: { radar: ["knowledge@1"], horeka: ["typeorb@1"] },
      }),
    });
    await billing.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "Suite test" },
      adminCtx()
    );
    const registry = new ExperienceRegistry(experienceConfig);
    const denied = await billing.requireAll(
      memberCtx().actor,
      ["typeorb.publish"],
      registry.get("radar")
    );
    expect(denied.isErr()).toBe(true);
    if (denied.isOk()) throw new Error("Expected product denial");
    expect(denied.error.context).toMatchObject({ reason: "unsupported_product" });
    expect((await billing.requireAll(memberCtx().actor, ["typeorb.publish"])).isOk()).toBe(true);
  });

  it("enforces the entered product on capability-protected service Procedures", async () => {
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog({
        testPlans: [{ name: "Suite test", bundles: ["typeorb@1", "knowledge@1"] }],
        productBundles: { radar: ["knowledge@1"], horeka: ["typeorb@1"] },
      }),
    });
    await billing.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "Suite test" },
      adminCtx()
    );
    const service = createPublishService(billing, memberWriteAll);
    const registry = new ExperienceRegistry(experienceConfig);
    const denied = await service.publish(undefined, {
      ...memberCtx(),
      experience: registry.get("radar"),
    });
    expect(denied.isErr()).toBe(true);
    expect(denied.isErr() && denied.error.context).toMatchObject({ reason: "unsupported_product" });
    expect(
      (
        await service.publish(undefined, { ...memberCtx(), experience: registry.get("horeka") })
      ).isOk()
    ).toBe(true);
    expect((await service.publish(undefined, memberCtx())).isOk()).toBe(true);
    const restricted = createPublishService(billing, ownerWriteAll);
    const grantDenied = await restricted.publish(undefined, {
      ...memberCtx(),
      experience: registry.get("horeka"),
    });
    expect(grantDenied.isErr()).toBe(true);
    expect(grantDenied.isErr() && grantDenied.error.context).not.toMatchObject({
      kind: "entitlement",
    });
  });

  it("keeps partial product access usable and shares the same decisions with snapshots and alternate brands", async () => {
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog({
        testPlans: [{ name: "Basic test", bundles: ["brain@1"] }],
        productBundles: { radar: ["knowledge@1"], horeka: ["typeorb@1"] },
      }),
    });
    await billing.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "Basic test" },
      adminCtx()
    );
    const registry = new ExperienceRegistry(experienceConfig);
    for (const id of ["radar", "partner"] as const) {
      const ctx = { ...memberCtx(), experience: registry.get(id) };
      expect((await billing.getOrganizationAccess(undefined, ctx))._unsafeUnwrap()).toMatchObject({
        hasAccess: true,
        allowedCapabilities: ["resources.analyze"],
        experienceId: id,
      });
      const snapshot = (await billing.snapshot(ctx))._unsafeUnwrap();
      expect(snapshot.allowed).toEqual(["resources.analyze"]);
      expect(snapshot.capabilities["typeorb.publish"]).toMatchObject({
        allowed: false,
        reason: "unsupported_product",
      });
      expect(snapshot.capabilities["apps.knowledge"]).toMatchObject({
        allowed: false,
        reason: "missing_capability",
      });
    }
  });

  it("preserves unrestricted existing consumers without product mappings and denies unmapped products when opted in", async () => {
    const common = {
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
    };
    const testPlans = [{ name: "Suite test", bundles: ["typeorb@1", "knowledge@1"] }];
    const billing = await bootBilling({ ...common, catalog: entitledCatalog({ testPlans }) });
    await billing.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "Suite test" },
      adminCtx()
    );
    const experience = new ExperienceRegistry(experienceConfig).get("horeka");
    expect(
      (await billing.requireAll(memberCtx().actor, ["apps.knowledge"], experience)).isOk()
    ).toBe(true);
    const scoped = await bootBilling({
      ...common,
      catalog: entitledCatalog({ testPlans, productBundles: { radar: ["knowledge@1"] } }),
    });
    expect(
      (await scoped.requireAll(memberCtx().actor, ["typeorb.publish"], experience)).isErr()
    ).toBe(true);
    expect(
      (
        await scoped.getOrganizationAccess(undefined, { ...memberCtx(), experience })
      )._unsafeUnwrap().hasAccess
    ).toBe(false);
    expect((await scoped.requireAll(memberCtx().actor, ["typeorb.publish"])).isOk()).toBe(true);
  });

  it("assigns a Test plan without Stripe and supplies its real Organization access", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: entitledCatalog({
        testPlans: [{ name: "Knowledge test", bundles: ["knowledge@1"] }],
      }),
    });

    const assigned = await billing.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "Knowledge test" },
      adminCtx()
    );
    expect(assigned._unsafeUnwrap()).toMatchObject({
      organizationId: ORG_ID,
      source: { kind: "test_plan", planName: "Knowledge test" },
      hasAccess: true,
    });
    expect((await billing.requireAll(memberCtx().actor, ["apps.knowledge"])).isOk()).toBe(true);
    expect((await billing.requireAll(memberCtx().actor, ["typeorb.publish"])).isErr()).toBe(true);
    expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()).toBeNull();
    expect(stripe.customers.create).not.toHaveBeenCalled();
    expect(stripe.subscriptions.create).not.toHaveBeenCalled();
  });

  it.each(["Membership removal", "billable Role change"])(
    "maintains real paid quantity from five billed Members during Test-plan %s",
    async (operation) => {
      const stripe = createStripeStub({ subscriptionStatus: "active", quantity: 5 });
      stripe.state.created = true;
      const orm = drizzle(client);
      await orm
        .update(authTables.organizations)
        .set({ stripeCustomerId: CUSTOMER_ID })
        .where(eq(authTables.organizations.id, ORG_ID));
      await orm.insert(authTables.members).values(
        Array.from({ length: 4 }, (_, index) => ({
          id: `paid_member_${index}`,
          organizationId: ORG_ID,
          name: `Member ${index}`,
          role: "member",
        }))
      );
      await insertOrgSubscription(client, {
        id: "sub_paid",
        environment: "production",
        stripeCustomerId: CUSTOMER_ID,
        status: "active",
      });
      const billing = await bootBilling({
        client,
        templates: requiredTemplates,
        outputDirectory,
        stripe,
        catalog: entitledCatalog({
          seatBilling: true,
          trialPlanName: {},
          nonBillableRoleKeys: ["viewer"],
          testPlans: [{ name: "Knowledge test", bundles: ["knowledge@1"] }],
        }),
      });
      await billing.setAdminTestPlan(
        { organizationId: ORG_ID, testPlanName: "Knowledge test" },
        adminCtx()
      );
      expect(stripe.subscriptions.update).not.toHaveBeenCalled();
      // Auth calls these hooks before applying the Membership deletion/Role change.
      const adjusted =
        operation === "Membership removal"
          ? await billing.adjustBillableSeats({ organizationId: ORG_ID, role: "member", delta: -1 })
          : await billing.adjustBillableSeatsForRoleChange({
              organizationId: ORG_ID,
              fromRole: "member",
              toRole: "viewer",
            });
      expect(adjusted._unsafeUnwrap()).toBe(true);
      expect(stripe.subscriptions.update).toHaveBeenCalledTimes(1);
      expect(stripe.subscriptions.update).toHaveBeenCalledWith(
        "sub_trial",
        expect.objectContaining({
          items: [expect.objectContaining({ quantity: 4 })],
        })
      );
      expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()?.seats).toBe(4);
      await billing.getAdminProductAccess({ organizationId: ORG_ID }, adminCtx());
      await billing.setAdminTestPlan({ organizationId: ORG_ID, testPlanName: null }, adminCtx());
      expect(stripe.subscriptions.update).toHaveBeenCalledTimes(1);
      expect(stripe.subscriptions.create).not.toHaveBeenCalled();
      expect(stripe.subscriptions.cancel).not.toHaveBeenCalled();
    }
  );

  async function staleSeatBilling(status: "active" | "past_due" | "trialing") {
    const stripe = createStripeStub({ subscriptionStatus: status, quantity: 1 });
    stripe.state.created = true;
    await drizzle(client)
      .update(authTables.organizations)
      .set({ stripeCustomerId: CUSTOMER_ID })
      .where(eq(authTables.organizations.id, ORG_ID));
    await drizzle(client).insert(authTables.members).values({
      id: "viewer",
      organizationId: ORG_ID,
      name: "Viewer",
      role: "viewer",
    });
    await insertOrgSubscription(client, {
      id: "sub_real",
      environment: "production",
      stripeCustomerId: CUSTOMER_ID,
      status,
    });
    const options = { client, templates: requiredTemplates, outputDirectory, stripe };
    const config = entitledCatalog({
      seatBilling: true,
      trialPlanName: {},
      nonBillableRoleKeys: ["viewer"],
      plans: [{ ...plan, freeTrial: { days: 7, seats: 1 }, bundles: ["typeorb@1"] }],
    });
    const initial = await bootBilling({
      ...options,
      catalog: {
        ...config,
        testPlans: [{ name: "Retired test", bundles: ["knowledge@1"] }],
      },
    });
    await initial.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "Retired test" },
      adminCtx()
    );
    return { stripe, billing: await bootBilling({ ...options, catalog: config }) };
  }

  it.each(["Membership increase", "billable Role increase"])(
    "maintains real paid quantity with a retired Test plan during %s",
    async (operation) => {
      const { stripe, billing } = await staleSeatBilling("active");
      const adjusted =
        operation === "Membership increase"
          ? await billing.adjustBillableSeats({ organizationId: ORG_ID, role: "member", delta: 1 })
          : await billing.adjustBillableSeatsForRoleChange({
              organizationId: ORG_ID,
              fromRole: "viewer",
              toRole: "member",
            });
      expect(adjusted._unsafeUnwrap()).toBe(true);
      expect(stripe.subscriptions.update).toHaveBeenCalledTimes(1);
      expect(stripe.subscriptions.update).toHaveBeenCalledWith(
        "sub_trial",
        expect.objectContaining({
          items: [expect.objectContaining({ quantity: 2 })],
        })
      );
      expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()?.seats).toBe(2);
      expect((await billing.snapshot(memberCtx()))._unsafeUnwrapErr().code).toBe("BAD_REQUEST");
      expect(
        (await billing.requireAll(memberCtx().actor, ["apps.knowledge"]))._unsafeUnwrapErr().context
      ).toMatchObject({ kind: "test_plan" });
      expect(
        (
          await billing.getAdminProductAccess({ organizationId: ORG_ID }, adminCtx())
        )._unsafeUnwrap().access
      ).toMatchObject({
        state: "error",
        reason: "unknown_test_plan",
        testPlanName: "Retired test",
      });
      expect(
        (
          await billing.setAdminTestPlan({ organizationId: ORG_ID, testPlanName: null }, adminCtx())
        )._unsafeUnwrap().source
      ).toEqual({ kind: "subscription", planName: "pro" });
      expect(stripe.subscriptions.update).toHaveBeenCalledTimes(1);
    }
  );

  it.each(["past_due", "trialing"] as const)(
    "does not waive ordinary %s admission restrictions for a retired Test plan",
    async (status) => {
      const { stripe, billing } = await staleSeatBilling(status);
      const adjusted = await billing.adjustBillableSeats({
        organizationId: ORG_ID,
        role: "member",
        delta: 1,
      });
      expect(adjusted._unsafeUnwrapErr()).toMatchObject({
        code: "FORBIDDEN",
        message:
          status === "past_due"
            ? "Cannot add billed Memberships while past_due"
            : "Trial seat cap reached",
      });
      expect(stripe.subscriptions.update).not.toHaveBeenCalled();
    }
  );

  it("admits internal Test-plan Memberships without a real Subscription or Stripe writes", async () => {
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: entitledCatalog({
        seatBilling: true,
        trialPlanName: {},
        testPlans: [{ name: "Knowledge test", bundles: ["knowledge@1"] }],
      }),
    });
    await billing.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "Knowledge test" },
      adminCtx()
    );
    expect((await billing.requireAll(memberCtx().actor, ["apps.knowledge"]))._unsafeUnwrap()).toBe(
      true
    );
    expect(
      (
        await billing.adjustBillableSeats({ organizationId: ORG_ID, role: "member", delta: 1 })
      )._unsafeUnwrap()
    ).toBe(false);
    expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()).toBeNull();
    await billing.getAdminProductAccess({ organizationId: ORG_ID }, adminCtx());
    await billing.setAdminTestPlan({ organizationId: ORG_ID, testPlanName: null }, adminCtx());
    expect(stripe.customers.create).not.toHaveBeenCalled();
    expect(stripe.subscriptions.create).not.toHaveBeenCalled();
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
    expect(stripe.subscriptions.cancel).not.toHaveBeenCalled();
  });

  it("preserves legacy Seat exemption when a Test plan overrides effective access", async () => {
    const stripe = createStripeStub({ subscriptionStatus: "active", quantity: 5 });
    stripe.state.created = true;
    await drizzle(client)
      .update(authTables.organizations)
      .set({ stripeCustomerId: CUSTOMER_ID })
      .where(eq(authTables.organizations.id, ORG_ID));
    await insertOrgSubscription(client, {
      id: "sub_real",
      environment: "production",
      stripeCustomerId: CUSTOMER_ID,
      status: "active",
    });
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: entitledCatalog({
        seatBilling: true,
        trialPlanName: {},
        testPlans: [{ name: "Knowledge test", bundles: ["knowledge@1"] }],
      }),
    });
    await billing.setAdminBillingExempt(
      { organizationId: ORG_ID, billingExempt: true },
      adminCtx()
    );
    await billing.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "Knowledge test" },
      adminCtx()
    );
    expect(
      (await billing.getOrganizationAccess(undefined, memberCtx()))._unsafeUnwrap().source
    ).toEqual({
      kind: "test_plan",
      planName: "Knowledge test",
    });
    expect(
      (
        await billing.adjustBillableSeats({ organizationId: ORG_ID, role: "member", delta: -1 })
      )._unsafeUnwrap()
    ).toBe(false);
    expect((await billing.processEvent(trialConvertedEvent()))._unsafeUnwrap()).toBe(true);
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
    expect(stripe.state.quantity).toBe(5);
  });

  it("replaces Test-plan bundles and restores an unchanged paid Subscription on removal", async () => {
    await insertOrgSubscription(client, {
      id: "sub_real",
      environment: "production",
      status: "active",
    });
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: entitledCatalog({
        testPlans: [
          { name: "Knowledge test", bundles: ["knowledge@1"] },
          { name: "TypeOrb test", bundles: ["typeorb@1"] },
        ],
      }),
    });
    const before = (await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap();
    await billing.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "Knowledge test" },
      adminCtx()
    );
    expect((await billing.snapshot(memberCtx()))._unsafeUnwrap().allowed.sort()).toEqual([
      "apps.knowledge",
      "resources.analyze",
    ]);
    await billing.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "TypeOrb test" },
      adminCtx()
    );
    expect((await billing.snapshot(memberCtx()))._unsafeUnwrap().allowed.sort()).toEqual([
      "apps.typeorb",
      "resources.analyze",
      "typeorb.publish",
    ]);
    await billing.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "Knowledge test" },
      adminCtx()
    );
    const list = (await billing.listAdminOrganizationBilling({}, adminCtx()))._unsafeUnwrap();
    expect(list.rows[0]?.access.value.source).toEqual({
      kind: "test_plan",
      planName: "Knowledge test",
    });
    expect(list.rows[0]?.subscription?.id).toBe("sub_real");
    const removed = (
      await billing.setAdminTestPlan({ organizationId: ORG_ID, testPlanName: null }, adminCtx())
    )._unsafeUnwrap();
    expect(removed.source).toEqual({ kind: "subscription", planName: "pro" });
    expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()).toEqual(before);
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
    expect(stripe.subscriptions.cancel).not.toHaveBeenCalled();
  });

  it("takes precedence over legacy exemption and restores it only after Test-plan removal", async () => {
    await drizzle(client)
      .update(authTables.organizations)
      .set({ billingExempt: true })
      .where(eq(authTables.organizations.id, ORG_ID));
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog({
        testPlans: [{ name: "Knowledge test", bundles: ["knowledge@1"] }],
      }),
    });
    await billing.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "Knowledge test" },
      adminCtx()
    );
    expect((await billing.requireAll(memberCtx().actor, ["typeorb.publish"])).isErr()).toBe(true);
    const restored = (
      await billing.setAdminTestPlan({ organizationId: ORG_ID, testPlanName: null }, adminCtx())
    )._unsafeUnwrap();
    expect(restored.source).toEqual({ kind: "legacy_exemption" });
    expect((await billing.requireAll(memberCtx().actor, ["typeorb.publish"])).isOk()).toBe(true);
  });

  it("scopes Test-plan assignment to the Billing environment and restores no access when removed", async () => {
    const testPlans = [{ name: "Knowledge test", bundles: ["knowledge@1"] }];
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog({ testPlans }),
    });
    await billing.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "Knowledge test" },
      adminCtx()
    );
    const sandbox = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog({ environment: "sandbox", testPlans }),
    });
    expect(
      (await sandbox.getOrganizationAccess(undefined, memberCtx()))._unsafeUnwrap().source
    ).toEqual({
      kind: "none",
    });
    expect((await sandbox.requireAll(memberCtx().actor, ["apps.knowledge"])).isErr()).toBe(true);
    await sandbox.setAdminTestPlan({ organizationId: ORG_ID, testPlanName: null }, adminCtx());
    expect((await billing.requireAll(memberCtx().actor, ["apps.knowledge"])).isOk()).toBe(true);
    expect(
      (
        await billing.setAdminTestPlan({ organizationId: ORG_ID, testPlanName: null }, adminCtx())
      )._unsafeUnwrap().hasAccess
    ).toBe(false);
  });

  it("refuses Test-plan assignment by Members and Owners and rejects unknown plans", async () => {
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog({
        testPlans: [{ name: "Knowledge test", bundles: ["knowledge@1"] }],
      }),
    });
    for (const ctx of [memberCtx(), ownerCtx()]) {
      const denied = await billing.setAdminTestPlan(
        { organizationId: ORG_ID, testPlanName: "Knowledge test" },
        ctx
      );
      expect(denied.isErr() && denied.error.code).toBe("FORBIDDEN");
    }
    const unknown = await billing.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "missing" },
      adminCtx()
    );
    expect(unknown.isErr() && unknown.error.code).toBe("BAD_REQUEST");
    expect(
      (await billing.getOrganizationAccess(undefined, memberCtx()))._unsafeUnwrap().hasAccess
    ).toBe(false);
  });

  it("explains partial and available product access without contacting Stripe or hiding the real Subscription", async () => {
    await insertOrgSubscription(client, {
      id: "sub_real",
      environment: "production",
      status: "active",
    });
    const stripe = createStripeStub({});
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      experiences: experienceConfig,
      catalog: entitledCatalog({
        testPlans: [{ name: "Basic test", bundles: ["brain@1"] }],
        productBundles: { radar: ["knowledge@1"], horeka: ["brain@1"] },
      }),
    });
    await billing.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "Basic test" },
      adminCtx()
    );
    const details = (
      await billing.getAdminProductAccess({ organizationId: ORG_ID }, adminCtx())
    )._unsafeUnwrap();
    expect(details).toMatchObject({
      environment: "production",
      access: {
        state: "ready",
        value: {
          source: { kind: "test_plan", planName: "Basic test" },
          bundles: ["brain@1"],
          allowedCapabilities: ["resources.analyze"],
        },
      },
      subscription: { id: "sub_real", plan: "pro" },
    });
    expect(details.experiences.map(({ id, state }) => ({ id, state }))).toEqual([
      { id: "radar", state: "partial" },
      { id: "horeka", state: "available" },
      { id: "partner", state: "partial" },
    ]);
    expect(stripe.customers.retrieve).not.toHaveBeenCalled();
    expect(stripe.subscriptions.list).not.toHaveBeenCalled();
    expect(
      (await billing.getAdminProductAccess({ organizationId: ORG_ID }, ownerCtx())).isErr()
    ).toBe(true);
  });

  it("keeps paginated admin sources consistent with individual access across Organizations and environments", async () => {
    const orm = drizzle(client);
    await orm
      .update(authTables.organizations)
      .set({
        name: "Page Retired",
        createdAt: new Date("2026-01-01T00:00:00Z"),
      })
      .where(eq(authTables.organizations.id, ORG_ID));
    await orm.insert(authTables.organizations).values([
      { id: "org_test", name: "Page Test", createdAt: new Date("2026-01-02T00:00:00Z") },
      {
        id: "org_legacy",
        name: "Page Legacy",
        billingExempt: true,
        createdAt: new Date("2026-01-03T00:00:00Z"),
      },
      { id: "org_paid", name: "Page Paid", createdAt: new Date("2026-01-04T00:00:00Z") },
      { id: "org_none", name: "Page None", createdAt: new Date("2026-01-05T00:00:00Z") },
    ]);
    await orm.insert(billingTables.subscriptions).values([
      {
        id: "sub_paid",
        referenceId: "org_paid",
        environment: "production",
        plan: "pro",
        status: "active",
      },
      {
        id: "sub_canceled",
        referenceId: "org_legacy",
        environment: "production",
        plan: "pro",
        status: "canceled",
      },
      {
        id: "sub_other_environment",
        referenceId: "org_none",
        environment: "sandbox",
        plan: "pro",
        status: "active",
      },
    ]);
    const stripe = createStripeStub({});
    const options = { client, templates: requiredTemplates, outputDirectory, stripe };
    const initial = await bootBilling({
      ...options,
      catalog: entitledCatalog({
        testPlans: [
          { name: "Retired test", bundles: ["typeorb@1"] },
          { name: "Knowledge test", bundles: ["knowledge@1"] },
        ],
      }),
    });
    await initial.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "Retired test" },
      adminCtx()
    );
    await initial.setAdminTestPlan(
      { organizationId: "org_test", testPlanName: "Knowledge test" },
      adminCtx()
    );
    const billing = await bootBilling({
      ...options,
      catalog: entitledCatalog({
        testPlans: [{ name: "Knowledge test", bundles: ["knowledge@1"] }],
      }),
    });
    const sandbox = await bootBilling({
      ...options,
      catalog: entitledCatalog({
        environment: "sandbox",
        testPlans: [{ name: "Knowledge test", bundles: ["knowledge@1"] }],
      }),
    });
    await sandbox.setAdminTestPlan(
      { organizationId: "org_paid", testPlanName: "Knowledge test" },
      adminCtx()
    );
    const first = (
      await billing.listAdminOrganizationBilling({ q: "Page", page: 1, limit: 3 }, adminCtx())
    )._unsafeUnwrap();
    const second = (
      await billing.listAdminOrganizationBilling({ q: "Page", page: 2, limit: 3 }, adminCtx())
    )._unsafeUnwrap();
    expect(first.total).toBe(5);
    expect(first.rows.map((row) => row.organizationId)).toEqual([
      "org_none",
      "org_paid",
      "org_legacy",
    ]);
    expect(second.rows.map((row) => row.organizationId)).toEqual(["org_test", ORG_ID]);
    expect([...first.rows, ...second.rows]).toMatchObject([
      {
        access: { state: "ready", value: { source: { kind: "none" }, hasAccess: false } },
        subscription: null,
      },
      {
        access: { state: "ready", value: { source: { kind: "subscription", planName: "pro" } } },
        subscription: { id: "sub_paid" },
      },
      {
        access: { state: "ready", value: { source: { kind: "legacy_exemption" } } },
        subscription: { id: "sub_canceled" },
      },
      {
        access: {
          state: "ready",
          value: {
            source: { kind: "test_plan", planName: "Knowledge test" },
            allowedCapabilities: ["apps.knowledge", "resources.analyze"],
          },
        },
      },
      { access: { state: "error", reason: "unknown_test_plan", testPlanName: "Retired test" } },
    ]);
    for (const row of [...first.rows, ...second.rows]) {
      const details = (
        await billing.getAdminProductAccess({ organizationId: row.organizationId }, adminCtx())
      )._unsafeUnwrap();
      expect(row.access).toEqual(details.access);
      expect(row.subscription).toEqual(details.subscription);
    }
    await billing.setAdminTestPlan({ organizationId: "org_test", testPlanName: null }, adminCtx());
    const refreshed = (
      await billing.listAdminOrganizationBilling({ q: "Page Test" }, adminCtx())
    )._unsafeUnwrap();
    expect(refreshed.rows).toHaveLength(1);
    expect(refreshed.rows[0]?.access).toMatchObject({
      state: "ready",
      value: { source: { kind: "none" }, hasAccess: false },
    });
    expect(stripe.customers.retrieve).not.toHaveBeenCalled();
    expect(stripe.subscriptions.list).not.toHaveBeenCalled();
  });

  it("reports persistence failure as an error instead of denying or granting admin Product access", async () => {
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog({ seatBilling: true, trialPlanName: {} }),
    });
    // Remove only this disposable fixture's assignment table to simulate failed persistence.
    await client.query(`DROP TABLE "${process.env.DATABASE_SCHEMA}".billing_test_plan_assignments`);
    const listed = await billing.listAdminOrganizationBilling({}, adminCtx());
    expect(listed._unsafeUnwrapErr().code).toBe("INTERNAL_SERVER_ERROR");
    const details = await billing.getAdminProductAccess({ organizationId: ORG_ID }, adminCtx());
    expect(details._unsafeUnwrapErr().code).toBe("INTERNAL_SERVER_ERROR");
    const seats = await billing.adjustBillableSeats({
      organizationId: ORG_ID,
      role: "member",
      delta: 1,
    });
    expect(seats._unsafeUnwrapErr().code).toBe("INTERNAL_SERVER_ERROR");
  });

  it("fails safely when a stored Test plan has been removed from the catalog", async () => {
    await drizzle(client)
      .update(authTables.organizations)
      .set({ billingExempt: true })
      .where(eq(authTables.organizations.id, ORG_ID));
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog({
        testPlans: [{ name: "Knowledge test", bundles: ["knowledge@1"] }],
      }),
    });
    await billing.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "Knowledge test" },
      adminCtx()
    );
    const changed = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog(),
    });
    const denied = await changed.requireAll(memberCtx().actor, ["typeorb.publish"]);
    expect(denied.isErr() && denied.error.code).toBe("BAD_REQUEST");
    const snapshot = await changed.snapshot(memberCtx());
    expect(snapshot.isErr()).toBe(true);
    const listed = await changed.listAdminOrganizationBilling({}, adminCtx());
    expect(listed.isOk()).toBe(true);
    expect(listed._unsafeUnwrap().rows[0]?.access).toMatchObject({
      state: "error",
      reason: "unknown_test_plan",
      testPlanName: "Knowledge test",
    });
    await changed.setAdminTestPlan({ organizationId: ORG_ID, testPlanName: null }, adminCtx());
    expect((await changed.requireAll(memberCtx().actor, ["typeorb.publish"])).isOk()).toBe(true);
  });

  it("waives Test-plan Trial admission caps while reconciling actual conversion quantity from five to one", async () => {
    const stripe = createStripeStub({ quantity: 5, subscriptionStatus: "active" });
    stripe.state.created = true;
    await drizzle(client)
      .update(authTables.organizations)
      .set({ stripeCustomerId: CUSTOMER_ID })
      .where(eq(authTables.organizations.id, ORG_ID));
    await insertOrgSubscription(client, {
      id: "sub_trial",
      environment: "production",
      stripeCustomerId: CUSTOMER_ID,
      status: "trialing",
    });
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe,
      catalog: entitledCatalog({
        plans: [{ ...plan, freeTrial: { days: 7, seats: 1 }, bundles: ["typeorb@1"] }],
        seatBilling: true,
        testPlans: [{ name: "Knowledge test", bundles: ["knowledge@1"] }],
      }),
    });
    await billing.setAdminTestPlan(
      { organizationId: ORG_ID, testPlanName: "Knowledge test" },
      adminCtx()
    );
    expect(
      (
        await billing.adjustBillableSeats({ organizationId: ORG_ID, role: "member", delta: 1 })
      ).isOk()
    ).toBe(true);
    expect(stripe.subscriptions.update).not.toHaveBeenCalled();
    const converted = await billing.processEvent(trialConvertedEvent());
    expect(converted._unsafeUnwrap()).toBe(true);
    expect(stripe.subscriptions.update).toHaveBeenCalledTimes(1);
    expect(stripe.subscriptions.update).toHaveBeenCalledWith(
      "sub_trial",
      expect.objectContaining({
        items: [expect.objectContaining({ quantity: 1 })],
      })
    );
    expect((await billing.getActiveSubscription(memberCtx()))._unsafeUnwrap()?.seats).toBe(1);
  });

  it("throws when a Plan names an unknown Bundle", () => {
    const stripe = createStripeStub({});
    expect(() =>
      createBackendApp(
        {
          db: { client },
          schema: { ...authTables, ...billingTables },
          email: { mode: "store", from: "no-reply@example.com", outputDirectory },
        },
        [
          new EmailModule(requiredTemplates),
          new BillingModule(
            { stripe },
            entitledCatalog({ plans: [{ ...plan, bundles: ["missing@1"] }] })
          ),
        ] as const
      )
    ).toThrow("Plan pro names unknown Bundle missing@1");
  });

  it("denies Capabilities when the Organization has no ACCESS_STATUS Subscription", async () => {
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog(),
    });

    const denied = await billing.requireAll(memberCtx().actor, ["typeorb.publish"]);
    expect(denied.isErr()).toBe(true);
    if (denied.isOk()) throw new Error("expected denial");
    expect(denied.error.code).toBe("FORBIDDEN");
    expect(denied.error.context).toEqual({
      kind: "entitlement",
      capabilities: ["typeorb.publish"],
      reason: "no_subscription",
    });
  });

  it("allows Plan Bundles for an ACCESS_STATUS Subscription and denies the rest", async () => {
    await insertOrgSubscription(client, {
      id: "sub_entitled",
      environment: "production",
      stripeCustomerId: CUSTOMER_ID,
      stripeSubscriptionId: "sub_live",
      status: "active",
    });
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog(),
    });

    const allowed = await billing.requireAll(memberCtx().actor, [
      "apps.typeorb",
      "typeorb.publish",
      "resources.analyze",
    ]);
    expect(allowed.isOk()).toBe(true);

    const knowledge = await billing.requireAll(memberCtx().actor, ["apps.knowledge"]);
    expect(knowledge.isErr()).toBe(true);
    if (knowledge.isOk()) throw new Error("expected denial");
    expect(knowledge.error.context).toMatchObject({
      kind: "entitlement",
      capabilities: ["apps.knowledge"],
      reason: "missing_capability",
    });

    const snapshot = (await billing.snapshot(memberCtx()))._unsafeUnwrap();
    expect(snapshot.allowed).toEqual(
      expect.arrayContaining(["apps.typeorb", "typeorb.publish", "resources.analyze"])
    );
    expect(snapshot.allowed).not.toContain("apps.knowledge");
    expect(snapshot.capabilities["apps.knowledge"]?.reason).toBe("missing_capability");
    expect(snapshot.capabilities["typeorb.publish"]?.allowed).toBe(true);
    expect(Object.keys(snapshot).sort()).toEqual(["allowed", "capabilities", "organizationId"]);
    expect(JSON.stringify(snapshot)).not.toMatch(/price_|cus_|prod_/);
  });

  it("allows Trial ACCESS_STATUS Plan Bundles", async () => {
    await insertOrgSubscription(client, {
      id: "sub_trial_entitled",
      environment: "production",
      stripeCustomerId: CUSTOMER_ID,
      stripeSubscriptionId: "sub_trial",
      status: "trialing",
    });
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog(),
    });

    const allowed = await billing.requireAll(memberCtx().actor, ["typeorb.publish"]);
    expect(allowed.isOk()).toBe(true);
    const decided = (await billing.evaluate(memberCtx().actor, "typeorb.publish"))._unsafeUnwrap();
    expect(decided).toEqual({
      capability: "typeorb.publish",
      allowed: true,
      reason: "allowed",
    });
  });

  it("denies Capabilities when the Subscription is canceled", async () => {
    await insertOrgSubscription(client, {
      id: "sub_canceled",
      environment: "production",
      stripeCustomerId: CUSTOMER_ID,
      stripeSubscriptionId: "sub_dead",
      status: "canceled",
    });
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog(),
    });

    const denied = await billing.requireAll(memberCtx().actor, ["typeorb.publish"]);
    expect(denied.isErr()).toBe(true);
    if (denied.isOk()) throw new Error("expected denial");
    expect(denied.error.context).toMatchObject({ reason: "no_subscription" });
  });

  it("contributes no Capabilities when the Plan omits bundles", async () => {
    await insertOrgSubscription(client, {
      id: "sub_no_bundles",
      environment: "production",
      stripeCustomerId: CUSTOMER_ID,
      stripeSubscriptionId: "sub_live",
      status: "active",
    });
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog({ plans: [plan] }),
    });

    const denied = await billing.requireAll(memberCtx().actor, ["typeorb.publish"]);
    expect(denied.isErr()).toBe(true);
    if (denied.isOk()) throw new Error("expected denial");
    expect(denied.error.context).toMatchObject({
      kind: "entitlement",
      capabilities: ["typeorb.publish"],
      reason: "missing_capability",
    });
  });

  it("evaluate errors on an unknown Capability", async () => {
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog(),
    });

    const unknown = await billing.evaluate(memberCtx().actor, "not.a.capability");
    expect(unknown.isErr()).toBe(true);
    if (unknown.isOk()) throw new Error("expected error");
    expect(unknown.error.code).toBe("BAD_REQUEST");
  });

  it("allows every catalog Capability when billingExempt even without a Subscription", async () => {
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog(),
    });
    await billing.setAdminBillingExempt(
      { organizationId: ORG_ID, billingExempt: true },
      adminCtx()
    );

    const all = await billing.requireAll(memberCtx().actor, [
      "apps.knowledge",
      "typeorb.publish",
      "resources.analyze",
    ]);
    expect(all.isOk()).toBe(true);
  });

  it("does not use a sandbox ACCESS_STATUS for production Entitlements", async () => {
    await insertOrgSubscription(client, {
      id: "sub_sandbox",
      environment: "sandbox",
      status: "active",
    });
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog(),
    });

    const denied = await billing.requireAll(memberCtx().actor, ["typeorb.publish"]);
    expect(denied.isErr()).toBe(true);
    if (denied.isOk()) throw new Error("expected denial");
    expect(denied.error.context).toMatchObject({ reason: "no_subscription" });
  });

  it("errors on an unknown Capability instead of denying", async () => {
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog(),
    });

    const unknown = await billing.requireAll(memberCtx().actor, ["not.a.capability"]);
    expect(unknown.isErr()).toBe(true);
    if (unknown.isOk()) throw new Error("expected error");
    expect(unknown.error.code).toBe("BAD_REQUEST");
    expect(unknown.error.context).toMatchObject({
      kind: "entitlement",
      capabilities: ["not.a.capability"],
    });
  });

  it("denies Entitlements on the Procedure chain before Grants run", async () => {
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog(),
    });
    const service = createPublishService(billing, memberWriteAll);

    const denied = await service.publish(undefined, memberCtx());
    expect(denied.isErr()).toBe(true);
    if (denied.isOk()) throw new Error("expected denial");
    expect(denied.error.code).toBe("FORBIDDEN");
    expect(denied.error.context).toMatchObject({
      kind: "entitlement",
      capabilities: ["typeorb.publish"],
      reason: "no_subscription",
    });
  });

  it("still requires the resource Grant when the Organization is Entitled", async () => {
    await insertOrgSubscription(client, {
      id: "sub_entitled_grant",
      environment: "production",
      stripeCustomerId: CUSTOMER_ID,
      stripeSubscriptionId: "sub_live",
      status: "active",
    });
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog(),
    });
    const service = createPublishService(billing, ownerWriteAll);

    const denied = await service.publish(undefined, memberCtx());
    expect(denied.isErr()).toBe(true);
    if (denied.isOk()) throw new Error("expected grant denial");
    expect(denied.error.code).toBe("FORBIDDEN");
    expect(denied.error.context).not.toMatchObject({ kind: "entitlement" });
  });

  it("allows an Entitled Member who also has the resource Grant", async () => {
    await insertOrgSubscription(client, {
      id: "sub_entitled_ok",
      environment: "production",
      stripeCustomerId: CUSTOMER_ID,
      stripeSubscriptionId: "sub_live",
      status: "active",
    });
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog(),
    });
    const service = createPublishService(billing, memberWriteAll);

    const allowed = await service.publish(undefined, memberCtx());
    expect(allowed.isOk()).toBe(true);
    if (allowed.isErr()) throw new Error("expected allow");
    expect(allowed.value).toEqual({ published: true });
  });

  it("fails without OrganizationActor the same way other auth steps do", async () => {
    const billing = await bootBilling({
      client,
      templates: requiredTemplates,
      outputDirectory,
      stripe: createStripeStub({}),
      catalog: entitledCatalog(),
    });
    const service = createPublishService(billing, memberWriteAll);

    const denied = await service.publish(undefined, {
      actor: createServiceActor({ userId: USER_ID, userRole: "user" }),
      user: { id: USER_ID, email: USER_EMAIL, name: "Pat" },
      session: { id: "sess", userId: USER_ID },
    } as never);
    expect(denied.isErr()).toBe(true);
    if (denied.isOk()) throw new Error("expected auth failure");
    expect(denied.error.code).toBe("BAD_REQUEST");
  });
});

const memberWriteAll: ResourceGrant[] = [
  { action: "write", level: "organization", role: "member", access: "all" },
];
const ownerWriteAll: ResourceGrant[] = [
  { action: "write", level: "organization", role: "owner", access: "all" },
];

function createPublishService(billing: BillingService, grants: ResourceGrant[]) {
  class PublishService extends BillingPermissionService<
    Record<string, never>,
    { billing: BillingService }
  > {
    constructor() {
      super({} as Record<string, never>, { billing }, grants);
    }

    readonly publish = this.procedure("publish")
      .requireAuth("organization")
      .requireEntitlements(["typeorb.publish"])
      .access({ action: "write" })
      .handle(() => ok({ published: true }));
  }

  return new PublishService();
}
