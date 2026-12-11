# Grant plan-based product access

Use a Capability for a feature an organization can purchase or test. A Bundle groups Capabilities into a plan. The resource grant still determines which member may perform the operation.

## Check organization entitlements {#organization-entitlements}

Billing owns Organization Entitlements. There is no separate Entitlement Backend Module or Stripe Entitlements API. Internal Test-plan selections live in the Billing-owned `billing_test_plan_assignments` table, independently of Stripe Subscription state. A Grant never creates a
Capability. See ADR-0034 (`docs/adr/0034-billing-owns-organization-entitlements.md`).

App shared defines Capability keys and immutable Bundles. Each Plan names 1..N
Bundle revisions. A selected internal Test plan supplies its Bundles in the current Billing environment and overrides Subscription/legacy rights. Without one, a qualifying Subscription supplies its Plan Bundles or an existing legacy `billingExempt` Organization retains the full catalog until explicitly migrated. Otherwise the Capability is denied. Experience-bound evaluation intersects those rights with the configured product ceiling. Apps that omit Billing
(Starter) stay Grant-only.

```ts
import {
  booleanCapability,
  composeCapabilities,
  defineBundles,
  defineCapabilities,
} from "@m5kdev/commons/modules/billing/billing.entitlements";

const capabilities = composeCapabilities(
  defineCapabilities({
    "resources.analyze": booleanCapability(),
  }),
  defineCapabilities({
    "apps.typeorb": booleanCapability(),
    "typeorb.publish": booleanCapability(),
  })
);

const entitlements = defineBundles(capabilities, {
  "brain@1": ["resources.analyze"],
  "typeorb@1": ["apps.typeorb", "typeorb.publish", "resources.analyze"],
});

const plansConfig: StripePlansConfig = {
  defaultCurrency: "usd",
  entitlements,
  production: [
    {
      name: "pro",
      bundles: ["typeorb@1"],
      products: { /* ... */ },
    },
  ],
  sandbox: [/* sandbox Price ids */],
};
```

Duplicate Capability keys fail when `composeCapabilities` runs (typically while
the catalog module loads). Unknown Bundle names on **production or sandbox**
Plans fail in `getEnvironmentPlans` and again when `BillingModule` constructs.
An omitted `bundles` list contributes nothing. A second brand is a Plan switch,
not a second Subscription: one row per Organization per environment stays unique.

### Procedure chain

Services that check Capabilities extend `BillingPermissionService` and declare
`billing` in their service map. Chain Entitlement after OrganizationActor and
before Grant. The array means every listed Capability. Jobs call
`BillingService.requireAll` directly. Grant-only services stay on
`BasePermissionService`. Kernel `base/` does not import Billing.

```ts
import { BillingPermissionService } from "@m5kdev/backend/modules/billing/billing.permission-service";

class TypeOrbService extends BillingPermissionService<
  { typeOrb: TypeOrbRepository },
  { billing: BillingService }
> {
  readonly publish = this.procedure("publish")
    .requireAuth("organization")
    .requireEntitlements(["typeorb.publish"])
    .access({ action: "publish" })
    .handle(({ ctx }) => this.publishPost(ctx.actor));
}
```

Entitlement denial is `FORBIDDEN` with `{ kind: "entitlement", capabilities, reason }`.
Grant `FORBIDDEN` has no Entitlement context. Unknown Capability keys are
`BAD_REQUEST`, not a denial.

`skipPlanCheck` on `BillingProvider` is chrome only: it skips the Plan page and
does not mark Capabilities allowed. `billingExempt` is the Organization overlay
retained temporarily for existing exempt Organizations. New internal testing uses Test plans.

### tRPC Capability metadata

Declare the same required Capabilities on the Organization-scoped tRPC procedure
so the transport checks Entitlements before its handler runs:

```ts
publish: organizationProcedure
  .meta({ requiredCapabilities: ["typeorb.publish"] })
  .input(publishInput)
  .mutation(async ({ ctx, input }) => handleTRPCResult(await service.publish(input, ctx))),
```

Every listed Capability is required. The check follows live OrganizationActor
resolution and uses the Organization selected by input `organizationId`, with
the session active Organization as fallback. Denials retain Billing's Entitlement
`FORBIDDEN` context. Keep service `.requireEntitlements` checks for internal calls
and jobs. The tRPC router and client types stay static.

`createBackendApp` injects the registered Billing service into the transport;
Kernel `base/` does not import Billing. Direct `createTRPCMethods` composition
passes `requireEntitlements: (actor, keys) => billing.requireAll(actor, keys)`.
Unannotated procedures and apps omitting Billing keep their existing behavior.
MCP uses this same metadata to filter tool discovery.

### Snapshot and gate

