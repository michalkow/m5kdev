# @m5kdev/backend

## 0.51.8

### Patch Changes

- 0e98aab: Retry transient connection failures wrapped by the AI provider while reading a response. Advance through the configured repair models when structured output repeatedly fails strict validation, within the existing repair budget.
  - @m5kdev/commons@0.51.8
  - @m5kdev/config@0.51.8

## 0.51.7

### Patch Changes

- 9aa0821: Added `AIService.generateExtractedObject` and `createExtractedObjectPromptParams` to configure research and structured extraction in one prompt file with separate instructions and model choices.

  Generated apps now include guidance on setting generous initial timeouts and reviewing successful production traces before reducing them. Server instructions explain when to separate research from extraction, how to validate structured output and when to set output token limits.
  - @m5kdev/commons@0.51.7
  - @m5kdev/config@0.51.7

## 0.51.6

### Patch Changes

- d3af5b6: Permission checks now share one decision path for single records, filtered collections and paginated results.
  Waitlist signup verifies the proof against the validated invitation and respects custom repository denials.
  Apps such as Starter Expo can refresh sessions without initializing i18next or triggering a translation error.
  Clay now reports a failed outbound delivery immediately and preserves the upstream cause instead of waiting for a callback timeout.
  Generated Playwright tests check the MCP tools available for the selected modules.
  Shared client controls, schema helpers, email templates and media adapters reuse common implementations.
  The reference app reuses its validated startup configuration without requesting it a second time.
- a7b35bb: Apps can extend the Support assistant's system prompt with a string in `models.assistant.instructions` or replace it entirely with `{ override: text }`.
- d3af5b6: Landing upgrades preserve existing credentials and generate a fresh secret for each app that needs one.
  Generated apps pass formatting checks when optional routes and Workflow handlers are omitted.
  Starter mounts test routes only for explicit local Playwright profiles.
  Notification inbox and preference reads use the active organization for both requests and cached results.
  Support holds public staff reply previews until publication even when translation is skipped.
  Inbound callbacks keep the first recorded outcome when a delivery races a timeout or provider failure.
- Updated dependencies [d3af5b6]
  - @m5kdev/commons@0.51.6
  - @m5kdev/config@0.51.6

## 0.51.5

### Patch Changes

- a8d56a6: Validate the Fly executable before starting a local release and use it throughout deployment.
  Report pending PostgreSQL migrations against remote main without applying them.
  Record release stage timings and available machine image digests across retries and resumes.
  Reuse dependency layers when rebuilding generated apps for another environment.
- e2b824f: Added `/livez` for HTTP liveness without database queries and kept `/healthz` for database readiness.
  New Fly configurations use `/livez` so recurring checks allow idle databases to suspend.
  - @m5kdev/commons@0.51.5
  - @m5kdev/config@0.51.5

## 0.51.4

### Patch Changes

- 142a463: Added workflow.statuses and the workflow_get_status MCP tool so clients can check up to 50 of their jobs without retrieving inputs, outputs or internal errors.

  Applications using WorkflowModule with MCP gain a new catalog entry on upgrade. Review grants before rollout. The tool checks User and Deployment environment, and can report that User's progress across Organizations.

- Updated dependencies [142a463]
  - @m5kdev/commons@0.51.4
  - @m5kdev/config@0.51.4

## 0.51.3

### Patch Changes

- @m5kdev/commons@0.51.3
- @m5kdev/config@0.51.3

## 0.51.2

### Patch Changes

- f821607: Apply date filters for missing and present values when a list sends a boolean flag, so rows and totals reflect the requested filter.
  - @m5kdev/commons@0.51.2
  - @m5kdev/config@0.51.2

## 0.51.1

### Patch Changes

- 0fd885c: Choose local Fly releases for a product app without generated GitHub Actions workflows. Deploy one environment or promote through Production with worktree-aware environment discovery, bounded retries, image and health verification, and resumable progress.
- e186232: Preserve User and Admin tool arguments in MCP discovery and HTTP calls so required fields reach the tRPC procedure.
  - @m5kdev/commons@0.51.1
  - @m5kdev/config@0.51.1

## 0.51.0

### Minor Changes

- bd57ee2: Defer automatic owner Organization creation when signup has a live email invitation, and offer verified Users a primary invitation-join action before shared protected routes and billing paywalls. Creating a separate Organization is an explicit secondary action with subscription guidance, preserved signup billing intent, and duplicate-submission protection.

### Patch Changes

- @m5kdev/commons@0.51.0
- @m5kdev/config@0.51.0

## 0.50.1

### Patch Changes

- 594367e: Confirm explicit requests for human support with one persistent, localized system message, including concurrent retries.

  Disable the mobile human-request action once the Case has human handling, retaining accepted state if refreshing its transcript fails.

- a58a6c3: Generated apps now instruct contributors to design public APIs from usage examples and update the affected documentation even when implementing directly.

  The Backend and Web UI package guides now point developers to setup examples, module APIs and upgrade instructions.
  - @m5kdev/commons@0.50.1
  - @m5kdev/config@0.50.1

## 0.50.0

### Minor Changes

- 72631fd: Define Agent instructions and ordered chat, structured output and research model selections in synchronous prompt factories. Render prompt templates without logging their content. Meter direct OpenRouter and native Mastra operations, including background Memory calls, and enforce optional monthly USD allowances. Validate structured output in separate safe and strict stages with budgeted repairs. Migrate scored model presets and duplicate Agent APIs to ordered task lists and native results. Stream tentative replies to Conversation and headless clients with explicit partial preservation. Starter includes an attributed link-extraction command and opt-in allowance enforcement. The Support documentation assistant uses managed Agent execution with per-step Support reservations.
- 9c0bde7: Add organization Test plans for internal testing without Stripe and Product access diagnostics showing effective sources, bundles, capabilities, and per-experience availability. Enforce configured experience product ceilings in service, transport, and frontend checks while preserving neutral API/MCP access and legacy exemptions during migration. Billing consumers must register and migrate the new assignment table, then deploy the server before or together with the upgraded web bundle. Include the assignment export in generated app schemas; consumers generate their own migrations. Starter's separate generated migrations capture assignment storage and pre-existing Support guest schema drift, with a populated-target rollout gate for the Support changes.

### Patch Changes

- Updated dependencies [72631fd]
- Updated dependencies [9c0bde7]
  - @m5kdev/commons@0.50.0
  - @m5kdev/config@0.50.0

## 0.49.0

### Minor Changes

- c5e5fd3: Add product-bound guest Support with private device-local tokens, shared customer operations and unverified contact details in the existing desk. Case types now distinguish User and guest ownership with nullable userId; applications must generate the additive requester migration before running the updated backend.

  Provide a reusable Expo guest Support chat with private caller-owned storage, safe retries, active-only recovery, files, citations, handoff and feedback. File-only replies now publish without translating empty text.

  Coordinate Guest session persistence across client instances, bound request and upload waits, recover interrupted case/feedback loads, and renew rejected upload authorizations while retaining exact submitted commands. Keep attachment-only publication previews private by rejecting previews without text. Preserve guest product metadata separately from documentation Experiences and retain viewing renditions in the standalone client contract.

  Ship the React Table dependency referenced by public Frontend declarations so isolated consumers retain typed table callbacks.

