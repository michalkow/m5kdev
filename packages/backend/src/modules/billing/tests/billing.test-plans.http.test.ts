import {
  booleanCapability,
  defineBundles,
  defineCapabilities,
} from "@m5kdev/commons/modules/billing/billing.entitlements";
import { transformer } from "@m5kdev/commons/utils/trpc";
import { eq, sql } from "drizzle-orm";
import {
  billingCatalog,
  billingFixture,
  billingQuery,
  billingSchema,
  readBillingTRPC,
} from "../../../test/billing.fixtures";

it("protects Test-plan assignment at HTTP and exposes real organization access without Stripe", async () => {
  const f = await billingFixture({
    catalog: {
      ...billingCatalog,
      entitlements: defineBundles(
        defineCapabilities({
          "reports.publish": booleanCapability(),
          "assistant.use": booleanCapability(),
        }),
        {
          "reports@1": ["reports.publish"],
          "assistant@1": ["assistant.use"],
        }
      ),
      testPlans: [{ name: "Reports test", bundles: ["reports@1"] }],
    },
  });
  try {
    // Disposable fixture tables derive columns from Drizzle; reproduce the compound constraint used by assignment upsert.
    await f.orm.execute(
      sql`CREATE UNIQUE INDEX billing_test_plan_organization_environment_unique ON ${billingSchema.billingTestPlanAssignments} (organization_id, environment)`
    );
    const owner = await f.login("radar");
    await f.activate(owner);
    const denied = await f.visit("radar.example.test", "/trpc/billing.setAdminTestPlan", {
      cookie: owner,
      origin: "https://radar.example.test",
      method: "POST",
      body: { organizationId: "org_one", testPlanName: "Reports test" },
    });
    expect(denied.status).toBe(403);
    await f.orm
      .update(billingSchema.users)
      .set({ role: "admin" })
      .where(eq(billingSchema.users.id, "person"));
    const admin = await f.login("radar");
    await f.activate(admin);
    const assigned = await f.visit("radar.example.test", "/trpc/billing.setAdminTestPlan", {
      cookie: admin,
      origin: "https://radar.example.test",
      method: "POST",
      body: { organizationId: "org_one", testPlanName: "Reports test" },
    });
    expect(assigned.status).toBe(200);
    const result = await assigned.json();
    expect(transformer.deserialize(result[0].result.data)).toMatchObject({
      source: { kind: "test_plan", planName: "Reports test" },
      hasAccess: true,
      allowedCapabilities: ["reports.publish"],
    });
    const access = await f.visit("radar.example.test", billingQuery("getOrganizationAccess"), {
      cookie: admin,
    });
    expect(access.status).toBe(200);
    expect(await readBillingTRPC(access)).toMatchObject({
      organizationId: "org_one",
      hasAccess: true,
    });
    const entitlements = await f.visit("radar.example.test", billingQuery("getEntitlements"), {
      cookie: admin,
    });
    expect(await readBillingTRPC(entitlements)).toMatchObject({ allowed: ["reports.publish"] });
    const subscription = await f.visit(
      "radar.example.test",
      billingQuery("getActiveSubscription"),
      { cookie: admin }
    );
    expect(await readBillingTRPC(subscription)).toBeNull();
    expect(f.creates).toEqual([]);
    expect(f.portalCreates).toEqual([]);
    expect(f.synced).toEqual([]);
  } finally {
    await f.close();
  }
});
