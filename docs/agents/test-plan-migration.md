# Test-plan migration and legacy bypass removal

This is the migration/removal plan for [ADR-0049](../adr/0049-test-plans-and-experience-product-boundaries.md). The framework feature is implemented; consuming apps still need their own schema rollout and explicit Organization migrations. `billingExempt` / “Skip subscription check” is deprecated for future use and retained temporarily to preserve existing access until every consuming app migrates.

Final retirement is tracked by [migration-contract issue #167](https://github.com/michalkow/m5kdev/issues/167), blocked by feature delivery and every consuming app’s migration sign-off. Do not close that issue or remove compatibility merely because the framework tests pass. See [adoption instructions](../test-plan-adoption.md).

## Checkpoints

1. Implement Test plans, organization access diagnostics, and Experience product enforcement alongside the legacy readers. Mark legacy exports and branches with deprecation comments linking to this document when those files are changed. Make new internal assignments use Test plans; retain an explicit way to migrate and clear existing exemptions. A selected Test plan must take precedence over a legacy exemption, or restricted testing would still allow everything.
2. Inventory each consuming app, deployed version, relevant deployment/database, exempt Organization, and remaining caller of the legacy APIs. Include generated/published-package consumers, scripts, fixtures, and external apps; repository search alone cannot establish that every app has migrated. Record the intended target and verification evidence per app. Do not assume exempt Organizations are test Organizations.
3. Explicitly migrate internal test Organizations to a selected Test plan and customer Organizations to their intended Stripe Subscription/Trial/discount. Verify the replacement access before clearing the exemption. Verify effective access, product-specific UI/backend behavior, neutral API/MCP calls, and restoration of subscription access after Test-plan removal. Existing subscriptions remain unchanged by the access override.
4. Once every app and Organization has migrated, remove the legacy readers/writers, public API and payload fields, UI, translations, and obsolete internal-only tests in a coordinated release. Keep behavioral coverage for the replacement access rules. Delete temporary compatibility branches rather than leaving a permanent fallback.
5. After deployed versions no longer read/write the old field, remove the persisted column through each app's normal generated migration and a later migration-contract release. Never edit historical SQL, journals, or snapshots. Production schema changes remain the deploy workflow's responsibility.

The migration is not complete merely because one app was upgraded or the repository builds. Each consuming app needs recorded sign-off that its relevant Organizations have replacement access, no legacy exemptions remain in use, and its deployed clients and servers no longer depend on the old contract.

## Code scheduled for deletion after migration

Paths below identify legacy code, not entire files to delete. During implementation, add local deprecation notes at the affected exports/branches pointing back here; remove those notes with the legacy code at the final checkpoint.

| Area | Current code | Remove after migration |
| --- | --- | --- |
| Organization persistence | [`auth.db.ts`](../../packages/backend/src/modules/auth/auth.db.ts), `organizations.billingExempt` / `billing_exempt` | Remove the Drizzle field after readers/writers are retired; generate the later column-drop migration per app. Retain historical migrations and snapshots. |
| Auth data contracts | [`auth.lib.ts`](../../packages/backend/src/modules/auth/auth.lib.ts), [`auth.repository.ts`](../../packages/backend/src/modules/auth/auth.repository.ts), [`auth.service.ts`](../../packages/backend/src/modules/auth/auth.service.ts) | Remove the Better Auth additional field, organization projection, and organization-list/output references to `billingExempt`; keep Test-plan assignment restricted to AdminActor. |
| Billing persistence | [`billing.repository.ts`](../../packages/backend/src/modules/billing/billing.repository.ts), `setBillingExempt` and admin-list projection | Remove the legacy setter and `billingExempt` output fields. |
| Billing business rules | [`billing.service.ts`](../../packages/backend/src/modules/billing/billing.service.ts), `deriveEntitlements`, `setAdminBillingExempt`, Seat-billing and Trial-conversion exemption branches | Delete the blanket Capability allow branch, legacy mutation, and exemption-specific Seat quantity/cap/sync shortcuts. Preserve and verify replacement Test-plan behavior rather than removing legitimate Stripe Seat billing. |
| Billing transport/contracts | [`billing.trpc.ts`](../../packages/backend/src/modules/billing/billing.trpc.ts), [`billing.schema.ts`](../../packages/commons/src/modules/billing/billing.schema.ts) | Remove `setAdminBillingExempt`, `setAdminBillingExemptInputSchema`, `SetAdminBillingExemptInput`, and legacy admin-row fields. |
| Frontend paywall | [`BillingProvider.tsx`](../../packages/frontend/src/modules/billing/components/BillingProvider.tsx) | Remove organization `billingExempt` lookup and its subscription-query, error, and rendering shortcuts after the Test-plan-aware access path replaces them. |
| Admin controls/copy | [`BillingAdminPage.tsx`](../../packages/web-ui/src/modules/billing/components/BillingAdminPage.tsx), [`en/web-ui.json`](../../packages/web-ui/translations/en/web-ui.json), [`pl/web-ui.json`](../../packages/web-ui/translations/pl/web-ui.json) | Remove the bypass mutation, switch/column, clear-exemption dialog, and associated unused translation keys after existing Organizations migrate. Keep Test-plan controls and source diagnostics. |
| Tests and fixtures | Billing service/admin tests; Auth organization-create, Email communication, Notification, and MCP fixtures; [`experience-reference/server/fixture.ts`](../../apps/experience-reference/server/fixture.ts) | Replace active blanket-exemption setups with explicit Test plans or normal Stripe fixtures as appropriate. Remove compatibility-only tests after final cutover; retain product-boundary and neutral-call coverage. |
| Active documentation and consumers | Billing module docs, intro, consuming app setup, generated templates, scripts, migration instructions, and glossary | Remove instructions recommending new blanket exemptions and update active usage examples. Keep historical release notes, ADRs, and old-version migration guides clearly identified as historical. |

Use a fresh repository-wide search for `billingExempt`, `billing_exempt`, `setAdminBillingExempt`, and associated `skipCheck` translation keys before removal; this inventory is a starting point, not a frozen list of all consumers. Historical and deprecation-document matches may remain after runtime removal and must be distinguished from live references.

## Outside this deprecation

- `skipPlanCheck` is the app-wide frontend chrome override, not the persisted organization blanket entitlement grant. It is not automatically deprecated or removed by this decision and must not become a substitute for Test-plan entitlements.
- `allowCardlessTrial`, normal Stripe Trials/Coupons, environment-scoped Subscription records, and canonical MCP authentication remain supported. Remove only exemption-specific branches within those flows.
- Historical database migrations/snapshots and changelogs are never rewritten to erase the old field. Legacy compatibility exists only until all apps migrate; its final removal is part of this plan.


## Consuming-app sign-off inventory

No consuming-app migration sign-off has been recorded by this framework change. Before closing #167, maintain an explicit inventory covering external/generated consumers as well as this repository:

| App / deployment | Framework version | DB / schema (no credentials) | Exempt Organizations remaining | Replacement access verified | Deployed legacy readers/writers removed | Owner / sign-off |
| --- | --- | --- | --- | --- | --- | --- |
| Record each consuming app before retirement | Pending | Pending | Not measured | Pending | Pending | Pending |

Keep historical guides clearly version-scoped. The active Billing guide and repository adoption guide direct new testing assignments to Test plans. Starter still omits BillingModule, so no Starter end-user behavior or guide locale changes are introduced by this framework-only access feature.