### Patch Changes

- Updated dependencies [c5e5fd3]
  - @m5kdev/commons@0.49.0
  - @m5kdev/config@0.49.0

## 0.48.1

### Patch Changes

- cd1ae31: Render Support messages, originals and viewing translations as safe Markdown. Instruct the Support assistant to format replies as Markdown with links to retrieved public guides, and preserve formatting and link destinations during translation.
  - @m5kdev/commons@0.48.1
  - @m5kdev/config@0.48.1

## 0.48.0

### Minor Changes

- d833663: Run model-backed Support answers through a Mastra Agent with scoped semantic documentation search and read tools, persisted reusable embeddings, and reservations for each model step. Existing model-backed assistants must configure an embedding model, an indexing allowance and a provisioned AI vector store; custom assistant providers receive documentation tools in place of a sources array.

  Explain human handling in the Support widget after an AI handoff and include the updated guidance in generated apps.

### Patch Changes

- 456f98d: Send a persisted message when the Support AI cannot answer and hands a request to a person, with editable templates for every app locale in Support settings. Preserve unanswered metrics, human takeover and retry safety, and document the behavior in generated apps.
- 6bd0862: Report terminal workflow failures to PostHog even when the handler returns or throws a 4xx ServerError or BullMQ stops retries early, preserving the original cause and job context while keeping intermediate retries out of Error Tracking.
- 8675426: Honor trace-specific OTLP endpoints, headers and protocols without enabling log or metric export.
- Updated dependencies [456f98d]
  - @m5kdev/commons@0.48.0
  - @m5kdev/config@0.48.0

## 0.47.1

### Patch Changes

- 0515ea7: Support host-selected branded SPA documents and a validated embedded-or-fetched public application bootstrap, preserving native endpoints and safely handling direct index requests.

  Share blocking appearance startup and theme persistence across framework theme entry points, including legacy preferences and browsers with restricted storage.

  Allow MCP login and consent to retain the entered Experience through signed, nonce-bound presentation continuations without changing canonical token authority.

  Add auth route replacements, cancellable email/social signup preparation, configurable legal links, and preference-screen content slots.

  Expose the inventoried batch upload helper through a public frontend package export.

- Updated dependencies [0515ea7]
  - @m5kdev/commons@0.47.1
  - @m5kdev/config@0.47.1

## 0.47.0

### Minor Changes

- a54c045: Support starts conversations in the requester’s saved language and reserves manual language overrides and case state changes for platform staff. AI can resolve a case after the requester accepts its invitation, and the desk can set the inactivity period in days. The customer widget uses an accent-tinted header and one focus indicator around the reply field.

### Patch Changes

- 12289dc: Preserve ordinary JSON client metadata through MCP registration middleware so native OAuth registration succeeds without custom redirect schemes.
- Updated dependencies [a54c045]
  - @m5kdev/commons@0.47.0
  - @m5kdev/config@0.47.0

## 0.46.2

### Patch Changes

- @m5kdev/commons@0.46.2
- @m5kdev/config@0.46.2

## 0.46.1

### Patch Changes

- c2298de: Start a Support conversation with a message and continue it in the chat widget. The global admin inbox has Open and Resolved queues, searchable people, selectable filters, private notes and inline file attachments. Case subjects are optional and list results include requester names and public message previews.
- Updated dependencies [c2298de]
  - @m5kdev/commons@0.46.1
  - @m5kdev/config@0.46.1

## 0.46.0

### Minor Changes

- caba6f7: Add the omittable Support Core Module with private Cases, complete JSON/OpenAPI and tRPC contracts, secure attachments, staff workflow, publication-based metrics and one-click smiley CSAT. Provide independently enabled, capped translation and answers grounded in released product documentation through Workflow/Redis.

  Support signed native bearer sessions and cancel stale support work across account lifecycle changes. Keep shared File downloads behind Case authorization and add platform-scoped Support Tags.

  Provide reusable localized support hooks, widget and admin desk, and isolate query caches by authenticated identity. Generate Support composition and localized help/API guides through the optional CLI feature.

  Preserve current-period automation allowances across cleanup, retain customer records when staff identities are erased, revalidate documentation origins and recover prerequisite-blocked work without starving the queue. Translate admin-initiated contact using the recipient’s locale and provide active/all snooze views.

  Recheck resolved retention eligibility under the Case lock, fence pending replies and AI answers with current configured Support permissions, and erase staff-authored redaction reasons during Purge.

  Keep newer customer demand unanswered in metrics when an older translated reply publishes, exclude delayed admin openings from first-response clocks for later questions, and apply configured read scope to unread totals.

### Patch Changes

- 0319cac: Acknowledge verified Stripe webhook events for Customers not linked to an Organization in the current environment, avoiding retries and billing side effects for account-wide events owned elsewhere while preserving failures for linked Customers and manual synchronization.
- caba6f7: Record an optional client source on Support Case openings and later messages, expose it through history and synchronization, and bind it to idempotent retries while preserving authenticated authorship and clearing labels during redaction or staff identity erasure.

  Allow React widgets, panels and admin routes to configure the source and display it in the Support desk. Document framework React composition and independent HTTP clients, including native bearer sessions, sending, receiving, reconnect recovery and read receipts.

- 5bc87f5: Reject invalid Stripe webhook signatures with HTTP 400 without reporting internal exceptions, while preserving HTTP 500 responses and error reporting for server configuration and unexpected verification failures.
- Updated dependencies [caba6f7]
- Updated dependencies [caba6f7]
  - @m5kdev/commons@0.46.0
  - @m5kdev/config@0.46.0

## 0.45.6

### Patch Changes

- @m5kdev/commons@0.45.6
  - @m5kdev/config@0.45.6

## 0.45.5

### Patch Changes

- 452ab4b: Enforce Organization Capability requirements declared in tRPC metadata before handlers run, while retaining existing service checks and optional Billing behavior.

  Filter MCP tool discovery to Capabilities available in at least one allowlisted Organization with a live Membership, and enforce the target Organization's Entitlements on every invocation, including cached tools.

- @m5kdev/commons@0.45.5
  - @m5kdev/config@0.45.5

## 0.45.4

### Patch Changes

- @m5kdev/commons@0.45.4
  - @m5kdev/config@0.45.4

## 0.45.3

### Patch Changes

- 72ccbab: Support domain-selected Experiences with reusable Brand Profiles, validated origins, public bootstrap configuration and permanent single-Experience shorthand.

  Preserve the selected Experience through authentication, invitations, account claims, Connections and Checkout/Portal returns, with contextual billing customization and explicit email communication policies. Support approved Experience references for delayed Notification mail and recheck current recipients before delivery.

  Keep app-owned product shells independent of Organization Entitlements and Grants, isolate Organization-scoped query state, and handle access-query errors explicitly. Allow claims to finish after password creation across retries and reloads, and keep generated invitation links visible for a separate Copy action.

  Keep password-policy errors on recovery forms instead of reporting valid links as expired.

  Update web and Expo Starter wiring, localized help, generated templates and adoption guidance.

