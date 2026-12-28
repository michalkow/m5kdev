import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { ExperienceRegistryConfig } from "@m5kdev/commons/modules/app/experience.schema";
import type { ResolvedStripePlans } from "@m5kdev/commons/modules/billing/billing.types";
import { transformer } from "@m5kdev/commons/utils/trpc";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import Stripe from "stripe";
import { z } from "zod";
import { createBackendApp } from "../app";
import * as authTables from "../modules/auth/auth.db";
import { createBetterAuth } from "../modules/auth/auth.lib";
import { AuthModule } from "../modules/auth/auth.module";
import * as billingTables from "../modules/billing/billing.db";
import { BillingModule, type BillingModuleLibs } from "../modules/billing/billing.module";
import type { BillingService } from "../modules/billing/billing.service";
import { EmailModule } from "../modules/email/email.module";
import type { EmailService, EmailTemplates } from "../modules/email/email.service";
import { experienceConfig, prepareExperienceTables } from "./experience.fixtures";
import { createExperienceHttpFixture } from "./kernel-experience-http.fixtures";
import { createTestPool } from "./postgresql";

export const BILLING_WEBHOOK_SECRET = "whsec_local_recording_billing_test";
export const BILLING_SECRET = "billing-http-test-secret-at-least-thirty-two-characters";
export const billingSchema = { ...authTables, ...billingTables };
export const billingCatalog: ResolvedStripePlans = {
  environment: "sandbox",
  plans: [
    {
      name: "pro",
      products: {
        usd: {
          id: "prod_usd",
          defaultPriceId: "price_usd",
          prices: [{ priceId: "price_usd", interval: "month", intervalCount: 1, unitAmount: 3900 }],
        },
      },
    },
  ],
  trialPlanName: {},
  trialRequiresPaymentMethod: false,
  defaultCurrency: "usd",
  seatBilling: false,
  nonBillableRoleKeys: [],
};
const template = { id: "fixture", react: () => null };
export const billingTemplates: EmailTemplates = {
  accountDeletion: template,
  verification: template,
  waitlistConfirmation: template,
  passwordReset: template,
  systemWaitlistNotification: template,
  waitlistInvite: template,
  waitlistUserInvite: template,
  organizationInvite: template,
};

