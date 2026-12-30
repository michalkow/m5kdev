# create-m5kdev

## 0.51.8

## 0.51.7

### Patch Changes

- 9aa0821: Added `AIService.generateExtractedObject` and `createExtractedObjectPromptParams` to configure research and structured extraction in one prompt file with separate instructions and model choices.

  Generated apps now include guidance on setting generous initial timeouts and reviewing successful production traces before reducing them. Server instructions explain when to separate research from extraction, how to validate structured output and when to set output token limits.

## 0.51.6

### Patch Changes

- d3af5b6: Permission checks now share one decision path for single records, filtered collections and paginated results.
  Waitlist signup verifies the proof against the validated invitation and respects custom repository denials.
  Apps such as Starter Expo can refresh sessions without initializing i18next or triggering a translation error.
  Clay now reports a failed outbound delivery immediately and preserves the upstream cause instead of waiting for a callback timeout.
  Generated Playwright tests check the MCP tools available for the selected modules.
  Shared client controls, schema helpers, email templates and media adapters reuse common implementations.
  The reference app reuses its validated startup configuration without requesting it a second time.
- d3af5b6: Landing upgrades preserve existing credentials and generate a fresh secret for each app that needs one.
  Generated apps pass formatting checks when optional routes and Workflow handlers are omitted.
  Starter mounts test routes only for explicit local Playwright profiles.
  Notification inbox and preference reads use the active organization for both requests and cached results.
  Support holds public staff reply previews until publication even when translation is skipped.
  Inbound callbacks keep the first recorded outcome when a delivery races a timeout or provider failure.

## 0.51.5

### Patch Changes

- a8d56a6: Validate the Fly executable before starting a local release and use it throughout deployment.
  Report pending PostgreSQL migrations against remote main without applying them.
  Record release stage timings and available machine image digests across retries and resumes.
  Reuse dependency layers when rebuilding generated apps for another environment.
- e2b824f: Added `/livez` for HTTP liveness without database queries and kept `/healthz` for database readiness.
  New Fly configurations use `/livez` so recurring checks allow idle databases to suspend.

## 0.51.4

## 0.51.3

## 0.51.2

## 0.51.1

### Patch Changes

- 0fd885c: Choose local Fly releases for a product app without generated GitHub Actions workflows. Deploy one environment or promote through Production with worktree-aware environment discovery, bounded retries, image and health verification, and resumable progress.

## 0.51.0

### Minor Changes

- c1a5ee1: Guide agents to the AI module and prompt factories before editing server code. Check server and shared module filenames locally with `pnpm check:modules` and check new paths in generated CI. Group Conversation prompts under `prompts/` and share the Mastra configuration with the standalone initializer.

## 0.50.1

### Patch Changes

- a58a6c3: Generated apps now instruct contributors to design public APIs from usage examples and update the affected documentation even when implementing directly.

  The Backend and Web UI package guides now point developers to setup examples, module APIs and upgrade instructions.

- f300a79: Allow update and doctor to inspect apps/shared/.env.development when apps/shared/.env is absent, including database URL validation and diagnostic paths.

## 0.50.0

### Minor Changes

- 72631fd: Define Agent instructions and ordered chat, structured output and research model selections in synchronous prompt factories. Render prompt templates without logging their content. Meter direct OpenRouter and native Mastra operations, including background Memory calls, and enforce optional monthly USD allowances. Validate structured output in separate safe and strict stages with budgeted repairs. Migrate scored model presets and duplicate Agent APIs to ordered task lists and native results. Stream tentative replies to Conversation and headless clients with explicit partial preservation. Starter includes an attributed link-extraction command and opt-in allowance enforcement. The Support documentation assistant uses managed Agent execution with per-step Support reservations.
- 9c0bde7: Add organization Test plans for internal testing without Stripe and Product access diagnostics showing effective sources, bundles, capabilities, and per-experience availability. Enforce configured experience product ceilings in service, transport, and frontend checks while preserving neutral API/MCP access and legacy exemptions during migration. Billing consumers must register and migrate the new assignment table, then deploy the server before or together with the upgraded web bundle. Include the assignment export in generated app schemas; consumers generate their own migrations. Starter's separate generated migrations capture assignment storage and pre-existing Support guest schema drift, with a populated-target rollout gate for the Support changes.