- Updated dependencies [72ccbab]
  - @m5kdev/commons@0.45.3
  - @m5kdev/config@0.45.3

## 0.45.2

### Patch Changes

- @m5kdev/commons@0.45.2
  - @m5kdev/config@0.45.2

## 0.45.1

### Patch Changes

- d475b42: Serve explicitly configured public product documentation at `/documentation` before the Webapp fallback, with static guide routes and documentation 404s.

  Generate product help for every configured app locale and offer Landing, server, or standalone hosting during installation, defaulting new apps to Landing while preserving existing apps' hosting and translated guides during updates.

- @m5kdev/commons@0.45.1
  - @m5kdev/config@0.45.1

## 0.45.0

### Minor Changes

- b3b7cb8: Replace Sentry reporter imports, hints, and sentryEventId with optional PostHog initialization, flat error properties, and errorEventId, preserving causes, capture-once behavior, Actor identity, and OpenTelemetry context across services, HTTP, Workflows, and unhandled process failures.
  Capture browser and React failures with authenticated User/Organization context and a translated recovery screen; make session-owned sign-out awaitable so logout and account closure clear reporting identity before navigation.
  Upload matching Vite source maps privately per Deployment environment, delete maps after successful upload, keep upload credentials out of browser and runtime configuration, and invalidate build caches when upload configuration changes.
  Align Starter and generated apps, declare Express 5 types as a backend peer and Node test types in Webapp, preserve optional feature boundaries, and document the 0.45.0 consumer migration.

### Patch Changes

- @m5kdev/commons@0.45.0
  - @m5kdev/config@0.45.0

## 0.44.0

### Minor Changes

- ade3e4f: Require `APP_ENV` and `APP_SLUG` at Kernel boot and isolate Workflow queues, Workflow rows, and Server event channels by Deployment environment so Development, Staging, Canary, and Production can share Redis without mixing work.
  Turn Workflow schedulers off in Canary, which shares the Production database, and expose `/healthz` on the HTTP shell.
  Take an advisory lock and timeouts in the `migrate` Database command, add `rebuild` for disposable databases, and ship `m5kdev-migration-check` so CI can freeze migration history.
  Scaffold Development and Production always, with optional Staging and Canary, per-environment Fly configs, GitHub migrate-then-deploy workflows, Promotion PRs, and agent instructions that allow local or Development migrations only.
  Let `create-m5kdev update --environments` add Staging or Canary to an existing app and rewrite a single Fly config into per-environment files.

### Patch Changes

- @m5kdev/commons@0.44.0
  - @m5kdev/config@0.44.0

## 0.43.1

### Patch Changes

- 7d09d8a: Pass a hash of public `VITE_*` values as `VITE_CONFIG_HASH` on Fly deploy so frontend image rebuilds follow configuration changes without invalidating dependency layers.

  Ship layered Dockerfiles that install from workspace manifests with a persistent pnpm store cache, copy only the apps each image needs, and ignore nested secrets, build artifacts, and unused apps.

  Serve landing as compiled static files with Caddy, and keep pnpm overrides in `pnpm-workspace.yaml` so root development tooling stays out of the image.

- 2acfcc9: Pin the Kernel's Better Auth OAuth provider to the same version as Better Auth and its MCP companions so fresh consumer installs cannot resolve a newer provider that crashes against the pinned core.
- @m5kdev/commons@0.43.1
  - @m5kdev/config@0.43.1

## 0.43.0

### Minor Changes

- Replace Turso/libSQL persistence with PostgreSQL and pgvector, requiring existing applications to migrate their framework and custom tables, retained data, and database configuration.

  Use native JSONB, scalar arrays, booleans, and timezone-aware timestamps with native Drizzle collection operators instead of serialized-text matching.

  Separate pooled runtime connections from mandatory direct migration and initialization connections, with explicit app, Mastra, and vector schema ownership and guarded disposable app-data resets.

  Generate PostgreSQL-ready applications with migration tooling, local PostgreSQL/pgvector and PgBouncer configuration, and durable app-owned Mastra Conversation memory with personal-resource isolation.

### Patch Changes

- @m5kdev/commons@0.43.0
  - @m5kdev/config@0.43.0

## 0.42.0

### Minor Changes

- f279268: Replace Turso/libSQL persistence with PostgreSQL and pgvector, requiring consumers to migrate existing schemas and data and update database configuration.

  Use native JSONB, scalar arrays, booleans, and timezone-aware timestamps, with native Drizzle collection operators instead of serialized-text matching.

  Separate pooled runtime connections from mandatory direct migration and initialization connections, with explicit app, Mastra, and vector schema ownership and disposable-app-schema reset safeguards.

  Generate PostgreSQL-ready apps with migration tooling, local PostgreSQL/pgvector and PgBouncer configuration, and durable app-owned Mastra Conversation memory with personal-resource isolation.

### Patch Changes

- @m5kdev/commons@0.42.0
  - @m5kdev/config@0.42.0

## 0.41.1

### Patch Changes

- af8da5f: Allow createBetterAuth to accept app schemas that omit MCP/oauth tables, ship a starter Auth schema migration, and add generated-app lint/typecheck CI.
- @m5kdev/commons@0.41.1
  - @m5kdev/config@0.41.1

## 0.41.0

### Minor Changes

- 8a8efeb: Lockstep Express to 5.3.0: brace named splats, Auth-before-json, Kernel Stripe webhook raw skip, OTEL JS SDK 2, and Bull Board 9.10.4.

### Patch Changes

- Admin user search matches email when the query contains @.
  Organization member and user-organization lists include closedAt so tRPC output validation succeeds.
  Account-claim magic-link generation no longer hangs on the in-process Auth request.
- Updated dependencies [8a8efeb]
  - @m5kdev/commons@0.41.0
  - @m5kdev/config@0.41.0

## 0.40.2

### Patch Changes

- Auth no longer optionalDependsOn Workflow, which cycled with Workflow's Auth dependency and refused boot.
  The daily Close Purge cron still registers from Auth's workflows() hook when Workflow is in the app.
- @m5kdev/commons@0.40.2
  - @m5kdev/config@0.40.2

## 0.40.1

### Patch Changes

- Auth Close, Restore, and Purge replace Better Auth deleteUser for Users and Organizations.
  Preferences Danger zones Close a User or Organization in-app; Admin can Close, Restore, or Purge, distinct from Ban.
  With Workflow registered, a daily sweep Purges Closed rows after closeAfterDays (default 30).
- Updated dependencies
  - @m5kdev/commons@0.40.1
  - @m5kdev/config@0.40.1

## 0.40.0

### Minor Changes

