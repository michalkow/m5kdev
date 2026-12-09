---
slug: /
sidebar_position: 1
---

# m5kdev documentation

m5kdev is an opinionated TypeScript framework for building AI SaaS applications.
It is a pnpm/Turborepo monorepo of packages you compose into apps: a backend app
kernel, shared contracts, frontend hooks, and a reusable web UI library.

Upgrading an existing libSQL app to 0.42.0? Follow the
[PostgreSQL and pgvector migration](./guides/v0.42.0-postgresql-pgvector-migration.md)
before deploying; package installation alone does not migrate your data.

## Stack philosophy

m5kdev is deliberately **not** technology-agnostic. Most frameworks stay neutral
about databases, auth, queues, and UI so they can serve every possible stack — and
in exchange they stop at wiring, leaving every product decision to you. m5kdev
takes the opposite trade: one chosen stack, integrated end to end.

That choice is what lets the framework go further than wiring:

- **It ships its own database schemas.** Modules like auth, billing, files,
  notifications, tags, and workflows come with Drizzle tables out of the box —
  users, organizations, members, invitations, subscriptions, upload inventory,
  notification inbox instances and devices, and more. You migrate them into your app database and
  build on top instead of designing the same tables for the tenth time.
- **It ships the common business logic of AI SaaS apps.** Waitlists and invite
  codes, organization membership and roles, Stripe subscription sync, presigned
  S3 uploads, in-app Notification inbox and optional push/email, background jobs with cron schedules, LLM calls
  with usage tracking — the services every AI SaaS ends up writing are already
  implemented as composable backend modules.
- **Extension over abstraction.** Modules are class-based and extensible; apps
  override grants, hooks, and services rather than swapping out infrastructure.

### The chosen stack

| Concern | Choice |
| --- | --- |
| Language / runtime | TypeScript, Node.js >= 24 |
| Monorepo | pnpm workspaces + Turborepo |
| HTTP server | Express |
| API | tRPC (typed end to end via `AppRouter`) |
| Database | Drizzle ORM on PostgreSQL; pgvector for embeddings |
| Auth | Better Auth (organizations, invitations, API keys, admin) |
| Jobs / queues | BullMQ on Redis |
| Email | Resend + React Email templates |
| Payments | Stripe |
| File storage | AWS S3 (presigned uploads) + local uploads |
| AI | Mastra agents, OpenRouter models, Replicate, Ideogram |
| Error handling | `neverthrow` results (`ServerResult` / `ServerResultAsync`) |
| Frontend | React 19, react-router v7, TanStack Query over tRPC |
| URL state | nuqs |
| UI | HeroUI + Tailwind CSS v4 |
| i18n | i18next (backend emails and frontend UI) |

If you want a different database, auth provider, or UI kit, m5kdev is the wrong
tool — that is by design.

## Organizations as default

Every user belongs to at least one **organization**. That is the tenancy model,
not an optional multi-tenant feature. Single-user products still get an org at
signup (it can stay invisible in the UI). Org-scoped assets should attribute and
authorize with **`memberId`**; personal resources (devices, OAuth) stay
on **`userId`**. Billing keys the Stripe Customer on the Organization.

See [Organizations and members](/guides/organizations-and-members) for intended
usage, and the
[member ownership migration](/guides/v0.32.0-memberid-ownership-migration) when
upgrading an existing app.

List endpoints use **List query** (QueryFilters) or **Match query**
(QueryMatch). Table UI stays QueryFilters.
[List query and Match query](/guides/list-query-and-match-query).

The Kernel owns Express JSON, CORS, listen, and signal shutdown.
[Kernel Express HTTP shell](/guides/v0.33.0-kernel-express-http-shell-migration).

Scaffolded apps stay on the framework catalog pins; boundary libraries are
peers so TypeScript sees one physical copy.
[Catalog lockstep](/guides/v0.33.0-catalog-lockstep-migration).

