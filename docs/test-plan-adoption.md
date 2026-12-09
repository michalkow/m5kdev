# Adopt Test plans and Product access

Test plans are internal testing assignments, independent of Stripe. Customers continue to use Stripe Subscriptions, Trials and discounts. This guide describes the implemented contract in [ADR-0049](adr/0049-test-plans-and-experience-product-boundaries.md); it is repository adoption guidance, not a versioned release migration guide.

## Schema and rollout

Billing apps must include `billingTestPlanAssignments` from `@m5kdev/backend/modules/billing/billing.db` in the same app-owned schema that already includes `subscriptions`. Do not replace Subscription rows or store authoritative assignments in organization metadata. Assignments are unique per Organization and Billing environment (`production` / `sandbox`).

```ts
export { subscriptions, billingTestPlanAssignments } from "@m5kdev/backend/modules/billing/billing.db";
```

Upgrade the consuming app's managed framework catalog together. Before adding the schema export, run that app's `drizzle:generate` to isolate any pending schema catch-up, including Support guest changes. Then add the export and generate the additive table/FK/index migration. Review both generated migrations; separate files do not imply separate transactions. Apply migrations locally or in Development with `drizzle:migrate`; deploy workflows migrate other environments before starting the new code. Deploy the upgraded server before or atomically with the upgraded web bundle, which requires the new `billing.getOrganizationAccess` endpoint. Never copy or edit historical SQL, snapshots or journals. Stop if generation asks whether something was renamed.

For this repository the commands are `pnpm --filter @starter-app/server drizzle:generate` and `pnpm --filter @starter-app/server drizzle:migrate`. A generated app uses `pnpm --filter ./apps/server drizzle:generate` / `drizzle:migrate`. Generation and administration require `DATABASE_DIRECT_URL`; runtime uses `DATABASE_URL`. Verify the destination before connecting. Keep the legacy exemption column during adoption.

Starter still omits `BillingModule`: its new schema export is available to generated apps without adding a billing paywall or changing Starter's end-user journeys. No Starter end-user guide change is required for this feature. The CLI copies Starter's schema into generated apps, and its generation test verifies the assignment export. Existing apps must inspect their authored schema rather than assume a package update inserted it.

### Populated-target deployment gate for the Support catch-up

This repository's Starter migration `0010_loving_joseph` captures pre-existing Support guest schema drift separately from the Test-plan table in `0011`. Its foreign-key/check constraints and indexes affect existing Support tables. Before deploying `0010` to a populated target, the release owner must inspect affected table sizes and validate lock-hold time and read-blocking against that target's request budget on an owned representative copy, using the target's generated migration and representative workload. Affected existing tables include `support_attachments`, `support_cases`, `support_events`, `support_feedback`, `support_messages`, `support_reads`, `support_usage` and `support_work`.

Apply the same gate to consumer-generated migrations that touch these existing Support tables, even when the file is not named `0010`. Measure through the actual migrator with the full pending migration set and representative workload: Drizzle commits all pending migrations in one transaction, so locks acquired in `0010` remain held through `0011` and any other pending work until commit.

Record the target-specific evidence and rollout decision before deployment. `lock_timeout` bounds lock acquisition only; it does not bound how long acquired locks are held. Empty local fixtures establish schema/behavior compatibility, not populated-target locking safety. This gate has not been validated on a populated target by this feature's local tests. Consuming apps still generate their own migration from their schema; do not copy Starter SQL or edit historical SQL/meta.

## Catalog and experience products

Add `testPlans` and optional `productBundles` beside the existing entitlement catalog in `StripePlansConfig` (or `ResolvedStripePlans` for direct composition). Test plans contain a name and immutable Bundle references, never Stripe Product or Price ids.

```ts
const testing = {
  testPlans: [
    { name: "TypeOrb test", bundles: ["typeorb@1", "brain@1"] },
    { name: "Bedrock Flow test", bundles: ["bedrock@1", "brain@1"] },
    { name: "Suite test", bundles: ["typeorb@1", "bedrock@1", "brain@1"] },
  ],
  productBundles: {
    typeorb: ["typeorb@1", "brain@1"],
    bedrock: ["bedrock@1", "brain@1"],
  },
};
```

These Bundle names must already exist in your catalog. Product keys must match the `product` values on your Experience definitions; alternate brands of one product share the ceiling. A legacy server without explicit Experience definitions uses product `default`; include that key when opting it into `productBundles`, or migrate to explicit Experience definitions first. Invalid Bundle references fail configuration. Omitting the mapping preserves unrestricted existing consumers; when configured, an unmapped product has no supported Capabilities. The ceiling intersects the Organization's rights and never supplies rights itself. A plan may provide only part of a product's capabilities; entry does not require every Capability in the ceiling.

Pass the validated Experience descriptor into `AppConfigProvider`, as in the Experience adoption guide. The server chooses request Experience from configured hosts/origins, not from a capability-query parameter. `BillingPermissionService.requireEntitlements` and tRPC metadata checks receive that trusted context. Direct experience-bound jobs/services pass it as the optional third argument to `BillingService.requireAll(actor, capabilities, experience)`; intentionally neutral API/MCP calls omit it and retain organization-scoped Entitlements and Grants.

Existing single-Experience `AppConfigProvider` shorthand (`appName`, `appUrl`, `serverUrl`) remains supported. These clients have no explicit Experience ID and accept the server-selected access response; clients with explicit IDs continue withholding responses for a different Experience.