- 2218baf: File is always an inventoried S3 object: clients initiate, PUT to a presigned URL, then finalize; Multer local upload and unauthenticated S3-by-key HTTP are removed.
  Downloads are Grant-checked: cookie sessions use GET /files/:id (302), and cookieless Actors use getDownloadUrl.
  list, get, update, and delete are Procedures on org and personal tRPC; only UPLOADED Files are visible, and delete hides immediately.
  Other services put and get bytes through putObject/getObject, which still create or load a files row.
  When Workflow is present, a daily cron purges stale PENDING and aged DELETED objects; without it, delete removes the S3 object in the same request.
  useS3Upload runs initiate → PUT with progress → finalize and returns File id; useFileDownloadUrl calls getDownloadUrl for cookieless clients.
  FileDropzone and AvatarUpload store File id and upload through that inventoried path.

### Patch Changes

- @m5kdev/commons@0.40.0
  - @m5kdev/config@0.40.0

## 0.39.0

### Minor Changes

- Organization-scoped Procedures and tRPC procedures now accept an optional `organizationId` that names the Organization (winning over the session active Organization), with a live Membership building the OrganizationActor and a missing Organization failing as bad request.

  API-key callers now receive a session so cookieless requests can name an Organization with `organizationId`, and a new `userProcedure` supports user-scoped procedures without a session.

  MCP tools are now tRPC procedures opted in with `meta.mcp` (`name` plus instruction-style `description`); the module `mcp()`/`mcpUser()` hooks and `defineMcpCall` catalog are removed, `list-organizations` is a user-scoped tRPC procedure, and Grant checks always run on MCP calls.

  Auth `setOrganizationFlags`/`setMemberFlags` now take `{ flags }` and `setOrganizationOnboarding`/`setMemberOnboarding` now take `{ onboarding }`.

  Child-organization checks authorize from the Actor's Organization instead of the session active Organization.

  The `create-m5kdev` `mcp` flag scaffolds Posts `meta.mcp` on tRPC instead of a `posts.mcp.ts` catalog file.

### Patch Changes

- @m5kdev/commons@0.39.0
- @m5kdev/config@0.39.0

## Unreleased

- Better Auth 1.7 boots without SCHEMA_MISMATCH: apikeys has configId (default "default"), required referenceId, and nullable userId.
- NuqsTable Filters, Group by, and Columns labels follow the active locale.
- Table filter operators such as Equals, One Of, and Is Empty follow the active locale.
- Language pickers show each language in its native name, so Polish stays Polski regardless of the UI language.

## 0.38.22

### Patch Changes

- BillingModule accepts checkoutSessionCreate and billingPortalSessionCreate that deep-merge over Kernel Stripe Checkout and Billing Portal session defaults.
- @m5kdev/commons@0.38.22
  - @m5kdev/config@0.38.22

## 0.38.21

### Patch Changes

- AdminActor can waive a card-on Trial with allowCardlessTrial, starting at most one cardless Trial per Stripe environment.
  Clearing the switch keeps Trial and sets ownerMustAddPaymentMethod so the Owner is gated to Billing Portal until they add a card.
- Updated dependencies
  - @m5kdev/commons@0.38.21
  - @m5kdev/config@0.38.21

## 0.38.20

### Patch Changes

- Optional `freeTrialDays` on each catalog Price overrides plan `freeTrial.days`; `0` means no Trial for that Price.
  Checkout, card-off Trial start, Admin Create Subscription prefill, and Plan badge/CTA use the billed Price.
- Updated dependencies
  - @m5kdev/commons@0.38.20
  - @m5kdev/config@0.38.20

## 0.38.19

### Patch Changes

- @m5kdev/commons@0.38.19
  - @m5kdev/config@0.38.19

## 0.38.18

### Patch Changes

- Sign-up can pass a Trial Price (`?price=`, `User-Price-Id`, OAuth `userPriceId`) so Trial and Checkout use that Price instead of the catalog default.
  A Trial Plan Price at sign-up sets Organization currency and takes precedence over `User-Currency`.
  The Plan page shows the Price picked at sign-up when Trial requires a payment method.
- Updated dependencies
  - @m5kdev/commons@0.38.18
  - @m5kdev/config@0.38.18

## 0.38.17

### Patch Changes

- @m5kdev/commons@0.38.17
  - @m5kdev/config@0.38.17

## 0.38.16

### Patch Changes

- Allow `create-m5kdev --platform landing` to scaffold a Landing-only app with no Kernel; its Landing is name and pitch only.
  Let a landing-only app upgrade onto the product stack with `m5kdev update --platform web|expo|both`.
  Attach OpenTelemetry `trace_id` and `span_id` to pino logs when a span is active.
- @m5kdev/commons@0.38.16
  - @m5kdev/config@0.38.16

## 0.38.15

### Patch Changes

- Keep a local Subscription per Stripe environment so production admin and paywall ignore sandbox Plan, Price, and Trial.
  Kernel does not stamp existing rows; apps generate Drizzle for `subscriptions.environment` and run the documented stamp/collapse SQL.
- Updated dependencies
  - @m5kdev/commons@0.38.15
  - @m5kdev/config@0.38.15

## 0.38.14

### Patch Changes

- @m5kdev/commons@0.38.14
  - @m5kdev/config@0.38.14

## 0.38.13

### Patch Changes

- AdminActor can set Organization `billingExempt` (Skip subscription check) so that Organization skips the paywall and Seat billing while it migrates onto paid billing; new Organizations start false and Kernel does not backfill.
  BillingProvider skips `getActiveSubscription` when the active Organization is exempt; `skipPlanCheck` still skips the whole app.
- Updated dependencies
  - @m5kdev/commons@0.38.13
  - @m5kdev/config@0.38.13

## 0.38.12

### Patch Changes