## Upgrading to 0.34.0 {#upgrade-0-34-0}

Existing apps should work through these guides (skip any that already apply):

- [Kernel Database commands](/guides/v0.34.0-kernel-database-commands-migration)
- [Core vs Optional Backend Modules](/guides/v0.34.0-core-optional-backend-modules-migration)
- [Docker, Fly.io, and Node 24](/guides/v0.34.0-fly-deploy-migration)
- [App-owned Mastra agents and Conversation](/guides/v0.34.0-mastra-app-owned-agents-migration)
- [Billing trial-ending email](/guides/v0.34.0-billing-trial-ending-email-migration)

## Upgrading to 0.35.0 {#upgrade-0-35-0}

- [Kernel Fly deploy commands](/guides/v0.35.0-kernel-fly-commands-migration)
- [Kernel Server events](/guides/v0.35.0-kernel-server-events-migration)

## Upgrading to 0.36.0 {#upgrade-0-36-0}

Auth schema guides (Membership, Account claim / Waitlist, Team drop) can share
one Drizzle generate after the catalog bump.

- [Membership at invite](/guides/v0.36.0-membership-at-invite-migration)
- [Account claim and Waitlist](/guides/v0.36.0-account-claim-waitlist-migration)
- [Team drop and unused User payment columns](/guides/v0.36.0-team-drop-migration)
- [Email preview gate](/guides/v0.36.0-email-preview-gate-migration)
- [Notification inbox](/guides/v0.36.0-notification-inbox-migration)

## Upgrading to 0.37.0 {#upgrade-0-37-0}

Complete 0.36.0 first. `accounts.issuer` and Inbound callback `name` / `secret`
can share one Drizzle generate after the catalog bump. Generate OAuth, JWKS, and
MCP allowlist tables only if you register McpModule.

- [Better Auth 1.7.2](/guides/v0.37.0-better-auth-1.7.2-migration)
- [McpModule and MCP OAuth](/guides/v0.37.0-mcp-oauth-migration)
- [Inbound callback secrets](/guides/v0.37.0-inbound-callback-secrets-migration)

## Upgrading to 0.38.0 {#upgrade-0-38-0}

Complete 0.37.0 first. Auth Organization / User columns and Billing
`subscriptions.member_id` share one Drizzle generate after the catalog bump.
Existing User-keyed Stripe Customers are not mapped.

- [Organization Stripe paywall and opt-in Seat billing](/guides/v0.38.0-billing-org-paywall-migration)

## Upgrading to 0.38.9 {#upgrade-0-38-9}

Complete 0.38.0 first. Plan catalog types, frozen Organization currency, and
Trial start share one Drizzle generate after the catalog bump
(`organizations.currency`, `subscriptions.interval_count`).

- [N Prices, frozen Organization currency, and Trial Price at start](/guides/v0.38.9-billing-trial-price-catalog-migration)

Root `.dockerignore` now ignores SQLite `*.db` / wal / shm files. Copy those
lines from a fresh scaffold if you already customized the file.

## Upgrading to 0.38.11 {#upgrade-0-38-11}

Complete 0.38.9 first. Every app generates
`organizations.stripe_sandbox_customer_id`. Billing apps move sandbox Customer
ids and replace Complimentary admin calls with Coupon Procedures.

- [Billing Coupons, sandbox Stripe Customer, and required catalog environment](/guides/v0.38.11-billing-coupon-sandbox-customer-migration)

## Upgrading to 0.38.13 {#upgrade-0-38-13}

Complete 0.38.11 first. Every app generates `organizations.billing_exempt`.
Apps turning on paid billing for existing Organizations may run optional
grandfather SQL; products already charging must not.

- [Organization billingExempt overlay](/guides/v0.38.13-organization-billing-exempt-migration)

## Upgrading to 0.38.15 {#upgrade-0-38-15}

