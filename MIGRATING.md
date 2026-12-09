# Consumer migrations

## Test plans and Product access

Apps using Billing must export `billingTestPlanAssignments` beside `subscriptions` from
`@m5kdev/backend/modules/billing/billing.db` in their app-owned schema. Upgrade the
managed framework catalog together, add the export, and run the consuming app's
`drizzle:generate` command. Review the generated additive table, foreign key and
unique index migration. Keep the existing legacy exemption column.

Apply the migration **before starting the upgraded Billing code**: use the app's
`drizzle:migrate` command for local or Development databases; the deploy workflow
migrates Staging, Canary and Production before deploying code. Generate and migrate
with `DATABASE_DIRECT_URL`, after verifying the destination. Never copy or edit
migration SQL, snapshots or journals; stop if generation asks about a rename.

See [Test-plan adoption](docs/test-plan-adoption.md) for schema examples, app-specific
commands, catalog setup, verification and the gated legacy retirement in issue #167.

Starter's generated `0010` Support guest catch-up also requires a populated-target
rollout gate: inspect affected table sizes and validate acquired-lock hold time and
read-blocking against that target's request budget on an owned representative copy
before deployment. `lock_timeout` limits acquisition, not hold time. Empty fixtures
do not prove populated safety; see the adoption guide for the affected tables and
required evidence. Consumers generate their own migration; do not copy Starter SQL.
