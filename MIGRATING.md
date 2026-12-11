# Upgrade an m5kdev app

Find your template version in `.m5kdev.json` and follow the [framework upgrade guides](apps/docs/docs/upgrades.md) through your target release. Each guide identifies the affected features, manual steps and checks.

## Test plans and Product access

Apps using Billing must export `billingTestPlanAssignments` beside `subscriptions` from
`@m5kdev/backend/modules/billing/billing.db` in their app-owned schema. Upgrade the
managed framework catalog together. Before adding the export, run the consuming
app's `drizzle:generate` command to isolate any pending schema catch-up. Then add
the export and generate the additive table, foreign key and unique index migration.
Review both generated migrations. Keep the existing legacy exemption column.

Apply the migration **before starting the upgraded Billing code**: use the app's
`drizzle:migrate` command for local or Development databases; the deploy workflow
migrates Staging, Canary and Production before deploying code. Deploy the upgraded
server before or atomically with the upgraded web bundle: the web bundle requires
the new `billing.getOrganizationAccess` endpoint. Generate and migrate
with `DATABASE_DIRECT_URL`, after verifying the destination. Never copy or edit
migration SQL, snapshots or journals; stop if generation asks about a rename.

See [Test-plan adoption](docs/test-plan-adoption.md) for schema examples, app-specific
commands, catalog setup, verification and the gated legacy retirement in issue #167.

Starter's generated `0010` Support guest catch-up, and any consumer-generated
migration touching those existing Support tables, require a populated-target
rollout gate: inspect affected table sizes and validate acquired-lock hold time and
read-blocking against that target's request budget on an owned representative copy
before deployment. Measure through the actual migrator with the full pending
migration set: Drizzle commits all pending migrations in one transaction, retaining
acquired locks across migration files until commit. `lock_timeout` limits
acquisition, not hold time. Empty fixtures
do not prove populated safety; see the adoption guide for the affected tables and
required evidence. Consumers generate their own migration; do not copy Starter SQL.