## 0.49.0

### Minor Changes

- c5e5fd3: Add product-bound guest Support with private device-local tokens, shared customer operations and unverified contact details in the existing desk. Case types now distinguish User and guest ownership with nullable userId; applications must generate the additive requester migration before running the updated backend.

  Provide a reusable Expo guest Support chat with private caller-owned storage, safe retries, active-only recovery, files, citations, handoff and feedback. File-only replies now publish without translating empty text.

  Coordinate Guest session persistence across client instances, bound request and upload waits, recover interrupted case/feedback loads, and renew rejected upload authorizations while retaining exact submitted commands. Keep attachment-only publication previews private by rejecting previews without text. Preserve guest product metadata separately from documentation Experiences and retain viewing renditions in the standalone client contract.

  Ship the React Table dependency referenced by public Frontend declarations so isolated consumers retain typed table callbacks.

## 0.48.1

## 0.48.0

### Minor Changes

- d833663: Run model-backed Support answers through a Mastra Agent with scoped semantic documentation search and read tools, persisted reusable embeddings, and reservations for each model step. Existing model-backed assistants must configure an embedding model, an indexing allowance and a provisioned AI vector store; custom assistant providers receive documentation tools in place of a sources array.

  Explain human handling in the Support widget after an AI handoff and include the updated guidance in generated apps.

### Patch Changes

- 456f98d: Send a persisted message when the Support AI cannot answer and hands a request to a person, with editable templates for every app locale in Support settings. Preserve unanswered metrics, human takeover and retry safety, and document the behavior in generated apps.

## 0.47.1

## 0.47.0

## 0.46.2

### Patch Changes

- 73f45e5: Use the application sidebar for admin navigation, with icons for module links and a Back to app link above the profile. Give the Support desk inbox, reports and settings the full admin content pane.

## 0.46.1

### Patch Changes

- c2298de: Start a Support conversation with a message and continue it in the chat widget. The global admin inbox has Open and Resolved queues, searchable people, selectable filters, private notes and inline file attachments. Case subjects are optional and list results include requester names and public message previews.

## 0.46.0

### Minor Changes

- caba6f7: Add the omittable Support Core Module with private Cases, complete JSON/OpenAPI and tRPC contracts, secure attachments, staff workflow, publication-based metrics and one-click smiley CSAT. Provide independently enabled, capped translation and answers grounded in released product documentation through Workflow/Redis.

  Support signed native bearer sessions and cancel stale support work across account lifecycle changes. Keep shared File downloads behind Case authorization and add platform-scoped Support Tags.

  Provide reusable localized support hooks, widget and admin desk, and isolate query caches by authenticated identity. Generate Support composition and localized help/API guides through the optional CLI feature.

  Preserve current-period automation allowances across cleanup, retain customer records when staff identities are erased, revalidate documentation origins and recover prerequisite-blocked work without starving the queue. Translate admin-initiated contact using the recipient’s locale and provide active/all snooze views.

  Recheck resolved retention eligibility under the Case lock, fence pending replies and AI answers with current configured Support permissions, and erase staff-authored redaction reasons during Purge.

  Keep newer customer demand unanswered in metrics when an older translated reply publishes, exclude delayed admin openings from first-response clocks for later questions, and apply configured read scope to unread totals.

### Patch Changes

- 87c9831: Generate CI workflows that check each branch push once while preserving frozen migration history validation.
- 5b11fde: Include service-tier and quota-aware testing guidance in generated AGENTS.md instructions.
- 2a2ab5a: Require a Changeset on every pull request in generated AGENTS.md.

## 0.45.6

No changes in this release.

## 0.45.5

No changes in this release.

## 0.45.4

No changes in this release.

## 0.45.3

### Patch Changes

