import { eq } from "drizzle-orm";
import { err } from "neverthrow";
import Stripe from "stripe";
import { BILLING_WEBHOOK_SECRET, billingFixture } from "../../../test/billing.fixtures";
import { getErrorReporter, ServerError, setErrorReporter } from "../../../utils/errors";
import { subscriptions } from "../billing.db";

function webhookEvent({
  type = "customer.subscription.updated",
  object,
}: {
  readonly type?: Stripe.Event.Type;
  readonly object: unknown;
}): Record<string, unknown> {
  return { id: "evt_webhook", object: "event", type, livemode: false, data: { object } };
}

describe("Stripe webhook delivery", () => {
  const originalSecret = process.env.STRIPE_WEBHOOK_SECRET;
  beforeAll(() => {
    process.env.STRIPE_WEBHOOK_SECRET = BILLING_WEBHOOK_SECRET;
  });
  afterAll(() => {
    if (originalSecret === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
    else process.env.STRIPE_WEBHOOK_SECRET = originalSecret;
  });

  it.each(["mismatched", "malformed", "expired", "separate SDK module"])(
    "rejects a %s signature with HTTP 400 without reporting an internal error",
    async (kind) => {
      let stripe: Stripe | undefined;
      if (kind === "separate SDK module") {
        let StripeCopy = Stripe;
        jest.isolateModules(() => {
          StripeCopy = jest.requireActual<typeof Stripe>("stripe");
        });
        stripe = new StripeCopy("sk_test_local", {
          httpClient: StripeCopy.createFetchHttpClient(async () => {
            throw new Error("Unexpected external Stripe request");
          }),
        });
      }
      const f = await billingFixture({ shared: true, libs: stripe ? { stripe } : undefined });
      const previousReporter = getErrorReporter();
      const captureException = jest.fn(() => "local-error-id");
      setErrorReporter({ captureException });
      try {
        const body = webhookEvent({ object: f.recordSubscription("cus_one") });
        const signatures: Record<string, string> = {
          mismatched: f.signWebhook({ ...body, id: "evt_other" }),
          malformed: "not-a-stripe-signature",
          "separate SDK module": f.signWebhook({ ...body, id: "evt_other" }),
          expired: Stripe.webhooks.generateTestHeaderString({
            payload: JSON.stringify(body),
            secret: BILLING_WEBHOOK_SECRET,
            timestamp: Math.floor(Date.now() / 1000) - 600,
          }),
        };
        const response = await f.visit("api.example.test", "/stripe/webhook", {
          method: "POST",
          body,
          headers: { "stripe-signature": signatures[kind] },
        });
        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ message: "Invalid Stripe webhook signature" });
        expect(captureException).not.toHaveBeenCalled();
        expect(f.synced).toEqual([]);
        expect(await f.orm.select().from(subscriptions)).toEqual([]);
      } finally {
        setErrorReporter(previousReporter);
        await f.close();
      }
    }
  );

  it.each(["missing secret", "unexpected verifier failure"])(
    "keeps a %s retryable and reports it once",
    async (kind) => {
      const stripe = new Stripe("sk_test_local", {
        httpClient: Stripe.createFetchHttpClient(async () => {
          throw new Error("Unexpected external Stripe request");
        }),
      });
      const f = await billingFixture({ shared: true, libs: { stripe } });
      const previousReporter = getErrorReporter();
      const captureException = jest.fn(() => "local-error-id");
      setErrorReporter({ captureException });
      try {
        if (kind === "missing secret") delete process.env.STRIPE_WEBHOOK_SECRET;
        else {
          jest.spyOn(stripe.webhooks, "constructEvent").mockImplementationOnce(() => {
            throw new Error("Webhook verifier failed");
          });
        }
        const body = webhookEvent({ object: f.recordSubscription("cus_one") });
        const response = await f.visit("api.example.test", "/stripe/webhook", {
          method: "POST",
          body,
          headers: { "stripe-signature": f.signWebhook(body) },
        });
        expect(response.status).toBe(500);
        expect(captureException).toHaveBeenCalledTimes(1);
        expect(f.synced).toEqual([]);
        expect(await f.orm.select().from(subscriptions)).toEqual([]);
      } finally {
        process.env.STRIPE_WEBHOOK_SECRET = BILLING_WEBHOOK_SECRET;
        setErrorReporter(previousReporter);
        await f.close();
      }
    }
  );

  it.each<Stripe.Event.Type>([
    "customer.subscription.updated",
    "customer.subscription.trial_will_end",
    "payment_intent.succeeded",
  ])("acknowledges %s for an unlinked Customer without billing side effects", async (type) => {
    const f = await billingFixture({ shared: true });
    try {
      const body = webhookEvent({
        type,
        object:
          type === "payment_intent.succeeded"
            ? { object: "payment_intent", customer: "cus_other_app" }
            : f.recordSubscription("cus_other_app", "trialing"),
      });
      const response = await f.visit("api.example.test", "/stripe/webhook", {
        method: "POST",
        body,
        headers: { "stripe-signature": f.signWebhook(body) },
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ received: true });
      expect(f.synced).toEqual([]);
      expect(f.portalCreates).toEqual([]);
      expect(await f.orm.select().from(subscriptions)).toEqual([]);
    } finally {
      await f.close();
    }
  });

  it("ignores a Customer linked only in the other Stripe environment", async () => {
    const f = await billingFixture({ shared: true });
    try {
      const body = webhookEvent({ object: f.recordSubscription("cus_live_one") });
      const response = await f.visit("api.example.test", "/stripe/webhook", {
        method: "POST",
        body,
        headers: { "stripe-signature": f.signWebhook(body) },
      });
      expect(response.status).toBe(200);
      expect(f.synced).toEqual([]);
      expect(await f.orm.select().from(subscriptions)).toEqual([]);
    } finally {
      await f.close();
    }
  });

  it("still reconciles a linked Customer on repeated signed delivery", async () => {
    const f = await billingFixture({ shared: true });
    try {
      const subscription = f.recordSubscription("cus_one");
      const body = webhookEvent({ object: subscription });
      for (let attempt = 0; attempt < 2; attempt++) {
        const response = await f.visit("api.example.test", "/stripe/webhook", {
          method: "POST",
          body,
          headers: { "stripe-signature": f.signWebhook(body) },
        });
        expect(response.status).toBe(200);
      }
      expect(await f.orm.select().from(subscriptions)).toEqual([
        expect.objectContaining({
          referenceId: "org_one",
          environment: "sandbox",
          stripeCustomerId: "cus_one",
          stripeSubscriptionId: subscription.id,
          status: "active",
          priceId: "price_usd",
        }),
      ]);
      expect(f.synced).toEqual(["cus_one", "cus_one"]);
    } finally {
      await f.close();
    }
  });

  it("keeps manual synchronization strict for an unlinked Customer", async () => {
    const f = await billingFixture({ shared: true });
    try {
      const result = await f.billing.syncStripeData({ customerId: "cus_other_app" });
      expect(result.isErr()).toBe(true);
      if (result.isErr()) expect(result.error.code).toBe("NOT_FOUND");
    } finally {
      await f.close();
    }
  });

  it("keeps a failed Customer lookup retryable", async () => {
    const f = await billingFixture({ shared: true });
    try {
      jest
        .spyOn(f.built.modules.billing.repositories.billing, "getOrganizationByCustomerId")
        .mockResolvedValueOnce(
          err(new ServerError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" }))
        );
      const body = webhookEvent({ object: f.recordSubscription("cus_one") });
      const response = await f.visit("api.example.test", "/stripe/webhook", {
        method: "POST",
        body,
        headers: { "stripe-signature": f.signWebhook(body) },
      });
      expect(response.status).toBe(500);
      expect(f.synced).toEqual([]);
    } finally {
      await f.close();
    }
  });

  it("keeps a linked Customer's missing Stripe Subscription retryable", async () => {
    const f = await billingFixture({ shared: true });
    try {
      const body = webhookEvent({ object: { object: "subscription", customer: "cus_one" } });
      const response = await f.visit("api.example.test", "/stripe/webhook", {
        method: "POST",
        body,
        headers: { "stripe-signature": f.signWebhook(body) },
      });
      expect(response.status).toBe(500);
      expect(f.synced).toEqual(["cus_one"]);
      expect(
        await f.orm.select().from(subscriptions).where(eq(subscriptions.referenceId, "org_one"))
      ).toEqual([]);
    } finally {
      await f.close();
    }
  });
});