Members load one Organization-scoped snapshot from `billing.getEntitlements`.
Query identity includes Organization id. `BillingPaywallProvider` wraps
`EntitlementProvider` around its children, including when `skipPlanCheck` skips
paywall chrome, so compose that wrap in `Providers.tsx`. `EntitlementGate`
renders pending, error, denied, or allowed. A failed snapshot is error, not
denied. The frontend snapshot is not authoritative; the server check is.

```tsx
import { EntitlementGate } from "@m5kdev/web-ui/modules/billing/components/EntitlementGate";

<BillingPaywallProvider planPage={<BillingPlanSelect plans={plans} />} skipPlanCheck={false}>
  <EntitlementGate
    capabilities={["apps.typeorb"]}
    pending={<Spinner />}
    error={<ErrorState />}
    denied={<UpgradePrompt />}
  >
    <TypeOrbApp />
  </EntitlementGate>
</BillingPaywallProvider>
```

## Manage internal test plans and product access {#internal-test-plans-and-product-access}

Test plans are reserved for internal testing, without Stripe provisioning. Real customers use Stripe Trials or discounts, including 100% discounts when appropriate. Add app-authored `testPlans: [{ name, bundles }]` and optional `productBundles: { productKey: [bundleName] }` beside the entitlement catalog. References are boot-validated; Test plans never contain Stripe identifiers or appear in Checkout options. An assignment is unique per Organization and Billing environment and affects all Members.

At `/admin/billing`, choose a Test plan in the Organization row, then open **Product access**. The panel shows the effective source/plan, environment, included Bundles/Capabilities and each Experience's available, partially available or unavailable state with an explanation. Loading, infrastructure errors and configuration errors remain distinct from denial. A missing stored Test-plan definition blocks member access while leaving admin recovery controls usable.

Billing admission is separate from product Capabilities. A valid Test plan admits the normal app shell even when the entered Experience's scoped `hasAccess` is false and its allowed Capabilities are empty. Keep EntitlementGates and backend checks active so excluded products remain denied; do not redirect those internal testers to customer checkout. Legacy exemptions also bypass billing admission without overriding the product ceiling. Customers with normal paid plans retain the usual plan-selection/upgrade behavior.

Valid Test plans waive subscription admission restrictions, including the `past_due` block on adding billed Members and Trial admission caps, without exempting an independent real Subscription from Seat billing. Adding billed Members can therefore increase Stripe quantity even while that real Subscription is past due. With no real Subscription, Membership changes make no Stripe writes. A non-exempt real Subscription continues ordinary Membership/Role quantity maintenance and reconciles the real billable Member count on Trial-to-paid conversion. The legacy `billingExempt` Seat exemption remains unchanged. Assignment/removal and diagnostics themselves do not mutate Stripe or reconcile quantity; explicitly manage the real Subscription to change charges.

An unknown/retired assignment supplies no admission waiver: ordinary paid quantity maintenance, past-due restrictions and Trial caps apply. Product snapshots and protected operations still fail closed, and persistence failures propagate. Administrators retain the recovery controls below.

Keep an old Test-plan catalog name until assignments using it have moved or been cleared in each affected Billing environment and deployment. If a name was removed prematurely, the admin row still permits replacement/removal. An authenticated administrator can also clear it with the `billing.setAdminTestPlan` tRPC mutation using `{ organizationId, testPlanName: null }` against that environment.

The independent Stripe Subscription remains visible; assignment/removal never creates, cancels or discounts it and never stops charges. Removing a Test plan restores the legacy exemption or qualifying Subscription, otherwise normal access restrictions apply. Clear an old exemption explicitly after verifying its replacement so removing the Test plan cannot restore a hidden full-access fallback.

Experience product ceilings apply in frontend snapshots and backend service/tRPC capability checks, including full-suite plans. Partial product access remains usable; a product ceiling is not an all-capabilities entry requirement. Alternate brands of one product share the same ceiling. Omitting `productBundles` preserves existing unrestricted consumers. Neutral API/MCP calls retain Organization Entitlements and resource Grants, without a fabricated browser Experience.

To diagnose a missing feature in a custom admin screen, use a platform
admin's tRPC client. Pass the id of the organization you're inspecting.

```ts
const report = await client.billing.getAdminProductAccess.query({ organizationId });
if (report.access.state === "error") {
  const available = await client.billing.listAdminTestPlans.query();
  console.log("Unknown plan", report.access.testPlanName, "Available plans", available);
} else {
  console.log(report.access.value.source, report.experiences);
}
```

If the plan is valid, compare the effective source with the affected
Experience's state. A paid subscription can coexist with a Test plan.
[Billing admin queries and mutations](./api.md#admin-queries)

Before deploying Billing consumers, include `billingTestPlanAssignments` in their app schema and generate/apply the additive migration through the app's normal database commands. Follow [Test plans and Product access in 0.50.0](/guides/v0.50.0-test-plan-product-access-migration). Legacy deletion is tracked in [#167](https://github.com/michalkow/m5kdev/issues/167) after every app migrates; this release retains compatibility.