- 72ccbab: Support domain-selected Experiences with reusable Brand Profiles, validated origins, public bootstrap configuration and permanent single-Experience shorthand.

  Preserve the selected Experience through authentication, invitations, account claims, Connections and Checkout/Portal returns, with contextual billing customization and explicit email communication policies. Support approved Experience references for delayed Notification mail and recheck current recipients before delivery.

  Keep app-owned product shells independent of Organization Entitlements and Grants, isolate Organization-scoped query state, and handle access-query errors explicitly. Allow claims to finish after password creation across retries and reloads, and keep generated invitation links visible for a separate Copy action.

  Keep password-policy errors on recovery forms instead of reporting valid links as expired.

  Update web and Expo Starter wiring, localized help, generated templates and adoption guidance.

- 8e7cb61: Generate AGENTS-only instructions that retain m5kdev conventions and reference globally installed michalkow/skills instead of bundling Claude files and Cursor rules. Treat optional PROJECT.md as the App's functional North Star and flag conflicting changes before editing. Point agents to local or GitHub upstream source for the installed release and upstream PRs when a fix is needed. Require explicit user instruction for Production deployment and database migration while allowing Development migration generation and application within the existing integrity rules; Landing-only guidance omits database operations.

  Structure product documentation guidance around frontend screens and user journeys, with separate consumer usage sections for exposed backend API and MCP interfaces.

  Extend doctor with installed dependency/executable/configuration checks and scoped Verified, Configured but untested, and Blocked evidence, including explicit full documentation validation. Run update preflight automatically, repair missing/stale installation when possible, and distinguish applied templates from outstanding guide/runtime verification in text and JSON reports. Apply PROJECT.md goals through simpler justified interactions, complete-journey checks, and measurements of user-visible waiting when responsiveness matters.

- a6cd4f5: Include Changesets as a root development dependency in generated apps, with private-package versioning configuration, local add/version commands, and developer instructions for every platform.

## 0.45.2

No changes in this release.

## 0.45.1

### Patch Changes

- d475b42: Serve explicitly configured public product documentation at `/documentation` before the Webapp fallback, with static guide routes and documentation 404s.

  Generate product help for every configured app locale and offer Landing, server, or standalone hosting during installation, defaulting new apps to Landing while preserving existing apps' hosting and translated guides during updates.

## 0.45.0

### Minor Changes

- b3b7cb8: Replace Sentry reporter imports, hints, and sentryEventId with optional PostHog initialization, flat error properties, and errorEventId, preserving causes, capture-once behavior, Actor identity, and OpenTelemetry context across services, HTTP, Workflows, and unhandled process failures.
  Capture browser and React failures with authenticated User/Organization context and a translated recovery screen; make session-owned sign-out awaitable so logout and account closure clear reporting identity before navigation.
  Upload matching Vite source maps privately per Deployment environment, delete maps after successful upload, keep upload credentials out of browser and runtime configuration, and invalidate build caches when upload configuration changes.
  Align Starter and generated apps, declare Express 5 types as a backend peer and Node test types in Webapp, preserve optional feature boundaries, and document the 0.45.0 consumer migration.

### Patch Changes

- 503f555: Scaffold a public Docusaurus help site for every app, with guides matching the selected platforms and features and Help links from the product and landing page.
  Include a lightweight Fly configuration, a dedicated docs deployment command, and an independent GitHub Actions deployment workflow.
  Require agents through generated AGENTS.md and CLAUDE.md instructions to update plain-language end-user guides alongside user-facing feature changes.
  Preserve customized guides during managed updates and check documentation builds in generated CI.

## 0.44.0

### Minor Changes

- ade3e4f: Require `APP_ENV` and `APP_SLUG` at Kernel boot and isolate Workflow queues, Workflow rows, and Server event channels by Deployment environment so Development, Staging, Canary, and Production can share Redis without mixing work.
  Turn Workflow schedulers off in Canary, which shares the Production database, and expose `/healthz` on the HTTP shell.
  Take an advisory lock and timeouts in the `migrate` Database command, add `rebuild` for disposable databases, and ship `m5kdev-migration-check` so CI can freeze migration history.
  Scaffold Development and Production always, with optional Staging and Canary, per-environment Fly configs, GitHub migrate-then-deploy workflows, Promotion PRs, and agent instructions that allow local or Development migrations only.
  Let `create-m5kdev update --environments` add Staging or Canary to an existing app and rewrite a single Fly config into per-environment files.

