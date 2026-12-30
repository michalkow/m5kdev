# @m5kdev/commons

## 0.51.8

## 0.51.7

## 0.51.6

### Patch Changes

- d3af5b6: Permission checks now share one decision path for single records, filtered collections and paginated results.
  Waitlist signup verifies the proof against the validated invitation and respects custom repository denials.
  Apps such as Starter Expo can refresh sessions without initializing i18next or triggering a translation error.
  Clay now reports a failed outbound delivery immediately and preserves the upstream cause instead of waiting for a callback timeout.
  Generated Playwright tests check the MCP tools available for the selected modules.
  Shared client controls, schema helpers, email templates and media adapters reuse common implementations.
  The reference app reuses its validated startup configuration without requesting it a second time.

## 0.51.5

## 0.51.4

### Patch Changes

- 142a463: Added workflow.statuses and the workflow_get_status MCP tool so clients can check up to 50 of their jobs without retrieving inputs, outputs or internal errors.

  Applications using WorkflowModule with MCP gain a new catalog entry on upgrade. Review grants before rollout. The tool checks User and Deployment environment, and can report that User's progress across Organizations.

## 0.51.3

## 0.51.2

## 0.51.1

## 0.51.0

## 0.50.1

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

### Patch Changes

- 456f98d: Send a persisted message when the Support AI cannot answer and hands a request to a person, with editable templates for every app locale in Support settings. Preserve unanswered metrics, human takeover and retry safety, and document the behavior in generated apps.

## 0.47.1

### Patch Changes

- 0515ea7: Support host-selected branded SPA documents and a validated embedded-or-fetched public application bootstrap, preserving native endpoints and safely handling direct index requests.

  Share blocking appearance startup and theme persistence across framework theme entry points, including legacy preferences and browsers with restricted storage.

  Allow MCP login and consent to retain the entered Experience through signed, nonce-bound presentation continuations without changing canonical token authority.

  Add auth route replacements, cancellable email/social signup preparation, configurable legal links, and preference-screen content slots.

  Expose the inventoried batch upload helper through a public frontend package export.

## 0.47.0

### Minor Changes

- a54c045: Support starts conversations in the requester’s saved language and reserves manual language overrides and case state changes for platform staff. AI can resolve a case after the requester accepts its invitation, and the desk can set the inactivity period in days. The customer widget uses an accent-tinted header and one focus indicator around the reply field.

## 0.46.2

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

- caba6f7: Record an optional client source on Support Case openings and later messages, expose it through history and synchronization, and bind it to idempotent retries while preserving authenticated authorship and clearing labels during redaction or staff identity erasure.

  Allow React widgets, panels and admin routes to configure the source and display it in the Support desk. Document framework React composition and independent HTTP clients, including native bearer sessions, sending, receiving, reconnect recovery and read receipts.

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

## 0.45.2

No changes in this release.

## 0.45.1

No changes in this release.

## 0.45.0

No changes in this release.

## 0.44.0

No changes in this release.

## 0.43.1

No changes in this release.

## 0.43.0

No changes in this release.

## 0.42.0

No changes in this release.

## 0.41.1

No changes in this release.

## 0.41.0

### Minor Changes

- 8a8efeb: Lockstep Express to 5.3.0: brace named splats, Auth-before-json, Kernel Stripe webhook raw skip, OTEL JS SDK 2, and Bull Board 9.10.4.

## 0.40.2

No changes in this release.

## 0.40.1

### Patch Changes

- Auth Close, Restore, and Purge replace Better Auth deleteUser for Users and Organizations.
  Preferences Danger zones Close a User or Organization in-app; Admin can Close, Restore, or Purge, distinct from Ban.
  With Workflow registered, a daily sweep Purges Closed rows after closeAfterDays (default 30).

## 0.40.0

No changes in this release.

## 0.39.0

## Unreleased

- Better Auth 1.7 boots without SCHEMA_MISMATCH: apikeys has configId (default "default"), required referenceId, and nullable userId.
- NuqsTable Filters, Group by, and Columns labels follow the active locale.
- Table filter operators such as Equals, One Of, and Is Empty follow the active locale.
- Language pickers show each language in its native name, so Polish stays Polski regardless of the UI language.

## 0.38.22

No changes in this release.

## 0.38.21

### Patch Changes

- AdminActor can waive a card-on Trial with allowCardlessTrial, starting at most one cardless Trial per Stripe environment.
  Clearing the switch keeps Trial and sets ownerMustAddPaymentMethod so the Owner is gated to Billing Portal until they add a card.

## 0.38.20

### Patch Changes

- Optional `freeTrialDays` on each catalog Price overrides plan `freeTrial.days`; `0` means no Trial for that Price.
  Checkout, card-off Trial start, Admin Create Subscription prefill, and Plan badge/CTA use the billed Price.

## 0.38.19

No changes in this release.

## 0.38.18

### Patch Changes

- Sign-up can pass a Trial Price (`?price=`, `User-Price-Id`, OAuth `userPriceId`) so Trial and Checkout use that Price instead of the catalog default.
  A Trial Plan Price at sign-up sets Organization currency and takes precedence over `User-Currency`.
  The Plan page shows the Price picked at sign-up when Trial requires a payment method.

## 0.38.17

No changes in this release.

## 0.38.16

No changes in this release.