Complete 0.38.13 first. Apps with a `subscriptions` table generate
`subscriptions.environment` and stamp existing rows from the Organization
Customer ids so production does not show sandbox Plan/Price/Trial.

- [Subscription per Stripe environment](/guides/v0.38.15-subscription-per-stripe-environment-migration)

## Upgrading to 0.38.20 {#upgrade-0-38-20}

Complete 0.38.15 first. Billing catalogs that set plan-level `freeTrial.days`
and have more than one Price can set `freeTrialDays` per Price so quarterly
and yearly skip Trial. No Drizzle generate.

- [Trial days per Price](/guides/v0.38.20-billing-trial-days-per-price-migration)

## Upgrading to 0.38.21 {#upgrade-0-38-21}

Complete 0.38.20 first. Every app generates `organizations.allow_cardless_trial`
and `organizations.cardless_trial_consumed`. Card-on Billing apps pass
`trialRequiresPaymentMethod` into `BillingAdminRouter` so AdminActor can start
one cardless Trial per Stripe environment.

- [Organization allowCardlessTrial overlay](/guides/v0.38.21-organization-allow-cardless-trial-migration)

## Upgrading to 0.39.0 {#upgrade-0-39-0}

Complete 0.38.21 first. MCP tools are tRPC procedures with `meta.mcp`. No
Drizzle generate for that catalog change.

- [MCP catalog as tRPC procedures](/guides/v0.39.0-mcp-trpc-catalog-migration)

## Upgrading to 0.40.0 {#upgrade-0-40-0}

Complete 0.39.0 first. Apps that register FileModule generate `files` without
`team_id` after the catalog bump.

- [Inventoried File 1.0](/guides/v0.40.0-inventoried-file-migration)

## Upgrading to 0.40.1 {#upgrade-0-40-1}

Complete 0.40.0 first. Every Auth app generates `users.closed_at` and
`organizations.closed_at`. Better Auth `deleteUser` is gone; Close is the
restorable lockout.

- [Close, Restore, and Purge](/guides/v0.40.1-close-restore-purge-migration)

## Upgrading to 0.40.2 {#upgrade-0-40-2}

Complete 0.40.1 first. Apps that register Auth and Workflow on 0.40.1 cannot
boot until they pin 0.40.2. No schema or app source change.

- [Auth and Workflow boot cycle](/guides/v0.40.2-auth-workflow-cycle-migration)

## Upgrading to 0.41.0 {#upgrade-0-41-0}

Complete 0.40.2 first. The Express Boundary-library pin is 5.3.0. Name every
splat with `{*name}`. Do not apply JSON on a pass-in Express instance. Kernel
keeps Stripe webhook bodies raw. Telemetry is OTEL JS SDK 2; Workflow Bull Board
is 9.10.4.

- [Express 5.3.0](/guides/v0.41.0-express-v5-migration)

## Upgrading to 0.42.0 {#upgrade-0-42-0}

Complete 0.41.0 first. PostgreSQL is the only app SQL dialect; pgvector replaces
the libSQL vector adapter. Package installation alone does not migrate data.

- [PostgreSQL and pgvector](/guides/v0.42.0-postgresql-pgvector-migration)

## Upgrading to 0.44.0 {#upgrade-0-44-0}

Complete 0.42.0 first. Every Kernel app must set `APP_ENV` and `APP_SLUG` and
move to per-environment deploys.

- [Deployment environments](/guides/v0.44.0-deployment-environments-migration)

## Upgrading to 0.45.0 {#upgrade-0-45-0}

Complete 0.44.0 first. PostHog replaces Sentry for backend and browser errors.
Apps that already use error reporting, custom reporter adapters, or Sentry log
fields must migrate those contracts. Public product help is additive: new apps
include it, and `m5kdev update` can add the scaffold to an existing app.

