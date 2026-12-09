import {
  booleanCapability,
  defineBundles,
  defineCapabilities,
} from "@m5kdev/commons/modules/billing/billing.entitlements";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { sql } from "drizzle-orm";
import { createServiceActor } from "../../../base/base.actor";
import {
  billingCatalog,
  billingFixture,
  billingQuery,
  billingSchema,
  readBillingTRPC,
} from "../../../test/billing.fixtures";

const bundles = ["reports@1", "assistant@1", "shared@1"];
const productCatalog = {
  ...billingCatalog,
  entitlements: defineBundles(
    defineCapabilities({
      "reports.publish": booleanCapability(),
      "assistant.use": booleanCapability(),
      "resources.read": booleanCapability(),
    }),
    {
      "reports@1": ["reports.publish"],
      "assistant@1": ["assistant.use"],
      "shared@1": ["resources.read"],
    }
  ),
  productBundles: { radar: ["reports@1", "shared@1"], horeka: ["assistant@1", "shared@1"] },
  testPlans: [
    { name: "Suite test", bundles },
    { name: "Reports test", bundles: ["reports@1"] },
  ],
  plans: billingCatalog.plans.map((plan) => ({ ...plan, bundles })),
};

it.each([false, true])(
  "enforces product ceilings through real HTTP with full-suite access, shared capabilities, branding and neutral calls (shared API: %s)",
  async (shared) => {
    const f = await billingFixture({ shared, catalog: productCatalog });
    try {
      await f.orm.execute(
        sql`CREATE UNIQUE INDEX billing_test_plan_organization_environment_unique ON ${billingSchema.billingTestPlanAssignments} (organization_id, environment)`
      );
      const admin = { actor: createServiceActor({ userId: "internal-admin", userRole: "admin" }) };
      await f.billing.setAdminTestPlan(
        { organizationId: "org_one", testPlanName: "Suite test" },
        admin
      );
      const cookie = await f.login("radar");
      await f.activate(cookie);
      // Use the Kernel's actual methods/checker and authenticated context on a test-owned HTTP mount.
      const methods = f.built.trpc.methods;
      const router = methods.router({
        reports: methods.organizationProcedure
          .meta({ requiredCapabilities: ["reports.publish"] })
          .query(() => "reports"),
        assistant: methods.organizationProcedure
          .meta({ requiredCapabilities: ["assistant.use"] })
          .query(() => "assistant"),
        shared: methods.organizationProcedure
          .meta({ requiredCapabilities: ["resources.read"] })
          .query(() => "shared"),
      });
      f.built.express.app.use(
        "/product",
        createExpressMiddleware({ router, createContext: f.built.trpc.createContext })
      );
      const visit = (experience: "radar" | "horeka" | "partner", path: string) =>
        f.visit(f.apiHost(experience), path, {
          cookie,
          ...(shared ? { origin: `https://${experience}.example.test` } : {}),
        });
      for (const experience of ["radar", "partner"] as const) {
        expect((await visit(experience, "/product/reports")).status).toBe(200);
        expect((await visit(experience, "/product/assistant")).status).toBe(403);
        expect((await visit(experience, "/product/shared")).status).toBe(200);
        const snapshot = await visit(experience, billingQuery("getEntitlements"));
        expect(await readBillingTRPC(snapshot)).toMatchObject({
          experienceId: experience,
          allowed: ["reports.publish", "resources.read"],
          capabilities: { "assistant.use": { allowed: false, reason: "unsupported_product" } },
        });
      }
      expect((await visit("horeka", "/product/reports")).status).toBe(403);
      expect((await visit("horeka", "/product/assistant")).status).toBe(200);
      expect((await visit("horeka", "/product/shared")).status).toBe(200);
      if (shared) {
        // Shared API without Origin is an intentionally neutral authenticated API call.
        expect((await f.visit("api.example.test", "/product/reports", { cookie })).status).toBe(
          200
        );
        expect((await f.visit("api.example.test", "/product/assistant", { cookie })).status).toBe(
          200
        );
      }
      await f.billing.setAdminTestPlan(
        { organizationId: "org_one", testPlanName: "Reports test" },
        admin
      );
      expect((await visit("radar", "/product/reports")).status).toBe(200);
      expect((await visit("horeka", "/product/assistant")).status).toBe(403);
      const noProductAccess = await visit("horeka", billingQuery("getOrganizationAccess"));
      expect(await readBillingTRPC(noProductAccess)).toMatchObject({
        hasAccess: false,
        allowedCapabilities: [],
      });
      const stillAssigned = (
        await f.billing.listAdminOrganizationBilling({}, admin)
      )._unsafeUnwrap();
      expect(
        stillAssigned.rows.find((row) => row.organizationId === "org_one")?.access.value.source
      ).toEqual({ kind: "test_plan", planName: "Reports test" });
      // A real qualifying Subscription uses the same ceiling after Test-plan removal.
      f.recordSubscription("cus_one");
      await f.billing.syncStripeData({ customerId: "cus_one" });
      await f.billing.setAdminTestPlan({ organizationId: "org_one", testPlanName: null }, admin);
      expect((await visit("radar", "/product/reports")).status).toBe(200);
      expect((await visit("radar", "/product/assistant")).status).toBe(403);
      expect((await visit("horeka", "/product/assistant")).status).toBe(200);
    } finally {
      await f.close();
    }
  }
);