### Patch Changes

- 3aae740: Generated apps can post an optional Slack message after a successful Production app deploy or landing deploy.

## 0.43.1

### Patch Changes

- 7d09d8a: Pass a hash of public `VITE_*` values as `VITE_CONFIG_HASH` on Fly deploy so frontend image rebuilds follow configuration changes without invalidating dependency layers.

  Ship layered Dockerfiles that install from workspace manifests with a persistent pnpm store cache, copy only the apps each image needs, and ignore nested secrets, build artifacts, and unused apps.

  Serve landing as compiled static files with Caddy, and keep pnpm overrides in `pnpm-workspace.yaml` so root development tooling stays out of the image.

- Scaffold independent path-filtered GitHub Actions workflows so pushes to `main` deploy only the affected Fly app or landing site.

  Give generated apps an app-specific default workflow queue (`{name}-main`) instead of the generic `fast` name.

## 0.43.0

### Minor Changes

- Replace Turso/libSQL persistence with PostgreSQL and pgvector, requiring existing applications to migrate their framework and custom tables, retained data, and database configuration.

  Use native JSONB, scalar arrays, booleans, and timezone-aware timestamps with native Drizzle collection operators instead of serialized-text matching.

  Separate pooled runtime connections from mandatory direct migration and initialization connections, with explicit app, Mastra, and vector schema ownership and guarded disposable app-data resets.

  Generate PostgreSQL-ready applications with migration tooling, local PostgreSQL/pgvector and PgBouncer configuration, and durable app-owned Mastra Conversation memory with personal-resource isolation.

## 0.42.0

### Minor Changes

- f279268: Replace Turso/libSQL persistence with PostgreSQL and pgvector, requiring consumers to migrate existing schemas and data and update database configuration.

  Use native JSONB, scalar arrays, booleans, and timezone-aware timestamps, with native Drizzle collection operators instead of serialized-text matching.

  Separate pooled runtime connections from mandatory direct migration and initialization connections, with explicit app, Mastra, and vector schema ownership and disposable-app-schema reset safeguards.

  Generate PostgreSQL-ready apps with migration tooling, local PostgreSQL/pgvector and PgBouncer configuration, and durable app-owned Mastra Conversation memory with personal-resource isolation.

## 0.41.1

### Patch Changes

- bda03c8: Scaffold generated apps with `GLOSSARY.md`, `docs/agents/`, and `docs/adr/` so agent skills have kernel language and tracker config from create.
- af8da5f: Allow createBetterAuth to accept app schemas that omit MCP/oauth tables, ship a starter Auth schema migration, and add generated-app lint/typecheck CI.

## 0.41.0

### Minor Changes

- 8a8efeb: Lockstep Express to 5.3.0: brace named splats, Auth-before-json, Kernel Stripe webhook raw skip, OTEL JS SDK 2, and Bull Board 9.10.4.

## 0.40.2

No changes in this release.

## 0.40.1

No changes in this release.

## 0.40.0

No changes in this release.

## 0.39.0

### Minor Changes

- Organization-scoped Procedures and tRPC procedures now accept an optional `organizationId` that names the Organization (winning over the session active Organization), with a live Membership building the OrganizationActor and a missing Organization failing as bad request.

  API-key callers now receive a session so cookieless requests can name an Organization with `organizationId`, and a new `userProcedure` supports user-scoped procedures without a session.

  MCP tools are now tRPC procedures opted in with `meta.mcp` (`name` plus instruction-style `description`); the module `mcp()`/`mcpUser()` hooks and `defineMcpCall` catalog are removed, `list-organizations` is a user-scoped tRPC procedure, and Grant checks always run on MCP calls.

  Auth `setOrganizationFlags`/`setMemberFlags` now take `{ flags }` and `setOrganizationOnboarding`/`setMemberOnboarding` now take `{ onboarding }`.

  Child-organization checks authorize from the Actor's Organization instead of the session active Organization.

  The `create-m5kdev` `mcp` flag scaffolds Posts `meta.mcp` on tRPC instead of a `posts.mcp.ts` catalog file.

