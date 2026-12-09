# Test plans provide internal access; Experiences constrain product operations

Internal testing needs selectable product access without Stripe, while each Experience must retain its product behavior even when an Organization can use several products. An AdminActor assigns one app-configured Test plan naming existing Bundle revisions to an Organization in the active Billing environment; it replaces subscription-derived access while assigned and creates no Stripe Customer or Subscription. Customer access continues through Stripe Subscriptions, including Trials and discounted Subscriptions.

This decision extends ADR-0034 with Test plans as an entitlement source, supersedes ADR-0023's blanket exemption as the ongoing testing workflow, and revises ADR-0038's presentation-only boundary. This contract is implemented in the framework. App-owned schema rollout and explicit migration of existing Organizations remain the consuming app’s responsibility; legacy compatibility is retained until the all-app gate.

## Access and presentation

- A Test plan belongs to the Organization, not a User, and affects every Member. Selecting a different Test plan replaces the previous selection; its Capabilities are not unioned with the Stripe Plan or legacy exemption. Removing it restores ordinary subscription-derived access, subject only to any explicitly retained legacy exemption during migration.
- Test plans are a separate app-authored catalog without Stripe identifiers. They reuse the existing Capability and immutable Bundle definitions so internal tests exercise real product access. A full-suite Test plan includes its configured Bundles; it does not make every Experience expose every product.
- The selected Experience's product constrains the functionality presented by the UI and accepted by the backend for requests with validated Experience context. Required organization Entitlements and resource Grants still apply. Entering a different Experience never grants Capabilities or changes the Organization's Test plan.
- Ordinary API and MCP calls without Experience context continue to use Organization Entitlements and resource Grants. Do not invent a default product restriction for these calls or require browser Experience context on the canonical MCP endpoint. Existing context requirements for presentation-sensitive operations remain.
- Test-plan assignment/removal changes access only. It must not create, cancel, discount, or otherwise modify an existing Stripe Subscription or silently stop its charges. Billing state remains visible to administrators while access is overridden.
- The organization Product access panel shows the effective source (Test plan, Stripe Subscription, or legacy exemption), selected plan, included Bundles/Capabilities, and availability per Experience with explanations. Pending/error states must not appear as an authoritative access denial.

## Migration and removal

Existing `billingExempt` Organizations retain their current access until explicitly migrated. Do not infer that existing exempt Organizations are internal testers or automatically assign them a Test plan. New internal testing assignments use Test plans; customer Organizations move to the intended Stripe access path. Test-plan access takes precedence while assigned, including for an Organization carrying the legacy exemption.

`billingExempt` and its blanket-access branches are deprecated migration support, not a permanent alternative to Test plans. Retire the control for new exemptions while preserving an explicit migration path for existing ones. After every consuming app and its Organizations have migrated, delete the legacy API, runtime branches, payload fields, UI, and obsolete tests. Drop persisted fields only through a later generated, backward-compatible migration-contract release, after deployed code no longer reads or writes them.

Final retirement is tracked by [issue #167](https://github.com/michalkow/m5kdev/issues/167). The [migration and deletion inventory](../agents/test-plan-migration.md) identifies the affected code, preservation checkpoints, and exit criteria. Historical migrations, snapshots, release notes, and ADRs remain historical records.

## Considered options

- **Continue blanket bypass for testing:** rejected because it cannot exercise different access levels and hides the product distinction.
- **Create Stripe Subscriptions for every internal test:** rejected because internal test access must work without Stripe provisioning. Stripe Trials and discounts remain the customer path.
- **Only hide unrelated features in the UI:** rejected because requests carrying Experience context must enforce the same product boundary on the backend.
- **Require an Experience for every API/MCP call:** rejected because neutral callers already have organization-scoped entitlement and permission checks and need no browser branding context.