## Admin workflow

1. Open `/admin/billing` as a platform administrator. The environment label identifies the current Billing environment; organization Owners cannot self-assign access.
2. In the Organization row choose a **Test plan**. The control explicitly says internal testing only. Switching replaces the previous selection; it does not accumulate Bundle rights. The effective source changes to Test plan even when a paid Subscription or legacy exemption exists.
3. Open **Product access** in that row. Inspect the source, selected plan, Bundles, Capabilities and each configured Experience. Available means all supported Capabilities are present; partially available means a subset is present; unavailable explains missing access or unsupported product; configuration errors are distinct from denial. The actual Stripe Subscription is shown independently.
4. Change or remove the selection to test other access levels. No Stripe Customer/Subscription is created or changed by assignment, diagnostics or removal; existing charges continue. Without a Test plan, the existing legacy exemption or qualifying Stripe Subscription determines access, otherwise the paywall applies.

Commercial billing admission and product Capabilities are separate decisions. A valid assigned Test plan admits the normal app shell even when the entered Experience has no allowed Capabilities (`hasAccess: false` in its scoped snapshot). Keep `EntitlementProvider`/`EntitlementGate` and authoritative API checks active: excluded functionality remains denied. Do not send internal testers to Stripe checkout to change an admin-owned assignment. The existing legacy exemption also bypasses billing admission without adding Capabilities beyond the configured product ceiling. Normal paying customers without a Test plan retain the plan-selection/upgrade path when their plan excludes a product.

A valid Test plan waives subscription admission restrictions, including the `past_due` block on adding billed Members and Trial admission caps, but it does not exempt an independent real Subscription from Seat billing. Adding billed Members can therefore increase Stripe quantity even while that real Subscription is past due. With no real Subscription, internal Membership changes make no Stripe writes. For a non-exempt real Subscription, ordinary Membership/Role changes continue maintaining Stripe quantity and actual Trial-to-paid conversion reconciles the real billable Member count. The existing legacy `billingExempt` Seat exemption remains unchanged. Assignment, removal and diagnostics themselves do not mutate Stripe or reconcile quantity; manage the real Subscription explicitly to change charges.

A retired or unknown assigned catalog name is not an admission waiver. Ordinary real-Subscription paid quantity maintenance, past-due admission restrictions and Trial caps still apply; persistence/query failures remain errors. Product snapshots and protected product operations continue to fail closed for the unknown assignment, while administrators can repair or clear it.

When replacing or renaming a Test plan, keep the old catalog name available alongside its replacement until every assignment using it has been moved or cleared in **each affected Billing environment** (`production` and `sandbox`) and deployment. Inspect each environment independently; changing production does not clear sandbox assignments. Remove the old name only after that inventory is clear.

A removed/renamed stored Test-plan reference blocks member access and appears as a configuration error. The admin list stays usable so an administrator can reassign or remove it. If the UI cannot be used, an authenticated platform administrator can call the `billing.setAdminTestPlan` tRPC mutation with `{ organizationId, testPlanName: null }` against the affected environment to clear the assignment; select a configured replacement through the same mutation when appropriate. Database/query failures are reported as errors, never converted into a denied or allowed result. Assignment changes invalidate the relevant admin/member access and Subscription queries. Other sessions refresh on normal query refetch/focus; backend checks always read authoritative state.

## Migrate and retire the legacy exemption

Existing exempt Organizations retain access until explicitly migrated. For an internal tester, assign a Test plan, verify it, then clear the old exemption while the Test plan is active; otherwise removing the Test plan later would restore the legacy full-access fallback. For a customer, arrange the intended Stripe Subscription/Trial/discount and verify it before clearing the exemption. The clear-exemption message explains when a Test plan continues to determine access.

New admin UI assignments use Test plans. The deprecated API/payload remains temporarily for deployed consumers; do not build new integrations on it. Track each consuming app, deployment and affected Organization in the [migration/removal inventory](agents/test-plan-migration.md). Final deletion is [issue #167](https://github.com/michalkow/m5kdev/issues/167), gated by every app's migration sign-off and a later migration-contract column drop. No external app migration sign-off is implied by implementing the framework feature.

## Verification

Use owned disposable loopback PostgreSQL and Redis and recording external adapters. Build current packages and the compiled reference, then run:

```sh
TEST_DATABASE_URL=<owned-local-postgresql-url> TEST_REDIS_URL=<owned-local-redis-url> PLAYWRIGHT_CHANNEL=chrome node scripts/verify-test-plans.mjs
```

The command rejects non-loopback hosts and database host overrides. It builds the real packages/SPA and runs the internal Test-plan journey against both independent-domain and shared-API topologies. `--built` reuses current builds; `--full` runs the entire existing reference suite in both topologies. Artifacts default to `/tmp/m5kdev-test-plan-reference` and are isolated by topology. The fixture drops only its owned test schema and Workflow keys and closes its pools/workers. Stop the PostgreSQL/Redis processes you supplied after verification.

Check selective and full-suite access, experience-scoped UI and backend denial, neutral calls, existing legacy access, actual Subscription preservation, and recovery from an unknown assignment. Schema rollout is additive: code can be rolled back while leaving the new unused table in place. Do not remove the legacy field until its documented retirement gate has passed.