## Unreleased

- Better Auth 1.7 boots without SCHEMA_MISMATCH: apikeys has configId (default "default"), required referenceId, and nullable userId.
- NuqsTable Filters, Group by, and Columns labels follow the active locale.
- Table filter operators such as Equals, One Of, and Is Empty follow the active locale.
- Language pickers show each language in its native name, so Polish stays Polski regardless of the UI language.

## 0.38.22

No changes in this release.

## 0.38.21

No changes in this release.

## 0.38.20

No changes in this release.

## 0.38.19

No changes in this release.

## 0.38.18

No changes in this release.

## 0.38.17

No changes in this release.

## 0.38.16

### Patch Changes

- Allow `create-m5kdev --platform landing` to scaffold a Landing-only app with no Kernel; its Landing is name and pitch only.
  Let a landing-only app upgrade onto the product stack with `m5kdev update --platform web|expo|both`.
  Attach OpenTelemetry `trace_id` and `span_id` to pino logs when a span is active.

## 0.38.15

No changes in this release.

## 0.38.14

No changes in this release.

## 0.38.13

No changes in this release.

## 0.38.12

No changes in this release.

## 0.38.11

No changes in this release.

## 0.38.10

No changes in this release.

## 0.38.9

No changes in this release.

## 0.38.8

### Patch Changes

- filter

## 0.38.7

### Patch Changes

- pl fix

## 0.38.6

### Patch Changes

- filters i18n

## 0.38.5

### Patch Changes

- accepting invite check

## 0.38.4

### Patch Changes

- ui reset pass fix

## 0.38.3

### Patch Changes

- lang fixes

## 0.38.2

### Patch Changes

- Better Auth 1.7 boots without SCHEMA_MISMATCH: apikeys has configId (default "default"), required referenceId, and nullable userId.

## 0.38.1

### Patch Changes

- - Organization owners and admins can edit member names from the members page.

## 0.38.0

### Minor Changes

- Every publishable package and create-m5kdev share one Semver version.

## 0.37.4

### Patch Changes

- mcp d

## 0.37.3

### Patch Changes

- mcp dynamic

## 0.37.2

### Patch Changes

- 0.37.2

## 0.37.1

### Patch Changes

- 0.37.1

## 0.37.0

### Minor Changes

- 0.37.0

## 0.36.0

### Minor Changes

- 0.36.0

## 0.35.0

### Minor Changes

- 3021d9a: Kernel owns Fly deploy and secrets wrappers (`m5kdev-fly-deploy` / `m5kdev-fly-secrets`). Starter drops copied `fly-*.mjs` scripts; root `app:deploy` / `landing:*` call the bins via a root `@m5kdev/backend` devDependency.
- sse

## 0.34.0

### Minor Changes

- a580cf3: create-m5kdev prompts for optional Backend Modules (experimental choices labeled) and `--yes` scaffolds web + always-on only. Workflows is the first carved module flag; later tickets hang the rest on the same feature-flag model.
- 12aabfd: Kernel serves an optional baked SPA via `spa.root`. Starter ships Docker/Fly Deploy home and Landing; Node engines are `>=24`. `create-m5kdev update` ignores `fly.toml` and `.env.production`.
- d574021: Kernel owns Database commands (`runDb`, `defineDrizzleKitConfig`) so apps no longer copy reset/sync/seed/guard scripts. Starter Database config is server `db.ts`; `m5kdev update` ensures it and drops unmodified old drizzle ops files.
- base
- 9697356: Starter dogfoods File upload and inventory on web. create-m5kdev keeps the Files UI only when the files module is selected, and FileModule boots without AWS.
- 2bc9be7: Starter dogfoods Workflow runs in the webapp. create-m5kdev keeps the demo job module and run-status UI only when the workflows module is selected.

## 0.33.0

### Minor Changes

- catalog

## 0.32.8

### Patch Changes

- extracted

## 0.32.7

### Patch Changes

- createGeneratePromptParams

## 0.32.6

### Patch Changes

- fixes