- Billing Module admin Create Subscription can start a Trial with Admin-entered days (pre-filled from the Trial Plan's `freeTrial.days`) on any catalog Price, as an alternative to a Coupon; an Admin Trial ends like catalog Trial.
  Without a payment method on the Customer, Create Subscription now requires a Trial or a 100%-off Coupon and is refused with a clear message instead of a Stripe error; an unknown Coupon id is refused as not found.
  Billing Module admin shows the catalog environment (Production / Sandbox), and `listAdminOrganizationBilling` returns `environment` plus each row's `defaultTrialDays`.
- Updated dependencies
  - @m5kdev/commons@0.38.12
  - @m5kdev/config@0.38.12

## 0.38.11

### Patch Changes

- Billing Module admin applies, replaces, or removes one existing Stripe Coupon and creates a Subscription on a catalog Price with an optional Coupon; the Complimentary enroll and remove Procedures are removed.
  AdminActor can create a missing Stripe Customer and set Organization currency when it is null, under the owned-Organization currency lock.
  Organizations store a separate sandbox Stripe Customer id (`stripe_sandbox_customer_id`) selected by the now-required `ResolvedStripePlans.environment`, so a sandbox Customer never overwrites the production one.
  A failed invoice without a payment method now stays `past_due` instead of canceling, and removing a Coupon never cancels.
- Updated dependencies
  - @m5kdev/commons@0.38.11
  - @m5kdev/config@0.38.11

## 0.38.10

### Patch Changes

- Auth Admin panel accepts optional sidecar `extraLinks` and `extraRoutes` so Module admin hangs beside Users / Organizations / Waitlist.
  AdminActor can enroll, replace, or remove Complimentary (a 100% Stripe Coupon) and cancel Organization Subscriptions from Billing Module admin.
- Updated dependencies
  - @m5kdev/commons@0.38.10
  - @m5kdev/config@0.38.10

## 0.38.9

### Patch Changes

- Start Trial on the Trial Plan's default Price at Organization create, or at Checkout when the catalog requires a payment method.
  Remove Interval pick; convert bills the Price chosen at start.
  The Trial Plan catalog is a per-currency map; card-off Trial Products must set `defaultPriceId`.
- Updated dependencies
  - @m5kdev/commons@0.38.9
  - @m5kdev/config@0.38.9

## 0.38.8

### Patch Changes

- filter
- Updated dependencies
  - @m5kdev/commons@0.38.8
  - @m5kdev/config@0.38.8

## 0.38.7

### Patch Changes

- pl fix
- Updated dependencies
  - @m5kdev/commons@0.38.7
  - @m5kdev/config@0.38.7

## 0.38.6

### Patch Changes

- filters i18n
- Updated dependencies
  - @m5kdev/commons@0.38.6
  - @m5kdev/config@0.38.6

## 0.38.5

### Patch Changes

- accepting invite check
- Updated dependencies
  - @m5kdev/commons@0.38.5
  - @m5kdev/config@0.38.5

## 0.38.4

### Patch Changes

- ui reset pass fix
- Updated dependencies
  - @m5kdev/commons@0.38.4
  - @m5kdev/config@0.38.4

## 0.38.3

### Patch Changes

- lang fixes
- Updated dependencies
  - @m5kdev/commons@0.38.3
  - @m5kdev/config@0.38.3

## 0.38.2

### Patch Changes

- Better Auth 1.7 boots without SCHEMA_MISMATCH: apikeys has configId (default "default"), required referenceId, and nullable userId.
- Updated dependencies
  - @m5kdev/commons@0.38.2
  - @m5kdev/config@0.38.2

## 0.38.1

### Patch Changes

- - Organization owners and admins can edit member names from the members page.
- Updated dependencies
  - @m5kdev/commons@0.38.1
  - @m5kdev/config@0.38.1

## 0.38.0

### Minor Changes

- Every publishable package and create-m5kdev share one Semver version.

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.38.0
  - @m5kdev/config@0.38.0

## 0.37.4

### Patch Changes

- mcp d
- Updated dependencies
  - @m5kdev/commons@0.37.4
  - @m5kdev/config@0.37.4

## 0.37.3

### Patch Changes

- mcp dynamic
- Updated dependencies
  - @m5kdev/commons@0.37.3
  - @m5kdev/config@0.37.3

## 0.37.2

### Patch Changes

- 0.37.2
- Updated dependencies
  - @m5kdev/commons@0.37.2
  - @m5kdev/config@0.37.2

## 0.37.1

### Patch Changes

- 0.37.1
- Updated dependencies
  - @m5kdev/commons@0.37.1
  - @m5kdev/config@0.37.1

## 0.37.0

### Minor Changes

- 0.37.0

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.37.0
  - @m5kdev/config@0.37.0

## 0.36.0

### Minor Changes

- 0.36.0

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.36.0
  - @m5kdev/config@0.36.0

## 0.35.0

### Minor Changes

- 3021d9a: Kernel owns Fly deploy and secrets wrappers (`m5kdev-fly-deploy` / `m5kdev-fly-secrets`). Starter drops copied `fly-*.mjs` scripts; root `app:deploy` / `landing:*` call the bins via a root `@m5kdev/backend` devDependency.
- sse

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.35.0
  - @m5kdev/config@0.35.0

## 0.34.0

### Minor Changes

- a56425f: Billing emails a Trial cancel warning from Stripe `customer.subscription.trial_will_end` when Stripe would cancel, and requires EmailModule.
- 12aabfd: Kernel serves an optional baked SPA via `spa.root`. Starter ships Docker/Fly Deploy home and Landing; Node engines are `>=24`. `create-m5kdev update` ignores `fly.toml` and `.env.production`.
- d574021: Kernel owns Database commands (`runDb`, `defineDrizzleKitConfig`) so apps no longer copy reset/sync/seed/guard scripts. Starter Database config is server `db.ts`; `m5kdev update` ensures it and drops unmodified old drizzle ops files.
- base
- 9697356: Starter dogfoods File upload and inventory on web. create-m5kdev keeps the Files UI only when the files module is selected, and FileModule boots without AWS.

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.34.0
  - @m5kdev/config@0.34.0

## 0.33.0

### Minor Changes

- catalog

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.33.0
  - @m5kdev/config@0.33.0

## 0.32.9

### Patch Changes

- extracted
- Updated dependencies
  - @m5kdev/commons@0.32.9
  - @m5kdev/config@0.32.9

## 0.32.8

### Patch Changes

- createGeneratePromptParams
- Updated dependencies
  - @m5kdev/commons@0.32.8
  - @m5kdev/config@0.32.8

## 0.32.6

### Patch Changes

- fixes
- Updated dependencies
  - @m5kdev/commons@0.32.6
  - @m5kdev/config@0.32.6

## 0.32.5

### Patch Changes

- addFilters
- Updated dependencies
  - @m5kdev/commons@0.32.5
  - @m5kdev/config@0.32.5

## 0.32.4

### Patch Changes

- hrana
- Updated dependencies
  - @m5kdev/commons@0.32.4
  - @m5kdev/config@0.32.4

## 0.32.3

### Patch Changes

- logger
- Updated dependencies
  - @m5kdev/commons@0.32.3
  - @m5kdev/config@0.32.3

## 0.32.2

### Patch Changes

- org access
- Updated dependencies
  - @m5kdev/commons@0.32.2
  - @m5kdev/config@0.32.2

## 0.32.1

### Patch Changes

- web ai jobs
- Updated dependencies
  - @m5kdev/commons@0.32.1
  - @m5kdev/config@0.32.1

## 0.32.0

### Minor Changes

- member first

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.32.0
  - @m5kdev/config@0.32.0

## 0.31.11

### Patch Changes

- agentobject
- Updated dependencies
  - @m5kdev/commons@0.31.11
  - @m5kdev/config@0.31.11

## 0.31.10

### Patch Changes

- otel errors
- Updated dependencies
  - @m5kdev/commons@0.31.10
  - @m5kdev/config@0.31.10

## 0.31.9

### Patch Changes

- hrana otel
- Updated dependencies
  - @m5kdev/commons@0.31.9
  - @m5kdev/config@0.31.9

## 0.31.8

### Patch Changes

- 792de79: Enable BullMQ OpenTelemetry via `bullmq-otel` on workflow queues/workers (tracer/meter `@m5kdev/backend`, metrics on) and export OTLP metrics from `initTelemetry` when `OTEL_EXPORTER_OTLP_METRICS_ENDPOINT` or `OTEL_EXPORTER_OTLP_ENDPOINT` is set. Bumps `bullmq` and `ioredis` for peer/type compatibility.
- 0f6ab79: Recognize embedded-replica `Hrana(Api("status=404...stream not found"))` failures (surfaced as `SQLITE_*` LibsqlErrors) in `isRetryableLibsqlError` so `withLibsqlRetry` reconnects instead of leaving the process stuck on a dead stream.
- otel hrana
- Updated dependencies
  - @m5kdev/commons@0.31.8
  - @m5kdev/config@0.31.8

## 0.31.7

### Patch Changes

- ai fallbacks
- Updated dependencies
  - @m5kdev/commons@0.31.7
  - @m5kdev/config@0.31.7

## 0.31.6

### Patch Changes

- suffix
- Updated dependencies
  - @m5kdev/commons@0.31.6
  - @m5kdev/config@0.31.6

## 0.31.5

### Patch Changes

- temp
- Updated dependencies
  - @m5kdev/commons@0.31.5
  - @m5kdev/config@0.31.5

## 0.31.4

### Patch Changes

- extract object
- Updated dependencies
  - @m5kdev/commons@0.31.4
  - @m5kdev/config@0.31.4

## 0.31.2

### Patch Changes

- span rename
- Updated dependencies
  - @m5kdev/commons@0.31.2
  - @m5kdev/config@0.31.2

## 0.31.1

### Patch Changes

- cli doctor
- Updated dependencies
  - @m5kdev/commons@0.31.1
  - @m5kdev/config@0.31.1

## 0.31.0

### Minor Changes

- cli tools

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.31.0
  - @m5kdev/config@0.31.0

## 0.30.0

### Minor Changes

- ai generate

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.30.0
  - @m5kdev/config@0.30.0

## 0.29.2

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.29.0
  - @m5kdev/config@0.29.0

## 0.29.1

### Patch Changes

- claude support
- Updated dependencies
  - @m5kdev/commons@0.28.13
  - @m5kdev/config@0.28.13

## 0.29.0

### Minor Changes

- 6a39d6b: Harden libsql connection handling:

  - The backend kernel now wraps the libsql client it owns with `withLibsqlRetry`, which reconnects and retries top-level calls that fail on dead hrana streams (remote sqld/Turso restarts or expired streams). Caller-provided clients are used as-is.
  - `AIModule` accepts a `vectorStore` config object resolved via `createAiVectorStore`: remote URLs are always used as direct connections, a local file is a dev-only fallback (rejected in production and when it would share the app database file), and module shutdown closes stores it created.
  - Starter/template drizzle scripts (`seed`, `sync`, `reset`, `seed.e2e`) refuse to run against the local database file while the dev server is listening (override with `SKIP_DB_GUARD=true`), and `reset` now also removes embedded-replica sync metadata sidecars.

### Patch Changes

- libsql
- Updated dependencies
  - @m5kdev/commons@0.28.12
  - @m5kdev/config@0.28.12

## 0.28.11

### Patch Changes

- types
- Updated dependencies
  - @m5kdev/commons@0.28.11
  - @m5kdev/config@0.28.11

## 0.28.10

### Patch Changes

- types
- Updated dependencies
  - @m5kdev/commons@0.28.10
  - @m5kdev/config@0.28.10

## 0.28.9

### Patch Changes

- cookie fix
- Updated dependencies
  - @m5kdev/commons@0.28.9
  - @m5kdev/config@0.28.9

## 0.28.8

### Patch Changes

- notif
- Updated dependencies
  - @m5kdev/commons@0.28.8
  - @m5kdev/config@0.28.8

## 0.28.3

### Patch Changes

- otel imp
- Updated dependencies
  - @m5kdev/commons@0.28.3
  - @m5kdev/config@0.28.3

## 0.28.2

### Patch Changes

- otel logs
- Updated dependencies
  - @m5kdev/commons@0.28.2
  - @m5kdev/config@0.28.2

## 0.28.1

### Patch Changes

- otel db.query
- Updated dependencies
  - @m5kdev/commons@0.28.1
  - @m5kdev/config@0.28.1

## 0.28.0

### Minor Changes

- otel

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.28.0
  - @m5kdev/config@0.28.0

## 0.27.2

### Patch Changes

- temperature
- Updated dependencies
  - @m5kdev/commons@0.27.2
  - @m5kdev/config@0.27.2

## 0.27.1

### Patch Changes

- ai types
- Updated dependencies
  - @m5kdev/commons@0.27.1
  - @m5kdev/config@0.27.1

## 0.27.0

### Minor Changes

- ai rework

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.27.0
  - @m5kdev/config@0.27.0

## 0.26.6

### Patch Changes

- objec extraction fix
- Updated dependencies
  - @m5kdev/commons@0.26.6
  - @m5kdev/config@0.26.6

## 0.26.5

### Patch Changes

- man fix
- Updated dependencies
  - @m5kdev/commons@0.26.5
  - @m5kdev/config@0.26.5

## 0.26.4

### Patch Changes

- ai fix
- Updated dependencies
  - @m5kdev/commons@0.26.4
  - @m5kdev/config@0.26.4

## 0.26.3

### Patch Changes

- ai opt
- Updated dependencies
  - @m5kdev/commons@0.26.3
  - @m5kdev/config@0.26.3

## 0.26.2

### Patch Changes

- model
- Updated dependencies
  - @m5kdev/commons@0.26.2
  - @m5kdev/config@0.26.2

## 0.26.1

### Patch Changes

- ai starte
- Updated dependencies
  - @m5kdev/commons@0.26.1
  - @m5kdev/config@0.26.1

## 0.26.0

### Minor Changes

- ai agent object

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.26.0
  - @m5kdev/config@0.26.0

## 0.25.3

### Patch Changes

- reconcile
- Updated dependencies
  - @m5kdev/commons@0.25.3
  - @m5kdev/config@0.25.3

## 0.25.2

### Patch Changes

- errors 500
- Updated dependencies
  - @m5kdev/commons@0.25.2
  - @m5kdev/config@0.25.2

## 0.25.1

### Patch Changes

- error handeling
- Updated dependencies
  - @m5kdev/commons@0.25.1
  - @m5kdev/config@0.25.1

## 0.25.0

### Minor Changes

- roles

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.25.0
  - @m5kdev/config@0.25.0

## 0.24.0

### Minor Changes

- roles

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.24.0
  - @m5kdev/config@0.24.0

## 0.23.0

### Minor Changes

- i18next

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.23.0
  - @m5kdev/config@0.23.0

## 0.22.0

### Minor Changes

- i18n

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.22.0
  - @m5kdev/config@0.22.0

## 0.21.9

### Patch Changes

- table columns
- Updated dependencies
  - @m5kdev/commons@0.21.9
  - @m5kdev/config@0.21.9

## 0.21.7

### Patch Changes

- emails
- Updated dependencies
  - @m5kdev/commons@0.21.7
  - @m5kdev/config@0.21.7

## 0.21.4

### Patch Changes

- verify
- Updated dependencies
  - @m5kdev/commons@0.21.4
  - @m5kdev/config@0.21.4

## 0.21.3

### Patch Changes

- hide upgrade
- Updated dependencies
  - @m5kdev/commons@0.21.3
  - @m5kdev/config@0.21.3

## 0.21.2

### Patch Changes

- provider
- Updated dependencies
  - @m5kdev/commons@0.21.2
  - @m5kdev/config@0.21.2

## 0.21.1

### Patch Changes

- frontend rework
- Updated dependencies
  - @m5kdev/commons@0.21.1
  - @m5kdev/config@0.21.1

## 0.21.0

### Minor Changes

- frontend rework

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.21.0
  - @m5kdev/config@0.21.0

## 0.20.51

### Patch Changes

- admin create
- Updated dependencies
  - @m5kdev/commons@0.20.51
  - @m5kdev/config@0.20.51

## 0.20.50

### Patch Changes

- admin create org
- Updated dependencies
  - @m5kdev/commons@0.20.50
  - @m5kdev/config@0.20.50

## 0.20.49

### Patch Changes

- google oauth
- Updated dependencies
  - @m5kdev/commons@0.20.49
  - @m5kdev/config@0.20.49

## 0.20.48

### Patch Changes

- auth hooks
- Updated dependencies
  - @m5kdev/commons@0.20.48
  - @m5kdev/config@0.20.48

## 0.20.47

### Patch Changes

- auth hooks
- Updated dependencies
  - @m5kdev/commons@0.20.47
  - @m5kdev/config@0.20.47

## 0.20.38

### Patch Changes

- hooks
- Updated dependencies
  - @m5kdev/commons@0.20.38
  - @m5kdev/config@0.20.38

## 0.20.37

### Patch Changes

- hooks
- Updated dependencies
  - @m5kdev/commons@0.20.37
  - @m5kdev/config@0.20.37

## 0.20.34

### Patch Changes

- rc-5
- Updated dependencies
  - @m5kdev/commons@0.20.34
  - @m5kdev/config@0.20.34

## 0.20.33

### Patch Changes

- rc-4
- Updated dependencies
  - @m5kdev/commons@0.20.33
  - @m5kdev/config@0.20.33

## 0.20.32

### Patch Changes

- rc-4
- Updated dependencies
  - @m5kdev/commons@0.20.32
  - @m5kdev/config@0.20.32

## 0.20.31

### Patch Changes

- rc-3
- Updated dependencies
  - @m5kdev/commons@0.20.31
  - @m5kdev/config@0.20.31

## 0.20.30

### Patch Changes

- rc-2
- Updated dependencies
  - @m5kdev/commons@0.20.30
  - @m5kdev/config@0.20.30

## 0.20.29

### Patch Changes

- rc-1
- Updated dependencies
  - @m5kdev/commons@0.20.29
  - @m5kdev/config@0.20.29

## 0.20.8

### Patch Changes

- admin look
- Updated dependencies
  - @m5kdev/commons@0.20.8
  - @m5kdev/config@0.20.8

## 0.20.5

### Patch Changes

- organization
- Updated dependencies
  - @m5kdev/commons@0.20.5
  - @m5kdev/config@0.20.5

## 0.20.0

### Minor Changes

- auth compoinents

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.20.0
  - @m5kdev/config@0.20.0

## 0.19.3

### Patch Changes

- table bulkActions
- Updated dependencies
  - @m5kdev/commons@0.19.3
  - @m5kdev/config@0.19.3

## 0.19.2

### Patch Changes

- table props
- Updated dependencies
  - @m5kdev/commons@0.19.2
  - @m5kdev/config@0.19.2

## 0.19.1

### Patch Changes

- table empty
- Updated dependencies
  - @m5kdev/commons@0.19.1
  - @m5kdev/config@0.19.1

## 0.19.0

### Minor Changes

- table heroui

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.19.0
  - @m5kdev/config@0.19.0

## 0.18.0

### Minor Changes

- modules rc

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.18.0
  - @m5kdev/config@0.18.0

## 0.17.7

### Patch Changes

- debug 2
- Updated dependencies
  - @m5kdev/commons@0.17.7
  - @m5kdev/config@0.17.7

## 0.17.6

### Patch Changes

- debug
- Updated dependencies
  - @m5kdev/commons@0.17.6
  - @m5kdev/config@0.17.6

## 0.17.5

### Patch Changes

- placement
- Updated dependencies
  - @m5kdev/commons@0.17.5
  - @m5kdev/config@0.17.5

## 0.17.4

### Patch Changes

- procedure fix
- Updated dependencies
  - @m5kdev/commons@0.17.4
  - @m5kdev/config@0.17.4

## 0.17.3

### Patch Changes

- invitation ui
- Updated dependencies
  - @m5kdev/commons@0.17.3
  - @m5kdev/config@0.17.3

## 0.17.2

### Patch Changes

- org invitation
- Updated dependencies
  - @m5kdev/commons@0.17.2
  - @m5kdev/config@0.17.2

## 0.17.1

### Patch Changes

- app types fix trpc
- Updated dependencies
  - @m5kdev/commons@0.17.1
  - @m5kdev/config@0.17.1

## 0.17.0

### Minor Changes

- app provider

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.17.0
  - @m5kdev/config@0.17.0

## 0.16.9

### Patch Changes

- absolute callback url
- Updated dependencies
  - @m5kdev/commons@0.16.9
  - @m5kdev/config@0.16.9

## 0.16.8

### Patch Changes

- callback url
- Updated dependencies
  - @m5kdev/commons@0.16.8
  - @m5kdev/config@0.16.8

## 0.16.7

### Patch Changes

- login redirect
- Updated dependencies
  - @m5kdev/commons@0.16.7
  - @m5kdev/config@0.16.7

## 0.16.6

### Patch Changes

- sidbar fixes
- Updated dependencies
  - @m5kdev/commons@0.16.6
  - @m5kdev/config@0.16.6

## 0.16.5

### Patch Changes

- badges fix
- Updated dependencies
  - @m5kdev/commons@0.16.5
  - @m5kdev/config@0.16.5

## 0.16.4

### Patch Changes

- colors sidebar
- Updated dependencies
  - @m5kdev/commons@0.16.4
  - @m5kdev/config@0.16.4

## 0.16.3

### Patch Changes

- dropdown
- Updated dependencies
  - @m5kdev/commons@0.16.3
  - @m5kdev/config@0.16.3

## 0.16.2

### Patch Changes

- sidebar
- Updated dependencies
  - @m5kdev/commons@0.16.2
  - @m5kdev/config@0.16.2

## 0.16.1

### Patch Changes

- sidebar
- Updated dependencies
  - @m5kdev/commons@0.16.1
  - @m5kdev/config@0.16.1

## 0.16.0

### Minor Changes

- heroui v3

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.16.0
  - @m5kdev/config@0.16.0

## 0.15.3

### Patch Changes

- types
- Updated dependencies
  - @m5kdev/commons@0.15.3
  - @m5kdev/config@0.15.3

## 0.15.2

### Patch Changes

- trpc types
- Updated dependencies
  - @m5kdev/commons@0.15.2
  - @m5kdev/config@0.15.2

## 0.15.1

### Patch Changes

- cli
- Updated dependencies
  - @m5kdev/commons@0.15.1
  - @m5kdev/config@0.15.1

## 0.15.0

### Minor Changes

- framework

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.15.0
  - @m5kdev/config@0.15.0

## 0.14.0

### Minor Changes

- file db

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.14.0
  - @m5kdev/config@0.14.0

## 0.13.1

### Patch Changes

- throwable
- Updated dependencies
  - @m5kdev/commons@0.13.1
  - @m5kdev/config@0.13.1

## 0.13.0

### Minor Changes

- notifications

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.13.0
  - @m5kdev/config@0.13.0

## 0.12.0

### Minor Changes

- cron

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.12.0
  - @m5kdev/config@0.12.0

## 0.11.0

### Minor Changes

- handler

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.11.0
  - @m5kdev/config@0.11.0

## 0.10.1

### Patch Changes

- job ids
- Updated dependencies
  - @m5kdev/commons@0.10.1
  - @m5kdev/config@0.10.1

## 0.10.0

### Minor Changes

- workflows

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.10.0
  - @m5kdev/config@0.10.0

## 0.9.8

### Patch Changes

- ownership
- Updated dependencies
  - @m5kdev/commons@0.9.8
  - @m5kdev/config@0.9.8

## 0.9.7

### Patch Changes

- log level
- Updated dependencies
  - @m5kdev/commons@0.9.7
  - @m5kdev/config@0.9.7

## 0.9.6

### Patch Changes

- soft delete
- Updated dependencies
  - @m5kdev/commons@0.9.6
  - @m5kdev/config@0.9.6

## 0.9.5

### Patch Changes

- error
- Updated dependencies
  - @m5kdev/commons@0.9.5
  - @m5kdev/config@0.9.5

## 0.9.4

### Patch Changes

- video ffmpeg
- Updated dependencies
  - @m5kdev/commons@0.9.4
  - @m5kdev/config@0.9.4

## 0.9.3

### Patch Changes

- exports
- Updated dependencies
  - @m5kdev/commons@0.9.3
  - @m5kdev/config@0.9.3

## 0.9.2

### Patch Changes

- pdf service
- Updated dependencies
  - @m5kdev/commons@0.9.2
  - @m5kdev/config@0.9.2

## 0.9.1

### Patch Changes

- loadResource
- Updated dependencies
  - @m5kdev/commons@0.9.1
  - @m5kdev/config@0.9.1

## 0.9.0

### Minor Changes

- docx service

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.9.0
  - @m5kdev/config@0.9.0

## 0.8.11

### Patch Changes

- short qs
- Updated dependencies
  - @m5kdev/commons@0.8.11
  - @m5kdev/config@0.8.11

## 0.8.10

### Patch Changes

- jsonArray support
- Updated dependencies
  - @m5kdev/commons@0.8.10
  - @m5kdev/config@0.8.10

## 0.8.9

### Patch Changes

- hero ui ver
- Updated dependencies
  - @m5kdev/commons@0.8.9
  - @m5kdev/config@0.8.9

## 0.8.8

### Patch Changes

- global filter
- Updated dependencies
  - @m5kdev/commons@0.8.8
  - @m5kdev/config@0.8.8

## 0.8.7

### Patch Changes

- rm fluent-ffmpeg
- Updated dependencies
  - @m5kdev/commons@0.8.7
  - @m5kdev/config@0.8.7

## 0.8.6

### Patch Changes

- ai retry
- Updated dependencies
  - @m5kdev/commons@0.8.6
  - @m5kdev/config@0.8.6

## 0.8.5

### Patch Changes

- export
- Updated dependencies
  - @m5kdev/commons@0.8.5
  - @m5kdev/config@0.8.5

## 0.8.4

### Patch Changes

- copy dist
- Updated dependencies
  - @m5kdev/commons@0.8.4
  - @m5kdev/config@0.8.4

## 0.8.3

### Patch Changes

- frontend
- Updated dependencies
  - @m5kdev/commons@0.8.3
  - @m5kdev/config@0.8.3

## 0.8.2

### Patch Changes

- types
- Updated dependencies
  - @m5kdev/commons@0.8.2
  - @m5kdev/config@0.8.2

## 0.8.1

### Patch Changes

- exports
- Updated dependencies
  - @m5kdev/commons@0.8.1
  - @m5kdev/config@0.8.1

## 0.8.0

### Minor Changes

- tsdown

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.8.0
  - @m5kdev/config@0.8.0

## 0.7.0

### Minor Changes

- procedures

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.7.0
  - @m5kdev/config@0.7.0

## 0.6.0

### Minor Changes

- procedures

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.6.0
  - @m5kdev/config@0.6.0

## 0.5.0

### Minor Changes

- ai repair

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.5.0
  - @m5kdev/config@0.5.0

## 0.4.0

### Minor Changes

- cli

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.4.0
  - @m5kdev/config@0.4.0

## 0.3.5

### Patch Changes

- organization preferences
- Updated dependencies
  - @m5kdev/commons@0.3.5
  - @m5kdev/config@0.3.5

## 0.3.4

### Patch Changes

- deps
- Updated dependencies
  - @m5kdev/commons@0.3.4
  - @m5kdev/config@0.3.4

## 0.3.3

### Patch Changes

- css
- Updated dependencies
  - @m5kdev/commons@0.3.3
  - @m5kdev/config@0.3.3

## 0.3.2

### Patch Changes

- table
- Updated dependencies
  - @m5kdev/commons@0.3.2
  - @m5kdev/config@0.3.2

## 0.3.1

### Patch Changes

- translations
- Updated dependencies
  - @m5kdev/commons@0.3.1
  - @m5kdev/config@0.3.1

## 0.3.0

### Minor Changes

- relative

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.3.0
  - @m5kdev/config@0.3.0

## 0.2.0

### Minor Changes

- trcp rework

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.2.0
  - @m5kdev/config@0.2.0

## 0.1.5

### Patch Changes

- declarations
- Updated dependencies
  - @m5kdev/commons@0.1.5
  - @m5kdev/config@0.1.5

## 0.1.4

### Patch Changes

- build added
- Updated dependencies
  - @m5kdev/commons@0.1.4
  - @m5kdev/config@0.1.4

## 0.1.3

### Patch Changes

- build js
- Updated dependencies
  - @m5kdev/commons@0.1.3
  - @m5kdev/config@0.1.3

## 0.1.2

### Patch Changes

- build
- Updated dependencies
  - @m5kdev/commons@0.1.2
  - @m5kdev/config@0.1.2

## 0.1.1

### Patch Changes

- exports
- Updated dependencies
  - @m5kdev/commons@0.1.1
  - @m5kdev/config@0.1.1