export async function billingFixture(
  options: {
    shared?: boolean;
    legacy?: boolean;
    secret?: string | null;
    libs?: Partial<BillingModuleLibs>;
    catalog?: ResolvedStripePlans;
    experiences?: ExperienceRegistryConfig;
    templates?: EmailTemplates;
    emailOptions?: ConstructorParameters<typeof EmailModule>[1];
    outputDirectory?: string;
  } = {}
) {
  const outputDirectory =
    options.outputDirectory ?? (await fs.mkdtemp(path.join(os.tmpdir(), "m5kdev-billing-http-")));
  const pool = createTestPool();
  const namespace = await prepareExperienceTables(pool, billingSchema);
  await pool.query(`CREATE UNIQUE INDEX billing_test_plan_organization_environment_unique
    ON "${namespace}".billing_test_plan_assignments (organization_id, environment)`);
  const orm = drizzle(pool, { schema: billingSchema });
  const password = await hashPassword("Original-Password-123");
  await orm.insert(authTables.users).values({
    id: "person",
    name: "Person",
    email: "person@example.test",
    emailVerified: true,
    role: "user",
  });
  await orm.insert(authTables.accounts).values({
    id: "credential",
    providerId: "credential",
    accountId: "person",
    userId: "person",
    password,
  });
  for (const id of ["one", "two"]) {
    await orm.insert(authTables.organizations).values({
      id: `org_${id}`,
      name: id,
      currency: "usd",
      locale: "en_GB",
      stripeSandboxCustomerId: `cus_${id}`,
      stripeCustomerId: `cus_live_${id}`,
    });
    await orm.insert(authTables.members).values({
      id: `member_${id}`,
      organizationId: `org_${id}`,
      userId: "person",
      email: "person@example.test",
      role: "owner",
    });
  }
  const creates: Stripe.Checkout.SessionCreateParams[] = [];
  const portalState = { failures: 0 };
  const sdk = new Stripe("sk_test_recording", {
    httpClient: Stripe.createFetchHttpClient(async () => {
      throw new Error("Unexpected external Stripe request");
    }),
  });
  const customers = new Map<
    string,
    Pick<Stripe.Customer, "id" | "email" | "metadata"> & {
      deleted: boolean;
      invoice_settings: Pick<Stripe.Customer.InvoiceSettings, "default_payment_method">;
    }
  >();
  for (const id of ["cus_one", "cus_two", "cus_live_one", "cus_live_two"])
    customers.set(id, {
      id,
      email: "person@example.test",
      deleted: false,
      metadata: {},
      invoice_settings: { default_payment_method: null },
    });
  const portalCreates: Stripe.BillingPortal.SessionCreateParams[] = [];
  const sessions = new Map<string, Stripe.Checkout.Session>();
  const subscriptions = new Map<string, Stripe.Subscription>();
  const retrieved: string[] = [];
  const synced: string[] = [];
  const stripe = {
    checkout: {
      sessions: {
        create: async (params: Stripe.Checkout.SessionCreateParams) => {
          const id = `cs_test_${creates.length + 1}`;
          creates.push(structuredClone(params));
          const result = {
            id,
            url: `https://checkout.stripe.com/c/pay/${id}`,
            customer: params.customer,
            metadata: params.metadata,
            status: "open",
            livemode: false,
            expires_at: Math.floor(Date.now() / 1000) + 86400,
          } as Stripe.Checkout.Session;
          sessions.set(id, result);
          return result;
        },
        retrieve: async (id: string) => {
          retrieved.push(id);
          const session = sessions.get(id);
          if (!session) throw new Error("Unknown Checkout Session");
          return session;
        },
      },
    },
    billingPortal: {
      sessions: {
        create: async (params: Stripe.BillingPortal.SessionCreateParams) => {
          portalCreates.push(structuredClone(params));
          if (portalState.failures > 0) {
            portalState.failures--;
            throw new Error("Recorded Portal failure");
          }
          return {
            id: `bps_${portalCreates.length}`,
            url: `https://billing.stripe.com/p/session/bps_${portalCreates.length}`,
          };
        },
      },
    },
    customers: {
      retrieve: async (id: string) => {
        const customer = customers.get(id);
        if (!customer) throw new Error("Unknown Customer");
        return customer;
      },
    },
    subscriptions: {
      list: async ({ customer }: { customer: string }) => {
        synced.push(customer);
        return { data: subscriptions.has(customer) ? [subscriptions.get(customer)] : [] };
      },
    },
    webhooks: sdk.webhooks,
  } as unknown as Stripe;
  const experiences: ExperienceRegistryConfig = options.experiences ?? experienceConfig;
  const apiHost = (id: string) =>
    options.shared ? "api.example.test" : new URL(experiences.definitions[id].apiOrigin).host;
  const app = options.legacy
    ? {
        name: "Legacy",
        urls: { web: "https://radar.example.test", api: "https://radar.example.test" },
      }
    : {
        experiences: {
          ...experiences,
          definitions: Object.fromEntries(
            Object.entries(experiences.definitions).map(([id, definition]) => [
              id,
              {
                ...definition,
                apiOrigin: options.shared ? `https://${apiHost(id)}` : definition.apiOrigin,
                ...(id === "radar" ? { aliases: ["https://alias-radar.example.test"] } : {}),
              },
            ])
          ),
        },
      };
  const secret = options.secret === undefined ? BILLING_SECRET : options.secret;
  const built = await (async () => {
    try {
      return createBackendApp(
        {
          db: { client: pool },
          schema: billingSchema,
          env: {
            APP_ENV: "local",
            APP_SLUG: "billing-http",
            BETTER_AUTH_SECRET: secret ?? undefined,
          },
          app: {
            ...app,
            locales: {
              defaultLocale: "en",
              locales: [
                { code: "en", displayName: "English" },
                { code: "en_GB", displayName: "English (UK)" },
              ],
            },
          },
          email: {
            mode: "store",
            from: "test@example.test",
            outputDirectory,
          },
          auth: {
            factory: ({ db, appConfig, experienceFlows, services }) =>
              createBetterAuth({
                orm: db.orm,
                schema: billingSchema,
                app: appConfig,
                experienceFlows,
                services: { email: services.email.email },
                options: { secret: secret ?? BILLING_SECRET, rateLimit: { enabled: false } },
              }),
          },
        },
        [
          new EmailModule(options.templates ?? billingTemplates, options.emailOptions),
          new BillingModule({ stripe, ...options.libs }, options.catalog ?? billingCatalog),
          new AuthModule(),
        ]
      );
    } catch (error) {
      await pool.end();
      throw error;
    }
  })();
  const { server, visit, login } = await createExperienceHttpFixture(built.express.app, apiHost);
  const activate = async (cookie: string, org = "one") => {
    const response = await visit(apiHost("radar"), "/api/auth/get-session", { cookie });
    const body = z.object({ session: z.object({ id: z.string() }) }).parse(await response.json());
    await orm
      .update(authTables.sessions)
      .set({
        activeOrganizationId: `org_${org}`,
        activeOrganizationMemberId: `member_${org}`,
        activeOrganizationRole: "owner",
      })
      .where(eq(authTables.sessions.id, body.session.id));
    return body.session.id as string;
  };
  const recordSubscription = (
    customer: string,
    status: Stripe.Subscription.Status = "active",
    id = `sub_${customer}`
  ) => {
    const now = Math.floor(Date.now() / 1000);
    const subscription = {
      id,
      customer,
      status,
      items: {
        data: [
          {
            id: `si_${id}`,
            quantity: 1,
            price: {
              id: "price_usd",
              unit_amount: 3900,
              recurring: { interval: "month", interval_count: 1 },
            },
            current_period_start: now,
            current_period_end: now + 86400,
          },
        ],
      },
      discounts: [],
      cancel_at_period_end: false,
      metadata: {},
      ...(status === "trialing"
        ? {
            default_payment_method: null,
            trial_start: now - 86400,
            trial_end: now + 3 * 86400,
            trial_settings: { end_behavior: { missing_payment_method: "cancel" } },
          }
        : {}),
    } as unknown as Stripe.Subscription;
    subscriptions.set(customer, subscription);
    return subscription;
  };
  const complete = (index = 0) => {
    const id = `cs_test_${index + 1}`;
    const session = sessions.get(id)!;
    session.status = "complete";
    const params = creates[index];
    const customer = String(params.customer);
    recordSubscription(customer, "active", `sub_${id}`);
    return String(params.success_url).replace("{CHECKOUT_SESSION_ID}", id);
  };
  const email: EmailService = built.modules.email.services.email;
  const billing: BillingService = built.modules.billing.services.billing;
  return {
    email,
    billing,
    built,
    pool,
    orm,
    visit,
    login,
    activate,
    apiHost,
    creates,
    portalCreates,
    portalState,
    customers,
    signWebhook: (body: unknown) =>
      sdk.webhooks.generateTestHeaderString({
        payload: JSON.stringify(body),
        secret: BILLING_WEBHOOK_SECRET,
      }),
    sessions,
    subscriptions,
    recordSubscription,
    retrieved,
    synced,
    complete,
    close: async () => {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      );
      await built.shutdown();
      await pool.end();
      if (!options.outputDirectory) await fs.rm(outputDirectory, { recursive: true, force: true });
    },
  };
}
export const billingQuery = (name: string) =>
  `/trpc/billing.${name}?input=${encodeURIComponent(JSON.stringify(transformer.serialize({})))}`;
export async function readBillingTRPC(response: Response) {
  const result = z.object({ result: z.object({ data: z.string() }) }).parse(await response.json());
  return transformer.deserialize(result.result.data);
}