## 0.32.5

### Patch Changes

- addFilters

## 0.32.4

### Patch Changes

- hrana

## 0.32.3

### Patch Changes

- logger

## 0.32.2

### Patch Changes

- org access

## 0.32.1

### Patch Changes

- web ai jobs

## 0.32.0

### Minor Changes

- member first

## 0.31.10

### Patch Changes

- agentobject

## 0.31.9

### Patch Changes

- otel errors

## 0.31.8

### Patch Changes

- hrana otel

## 0.31.7

### Patch Changes

- otel hrana

## 0.31.6

### Patch Changes

- ai fallbacks

## 0.31.5

### Patch Changes

- suffix

## 0.31.4

### Patch Changes

- temp

## 0.31.3

### Patch Changes

- extract object

## 0.31.2

### Patch Changes

- span rename

## 0.31.1

### Patch Changes

- cli doctor
- a4c932e: Limit managed catalog baselines to dependencies referenced by enabled template
  features, so web-only projects can initialize without Expo-only entries.

## 0.31.0

### Minor Changes

- cli tools
- cc31427: Add versioned managed consumer state, generated catalog validation, doctor and
  init commands, conflict-free dry-run updates, embedded AST migrations, and
  three-way template reconciliation.

## 0.30.0

### Minor Changes

- ai generate

## 0.29.0

### Minor Changes

- align

## 0.28.9

### Patch Changes

- claude support

## 0.28.8

### Patch Changes

- libsql
- 6a39d6b: Harden libsql connection handling:

  - The backend kernel now wraps the libsql client it owns with `withLibsqlRetry`, which reconnects and retries top-level calls that fail on dead hrana streams (remote sqld/Turso restarts or expired streams). Caller-provided clients are used as-is.
  - `AIModule` accepts a `vectorStore` config object resolved via `createAiVectorStore`: remote URLs are always used as direct connections, a local file is a dev-only fallback (rejected in production and when it would share the app database file), and module shutdown closes stores it created.
  - Starter/template drizzle scripts (`seed`, `sync`, `reset`, `seed.e2e`) refuse to run against the local database file while the dev server is listening (override with `SKIP_DB_GUARD=true`), and `reset` now also removes embedded-replica sync metadata sidecars.

## 0.28.7

### Patch Changes

- types

## 0.28.6

### Patch Changes

- types

## 0.28.5

### Patch Changes

- cookie fix

## 0.28.4

### Patch Changes

- notif

## 0.28.3

### Patch Changes

- otel imp

## 0.28.2

### Patch Changes

- otel logs

## 0.28.1

### Patch Changes

- otel db.query

## 0.28.0

### Minor Changes

- otel

## 0.27.2

### Patch Changes

- temperature

## 0.27.1

### Patch Changes

- ai types

## 0.27.0

### Minor Changes

- ai rework

## 0.26.6

### Patch Changes

- objec extraction fix

## 0.26.5

### Patch Changes

- man fix

## 0.26.4

### Patch Changes

- ai fix

## 0.26.3

### Patch Changes

- ai opt

## 0.26.2

### Patch Changes

- model

## 0.26.1

### Patch Changes

- ai starte

## 0.26.0

### Minor Changes

- ai agent object

## 0.25.3

### Patch Changes

- reconcile

## 0.25.2

### Patch Changes

- errors 500

## 0.25.1

### Patch Changes

- error handeling

## 0.25.0

### Minor Changes

- roles

## 0.24.0

### Minor Changes

- roles

## 0.23.0

### Minor Changes

- i18next

## 0.22.0

### Minor Changes

- i18n

## 0.21.6

### Patch Changes

- table columns

## 0.21.5

### Patch Changes

- emails

## 0.21.4

### Patch Changes

- verify

## 0.21.3

### Patch Changes

- hide upgrade

## 0.21.2

### Patch Changes

- provider

## 0.21.1

### Patch Changes

- frontend rework

## 0.21.0

### Minor Changes

- frontend rework

## 0.20.15

### Patch Changes

- admin create

## 0.20.14

### Patch Changes

- admin create org

## 0.20.13

### Patch Changes