- [PostHog error tracking](/guides/v0.45.0-posthog-error-tracking-migration)
- Public product help: [CLI package](/packages/cli#public-product-help)

## Upgrading to 0.45.1 {#upgrade-0-45-1}

Complete 0.45.0 first. Product help covers every configured app locale. New apps
default to Landing hosting; existing apps keep their host and translated guides.
No source, schema, catalog, env, or bootstrap change is required to keep
working.

- Public product help: [CLI package](/packages/cli#public-product-help)

## Upgrading to 0.45.3 {#upgrade-0-45-3}

Complete 0.45.1 first. Domain-selected Experiences, generated Changesets,
AGENTS-only project guidance, and the optional `AuthProvider` `onSignIn`
callback are additive. Existing `app.name` / `app.urls` / `app.brand` apps keep
working. No source, schema, catalog, env, or bootstrap change is required to
keep working.

- Experiences: [App shell](/modules/app#experiences)
- Sign-in callback: [Auth](/modules/auth#record-successful-sign-ins)
- Generated Changesets and agent guidance: [CLI package](/packages/cli)

## Upgrading to 0.45.6 {#upgrade-0-45-6}

Complete 0.45.3 first. HeroUI moves from 3.0.3 to 3.2.7 and requires React Aria
peers plus `Content` wrappers on Checkbox, Radio, and Switch. Package
installation alone does not rewrite app-owned toggle JSX.

- [HeroUI 3.2.7 toggle composition](/guides/v0.45.6-heroui-toggle-content-migration)

## Upgrading to 0.46.0 {#upgrade-0-46-0}

Complete 0.45.6 first. Every Auth app generates `users.lifecycle_version`.
File apps generate three nullable seal columns, and Tag apps generate
`tags.scope`. Support stays omitted until the app registers it. Package
installation alone does not write those columns.

- [Auth lifecycle, File seal columns, and Tag scope](/guides/v0.46.0-lifecycle-columns-migration)

## Upgrading to 0.48.0 {#upgrade-0-48-0}

Complete 0.46.0 first. Apps that configure `models.assistant`, and apps with a
custom Support assistant provider, must change that wiring before boot.
Human-only Support, translation-only Support, and apps that omit Support keep
working after the package upgrade. There is no Drizzle migration.

- [Support documentation search](/guides/v0.48.0-support-documentation-search-migration)

## Upgrading to 0.50.0 {#upgrade-0-50-0}

Complete 0.48.0 first. Apps that register Support also complete
[Private Guest Support](/guides/v0.49.0-guest-support-migration) before generating
schema. AI consumers change prompt factories and native Agent calls. Billing
consumers export `billingTestPlanAssignments` and apply that additive migration
before the new server starts, then deploy the server before or with the web
bundle. Package installation does not write the table or rewrite prompts.

- [Managed AI and monthly allowances](/guides/v0.50.0-managed-ai-migration)
- [Test plans and Product access](/guides/v0.50.0-test-plan-product-access-migration)

New apps: [CLI package](/packages/cli). Deploy: [Fly.io](/guides/fly-deploy).

## Read by module

Use the module docs when you are adding a feature to an app. Start with the
[module index](/modules). Docs group **Kernel infrastructure**, **Core Modules**,
and **Optional Backend Modules**; Table, App shell, and Schemas stay
Shared-contract / UI surfaces.

## Read by package

Use the package docs when you need to understand ownership, exports, and where
code should live.

- [Backend package](/packages/backend) owns server modules, repositories,
  services, tRPC fragments, Express hooks, jobs, and app-kernel composition.
- [Frontend package](/packages/frontend) owns shared React hooks and client-side
  module logic.
- [Web UI package](/packages/web-ui) owns reusable HeroUI/Tailwind components.
- [Commons package](/packages/commons) owns shared constants, schemas, and types.
- [CLI package](/packages/cli) scaffolds apps and runs `init` / `doctor` / `update`.

## Local commands

```sh
pnpm docs:dev
pnpm docs:build
pnpm docs:serve
```