## 0.38.15

### Patch Changes

- Keep a local Subscription per Stripe environment so production admin and paywall ignore sandbox Plan, Price, and Trial.
  Kernel does not stamp existing rows; apps generate Drizzle for `subscriptions.environment` and run the documented stamp/collapse SQL.

## 0.38.14

No changes in this release.

## 0.38.13

### Patch Changes

- AdminActor can set Organization `billingExempt` (Skip subscription check) so that Organization skips the paywall and Seat billing while it migrates onto paid billing; new Organizations start false and Kernel does not backfill.
  BillingProvider skips `getActiveSubscription` when the active Organization is exempt; `skipPlanCheck` still skips the whole app.

## 0.38.12

### Patch Changes

- Billing Module admin Create Subscription can start a Trial with Admin-entered days (pre-filled from the Trial Plan's `freeTrial.days`) on any catalog Price, as an alternative to a Coupon; an Admin Trial ends like catalog Trial.
  Without a payment method on the Customer, Create Subscription now requires a Trial or a 100%-off Coupon and is refused with a clear message instead of a Stripe error; an unknown Coupon id is refused as not found.
  Billing Module admin shows the catalog environment (Production / Sandbox), and `listAdminOrganizationBilling` returns `environment` plus each row's `defaultTrialDays`.

## 0.38.11

### Patch Changes

- Billing Module admin applies, replaces, or removes one existing Stripe Coupon and creates a Subscription on a catalog Price with an optional Coupon; the Complimentary enroll and remove Procedures are removed.
  AdminActor can create a missing Stripe Customer and set Organization currency when it is null, under the owned-Organization currency lock.
  Organizations store a separate sandbox Stripe Customer id (`stripe_sandbox_customer_id`) selected by the now-required `ResolvedStripePlans.environment`, so a sandbox Customer never overwrites the production one.
  A failed invoice without a payment method now stays `past_due` instead of canceling, and removing a Coupon never cancels.

## 0.38.10

### Patch Changes

- Auth Admin panel accepts optional sidecar `extraLinks` and `extraRoutes` so Module admin hangs beside Users / Organizations / Waitlist.
  AdminActor can enroll, replace, or remove Complimentary (a 100% Stripe Coupon) and cancel Organization Subscriptions from Billing Module admin.

## 0.38.9

### Patch Changes

- Start Trial on the Trial Plan's default Price at Organization create, or at Checkout when the catalog requires a payment method.
  Remove Interval pick; convert bills the Price chosen at start.
  The Trial Plan catalog is a per-currency map; card-off Trial Products must set `defaultPriceId`.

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

- sse

## 0.34.0

### Minor Changes

- base

## 0.33.0

### Minor Changes

- catalog

## 0.32.9

### Patch Changes

- extracted

## 0.32.8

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

## 0.31.11

### Patch Changes

- agentobject

## 0.31.10

### Patch Changes

- otel errors

## 0.31.9

### Patch Changes

- hrana otel

## 0.31.8

### Patch Changes

- otel hrana

## 0.31.7

### Patch Changes

- ai fallbacks

## 0.31.6

### Patch Changes

- suffix

## 0.31.5

### Patch Changes

- temp

## 0.31.4

### Patch Changes

- extract object

## 0.31.2

### Patch Changes

- span rename

## 0.31.1

### Patch Changes

- cli doctor

## 0.31.0

### Minor Changes

- cli tools

## 0.30.0

### Minor Changes

- ai generate

## 0.29.0

### Minor Changes

- align

## 0.28.13

### Patch Changes

- claude support

## 0.28.12

### Patch Changes

- libsql

## 0.28.11

### Patch Changes

- types

## 0.28.10

### Patch Changes

- types

## 0.28.9

### Patch Changes

- cookie fix

## 0.28.8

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

## 0.21.9

### Patch Changes

- table columns

## 0.21.7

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

## 0.20.51

### Patch Changes

- admin create

## 0.20.50

### Patch Changes

- admin create org

## 0.20.49

### Patch Changes

- google oauth

## 0.20.48

### Patch Changes

- auth hooks

## 0.20.47

### Patch Changes

- auth hooks

## 0.20.38

### Patch Changes

- hooks

## 0.20.37

### Patch Changes

- hooks

## 0.20.34

### Patch Changes

- rc-5

## 0.20.33

### Patch Changes

- rc-4

## 0.20.32

### Patch Changes

- rc-4

## 0.20.31

### Patch Changes

- rc-3

## 0.20.30

### Patch Changes

- rc-2

## 0.20.29

### Patch Changes

- rc-1

## 0.20.8

### Patch Changes

- admin look

## 0.20.5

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

## 0.4.0

### Minor Changes

- cli

## 0.3.5

### Patch Changes

- organization preferences

## 0.3.4

### Patch Changes

- deps

## 0.3.3

### Patch Changes

- css

## 0.3.2

### Patch Changes

- table

## 0.3.1

### Patch Changes

- translations

## 0.3.0

### Minor Changes

- relative

## 0.2.0

### Minor Changes

- trcp rework

## 0.1.5

### Patch Changes

- declarations

## 0.1.4

### Patch Changes

- build added

## 0.1.3

### Patch Changes

- build js

## 0.1.2

### Patch Changes

- build

## 0.1.1

### Patch Changes

- exports