- google oauth

## 0.20.12

### Patch Changes

- auth hooks

## 0.20.11

### Patch Changes

- auth hooks

## 0.20.10

### Patch Changes

- hooks

## 0.20.9

### Patch Changes

- hooks

## 0.20.8

### Patch Changes

- rc-5

## 0.20.7

### Patch Changes

- rc-4

## 0.20.6

### Patch Changes

- rc-4

## 0.20.5

### Patch Changes

- rc-3

## 0.20.4

### Patch Changes

- rc-2

## 0.20.3

### Patch Changes

- rc-1

## 0.20.2

### Patch Changes

- admin look

## 0.20.1

### Patch Changes

- organization

## 0.20.0

### Minor Changes

- auth compoinents

## 0.19.3

### Patch Changes

- table bulkActions

## 0.19.2

### Patch Changes

- table props

## 0.19.1

### Patch Changes

- table empty

## 0.19.0

### Minor Changes

- table heroui

## 0.18.0

### Minor Changes

- modules rc

## 0.17.7

### Patch Changes

- debug 2

## 0.17.6

### Patch Changes

- debug

## 0.17.5

### Patch Changes

- placement

## 0.17.4

### Patch Changes

- procedure fix

## 0.17.3

### Patch Changes

- invitation ui

## 0.17.2

### Patch Changes

- org invitation

## 0.17.1

### Patch Changes

- app types fix trpc

## 0.17.0

### Minor Changes

- app provider

## 0.16.9

### Patch Changes

- absolute callback url

## 0.16.8

### Patch Changes

- callback url

## 0.16.7

### Patch Changes

- login redirect

## 0.16.6

### Patch Changes

- sidbar fixes

## 0.16.5

### Patch Changes

- badges fix

## 0.16.4

### Patch Changes

- colors sidebar

## 0.16.3

### Patch Changes

- dropdown

## 0.16.2

### Patch Changes

- sidebar

## 0.16.1

### Patch Changes

- sidebar

## 0.16.0

### Minor Changes

- heroui v3

## 0.15.3

### Patch Changes

- types

## 0.15.2

### Patch Changes

- trpc types

## 0.15.1

### Patch Changes

- cli

## 0.15.0

### Minor Changes

- framework

## 0.14.0

### Minor Changes

- file db

## 0.13.1

### Patch Changes

- throwable

## 0.13.0

### Minor Changes

- notifications

## 0.12.0

### Minor Changes

- cron

## 0.11.0

### Minor Changes

- handler

## 0.10.1

### Patch Changes

- job ids

## 0.10.0

### Minor Changes

- workflows

## 0.9.8

### Patch Changes

- ownership

## 0.9.7

### Patch Changes

- log level

## 0.9.6

### Patch Changes

- soft delete

## 0.9.5

### Patch Changes

- error

## 0.9.4

### Patch Changes

- video ffmpeg

## 0.9.3

### Patch Changes

- exports

## 0.9.2

### Patch Changes

- pdf service

## 0.9.1

### Patch Changes

- loadResource

## 0.9.0

### Minor Changes

- docx service

## 0.8.11

### Patch Changes

- short qs

## 0.8.10

### Patch Changes

- jsonArray support

## 0.8.9

### Patch Changes

- hero ui ver

## 0.8.8

### Patch Changes

- global filter

## 0.8.7

### Patch Changes

- rm fluent-ffmpeg

## 0.8.6

### Patch Changes

- ai retry

## 0.8.5

### Patch Changes

- export

## 0.8.4

### Patch Changes

- copy dist

## 0.8.3

### Patch Changes

- frontend

## 0.8.2

### Patch Changes

- types

## 0.8.1

### Patch Changes

- exports

## 0.8.0

### Minor Changes

- tsdown

## 0.7.0

### Minor Changes

- procedures

## 0.6.0

### Minor Changes

- procedures

## 0.5.0

### Minor Changes

- ai repair

## 0.4.2

### Patch Changes

- replace the published `tslib` runtime dependency with a real semver so `pnpm create m5kdev` works outside the workspace

## 0.4.0

### Minor Changes

- cli
