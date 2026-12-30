# @m5kdev/web-ui

## 0.51.8

### Patch Changes

- @m5kdev/frontend@0.51.8
- @m5kdev/commons@0.51.8

## 0.51.7

### Patch Changes

- @m5kdev/frontend@0.51.7
- @m5kdev/commons@0.51.7

## 0.51.6

### Patch Changes

- d3af5b6: Permission checks now share one decision path for single records, filtered collections and paginated results.
  Waitlist signup verifies the proof against the validated invitation and respects custom repository denials.
  Apps such as Starter Expo can refresh sessions without initializing i18next or triggering a translation error.
  Clay now reports a failed outbound delivery immediately and preserves the upstream cause instead of waiting for a callback timeout.
  Generated Playwright tests check the MCP tools available for the selected modules.
  Shared client controls, schema helpers, email templates and media adapters reuse common implementations.
  The reference app reuses its validated startup configuration without requesting it a second time.
- Updated dependencies [d3af5b6]
- Updated dependencies [d3af5b6]
  - @m5kdev/commons@0.51.6
  - @m5kdev/frontend@0.51.6

## 0.51.5

### Patch Changes

- @m5kdev/frontend@0.51.5
- @m5kdev/commons@0.51.5

## 0.51.4

### Patch Changes

- Updated dependencies [142a463]
  - @m5kdev/commons@0.51.4
  - @m5kdev/frontend@0.51.4

## 0.51.3

### Patch Changes

- d011c37: Choose an icon-only support button or provide a custom trigger while keeping the existing icon and text by default.
  - @m5kdev/commons@0.51.3
  - @m5kdev/frontend@0.51.3

## 0.51.2

### Patch Changes

- @m5kdev/frontend@0.51.2
- @m5kdev/commons@0.51.2

## 0.51.1

### Patch Changes

- @m5kdev/frontend@0.51.1
- @m5kdev/commons@0.51.1

## 0.51.0

### Minor Changes

- bd57ee2: Defer automatic owner Organization creation when signup has a live email invitation, and offer verified Users a primary invitation-join action before shared protected routes and billing paywalls. Creating a separate Organization is an explicit secondary action with subscription guidance, preserved signup billing intent, and duplicate-submission protection.

### Patch Changes

- @m5kdev/frontend@0.51.0
- @m5kdev/commons@0.51.0

## 0.50.1

### Patch Changes

- a58a6c3: Generated apps now instruct contributors to design public APIs from usage examples and update the affected documentation even when implementing directly.

  The Backend and Web UI package guides now point developers to setup examples, module APIs and upgrade instructions.
  - @m5kdev/frontend@0.50.1
  - @m5kdev/commons@0.50.1

## 0.50.0

### Minor Changes

- 72631fd: Define Agent instructions and ordered chat, structured output and research model selections in synchronous prompt factories. Render prompt templates without logging their content. Meter direct OpenRouter and native Mastra operations, including background Memory calls, and enforce optional monthly USD allowances. Validate structured output in separate safe and strict stages with budgeted repairs. Migrate scored model presets and duplicate Agent APIs to ordered task lists and native results. Stream tentative replies to Conversation and headless clients with explicit partial preservation. Starter includes an attributed link-extraction command and opt-in allowance enforcement. The Support documentation assistant uses managed Agent execution with per-step Support reservations.
- 9c0bde7: Add organization Test plans for internal testing without Stripe and Product access diagnostics showing effective sources, bundles, capabilities, and per-experience availability. Enforce configured experience product ceilings in service, transport, and frontend checks while preserving neutral API/MCP access and legacy exemptions during migration. Billing consumers must register and migrate the new assignment table, then deploy the server before or together with the upgraded web bundle. Include the assignment export in generated app schemas; consumers generate their own migrations. Starter's separate generated migrations capture assignment storage and pre-existing Support guest schema drift, with a populated-target rollout gate for the Support changes.

### Patch Changes

- Updated dependencies [72631fd]
- Updated dependencies [9c0bde7]
  - @m5kdev/commons@0.50.0
  - @m5kdev/frontend@0.50.0

## 0.49.0

### Minor Changes

- c5e5fd3: Add product-bound guest Support with private device-local tokens, shared customer operations and unverified contact details in the existing desk. Case types now distinguish User and guest ownership with nullable userId; applications must generate the additive requester migration before running the updated backend.

  Provide a reusable Expo guest Support chat with private caller-owned storage, safe retries, active-only recovery, files, citations, handoff and feedback. File-only replies now publish without translating empty text.

  Coordinate Guest session persistence across client instances, bound request and upload waits, recover interrupted case/feedback loads, and renew rejected upload authorizations while retaining exact submitted commands. Keep attachment-only publication previews private by rejecting previews without text. Preserve guest product metadata separately from documentation Experiences and retain viewing renditions in the standalone client contract.

  Ship the React Table dependency referenced by public Frontend declarations so isolated consumers retain typed table callbacks.

### Patch Changes

- Updated dependencies [c5e5fd3]
  - @m5kdev/commons@0.49.0
  - @m5kdev/frontend@0.49.0

## 0.48.1

### Patch Changes

- cd1ae31: Render Support messages, originals and viewing translations as safe Markdown. Instruct the Support assistant to format replies as Markdown with links to retrieved public guides, and preserve formatting and link destinations during translation.
  - @m5kdev/frontend@0.48.1
  - @m5kdev/commons@0.48.1

## 0.48.0

### Minor Changes

- d833663: Run model-backed Support answers through a Mastra Agent with scoped semantic documentation search and read tools, persisted reusable embeddings, and reservations for each model step. Existing model-backed assistants must configure an embedding model, an indexing allowance and a provisioned AI vector store; custom assistant providers receive documentation tools in place of a sources array.

  Explain human handling in the Support widget after an AI handoff and include the updated guidance in generated apps.

### Patch Changes

- 456f98d: Send a persisted message when the Support AI cannot answer and hands a request to a person, with editable templates for every app locale in Support settings. Preserve unanswered metrics, human takeover and retry safety, and document the behavior in generated apps.
- Updated dependencies [456f98d]
  - @m5kdev/commons@0.48.0
  - @m5kdev/frontend@0.48.0

## 0.47.1

### Patch Changes

- 0515ea7: Support host-selected branded SPA documents and a validated embedded-or-fetched public application bootstrap, preserving native endpoints and safely handling direct index requests.

  Share blocking appearance startup and theme persistence across framework theme entry points, including legacy preferences and browsers with restricted storage.

  Allow MCP login and consent to retain the entered Experience through signed, nonce-bound presentation continuations without changing canonical token authority.

  Add auth route replacements, cancellable email/social signup preparation, configurable legal links, and preference-screen content slots.

  Expose the inventoried batch upload helper through a public frontend package export.

- cb898f1: Preserve independent Support settings drafts across section saves and coordinate their accepted revision and pending state.

  Resolve stale Support settings revisions through an explicit refresh and review while retaining edits, with a choice to keep or discard drafts before saving again.

- Updated dependencies [0515ea7]
- Updated dependencies [cb898f1]
  - @m5kdev/commons@0.47.1
  - @m5kdev/frontend@0.47.1

## 0.47.0

### Minor Changes

- a54c045: Support starts conversations in the requester’s saved language and reserves manual language overrides and case state changes for platform staff. AI can resolve a case after the requester accepts its invitation, and the desk can set the inactivity period in days. The customer widget uses an accent-tinted header and one focus indicator around the reply field.

### Patch Changes

- 6a3fe41: Prevent the Support settings section from duplicating after saving AI or translation settings.
- Updated dependencies [a54c045]
  - @m5kdev/commons@0.47.0
  - @m5kdev/frontend@0.47.0

## 0.46.2

### Patch Changes

- c10600f: Preserve saved Support settings and calendar field values, and validate enabled AI and translation usage limits before saving.
- 73f45e5: Use the application sidebar for admin navigation, with icons for module links and a Back to app link above the profile. Give the Support desk inbox, reports and settings the full admin content pane.
  - @m5kdev/commons@0.46.2
  - @m5kdev/frontend@0.46.2

## 0.46.1

### Patch Changes

- c2298de: Start a Support conversation with a message and continue it in the chat widget. The global admin inbox has Open and Resolved queues, searchable people, selectable filters, private notes and inline file attachments. Case subjects are optional and list results include requester names and public message previews.
- Updated dependencies [c2298de]
  - @m5kdev/commons@0.46.1
  - @m5kdev/frontend@0.46.1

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

- Updated dependencies [caba6f7]
- Updated dependencies [caba6f7]
  - @m5kdev/commons@0.46.0
  - @m5kdev/frontend@0.46.0

## 0.45.6

### Patch Changes

- ad9e57f: Upgrade HeroUI to 3.2.7 and pin compatible React Aria peers so consumers resolve required modules such as Sheet.

  Migrate Checkbox, Radio, and Switch compositions to wrap Control and labels in Content, and add accessible names to billing switches and SelectChips.

- @m5kdev/commons@0.45.6
  - @m5kdev/frontend@0.45.6

## 0.45.5

### Patch Changes

- @m5kdev/frontend@0.45.5
  - @m5kdev/commons@0.45.5

## 0.45.4

### Patch Changes

- 02bf5d5: Load organization profile metadata without hydrating Memberships that may not have a User, and distinguish loading, access, and query-error states in organization settings.
- Updated dependencies [02bf5d5]
  - @m5kdev/frontend@0.45.4
  - @m5kdev/commons@0.45.4

## 0.45.3

### Patch Changes

- 72ccbab: Support domain-selected Experiences with reusable Brand Profiles, validated origins, public bootstrap configuration and permanent single-Experience shorthand.

  Preserve the selected Experience through authentication, invitations, account claims, Connections and Checkout/Portal returns, with contextual billing customization and explicit email communication policies. Support approved Experience references for delayed Notification mail and recheck current recipients before delivery.

  Keep app-owned product shells independent of Organization Entitlements and Grants, isolate Organization-scoped query state, and handle access-query errors explicitly. Allow claims to finish after password creation across retries and reloads, and keep generated invitation links visible for a separate Copy action.

  Keep password-policy errors on recovery forms instead of reporting valid links as expired.

  Update web and Expo Starter wiring, localized help, generated templates and adoption guidance.

- 3b57354: Expose an optional AuthProvider onSignIn callback for successful email/password and correlated OAuth sign-ins, without counting restored or refreshed sessions.
- Updated dependencies [72ccbab]
- Updated dependencies [3b57354]
  - @m5kdev/commons@0.45.3
  - @m5kdev/frontend@0.45.3

## 0.45.2

### Patch Changes

- 7dfbaab: AuthProvider now calls an optional onSignIn callback only after a successful authentication action, not a session load or refresh.
  Public login, signup, and OAuth flows record those completions, and AuthPublicRouter mounts `/auth/sign-in/:attemptId` so the callback also runs after social redirects.
- Updated dependencies [7dfbaab]
  - @m5kdev/frontend@0.45.2
  - @m5kdev/commons@0.45.2

## 0.45.1

### Patch Changes

- @m5kdev/frontend@0.45.1
  - @m5kdev/commons@0.45.1

## 0.45.0

### Minor Changes

- b3b7cb8: Replace Sentry reporter imports, hints, and sentryEventId with optional PostHog initialization, flat error properties, and errorEventId, preserving causes, capture-once behavior, Actor identity, and OpenTelemetry context across services, HTTP, Workflows, and unhandled process failures.
  Capture browser and React failures with authenticated User/Organization context and a translated recovery screen; make session-owned sign-out awaitable so logout and account closure clear reporting identity before navigation.
  Upload matching Vite source maps privately per Deployment environment, delete maps after successful upload, keep upload credentials out of browser and runtime configuration, and invalidate build caches when upload configuration changes.
  Align Starter and generated apps, declare Express 5 types as a backend peer and Node test types in Webapp, preserve optional feature boundaries, and document the 0.45.0 consumer migration.

### Patch Changes

- Updated dependencies [b3b7cb8]
  - @m5kdev/frontend@0.45.0
  - @m5kdev/commons@0.45.0

## 0.44.0

### Patch Changes

- @m5kdev/frontend@0.44.0
  - @m5kdev/commons@0.44.0

## 0.43.1

### Patch Changes

- @m5kdev/frontend@0.43.1
  - @m5kdev/commons@0.43.1

## 0.43.0

### Patch Changes

- @m5kdev/frontend@0.43.0
  - @m5kdev/commons@0.43.0

## 0.42.0

### Patch Changes

- @m5kdev/frontend@0.42.0
  - @m5kdev/commons@0.42.0

## 0.41.1

### Patch Changes

- @m5kdev/frontend@0.41.1
  - @m5kdev/commons@0.41.1

## 0.41.0

### Minor Changes

- 8a8efeb: Lockstep Express to 5.3.0: brace named splats, Auth-before-json, Kernel Stripe webhook raw skip, OTEL JS SDK 2, and Bull Board 9.10.4.

### Patch Changes

- Updated dependencies
- Updated dependencies [8a8efeb]
  - @m5kdev/frontend@0.41.0
  - @m5kdev/commons@0.41.0

## 0.40.2

### Patch Changes

- @m5kdev/frontend@0.40.2
  - @m5kdev/commons@0.40.2

## 0.40.1

### Patch Changes

- Auth Close, Restore, and Purge replace Better Auth deleteUser for Users and Organizations.
  Preferences Danger zones Close a User or Organization in-app; Admin can Close, Restore, or Purge, distinct from Ban.
  With Workflow registered, a daily sweep Purges Closed rows after closeAfterDays (default 30).
- Updated dependencies
  - @m5kdev/commons@0.40.1
  - @m5kdev/frontend@0.40.1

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

- Updated dependencies [2218baf]
  - @m5kdev/frontend@0.40.0
  - @m5kdev/commons@0.40.0

## 0.39.0

### Patch Changes

- @m5kdev/frontend@0.39.0
- @m5kdev/commons@0.39.0

## Unreleased

- Accepting an organization invitation while signed in as a different account shows a switch-account prompt instead of spinning forever.
- Reset password no longer shows a duplicated title and login link.
- Better Auth 1.7 boots without SCHEMA_MISMATCH: apikeys has configId (default "default"), required referenceId, and nullable userId.
- NuqsTable Filters, Group by, and Columns labels follow the active locale.
- Table filter operators such as Equals, One Of, and Is Empty follow the active locale.
- Language pickers show each language in its native name, so Polish stays Polski regardless of the UI language.

## 0.38.22

### Patch Changes

- @m5kdev/frontend@0.38.22
  - @m5kdev/commons@0.38.22

## 0.38.21

### Patch Changes

- AdminActor can waive a card-on Trial with allowCardlessTrial, starting at most one cardless Trial per Stripe environment.
  Clearing the switch keeps Trial and sets ownerMustAddPaymentMethod so the Owner is gated to Billing Portal until they add a card.
- Updated dependencies
  - @m5kdev/commons@0.38.21
  - @m5kdev/frontend@0.38.21

## 0.38.20

### Patch Changes

- Optional `freeTrialDays` on each catalog Price overrides plan `freeTrial.days`; `0` means no Trial for that Price.
  Checkout, card-off Trial start, Admin Create Subscription prefill, and Plan badge/CTA use the billed Price.
- Updated dependencies
  - @m5kdev/commons@0.38.20
  - @m5kdev/frontend@0.38.20

## 0.38.19

### Patch Changes

- Translate the remaining hardcoded table, ErrorFallback and preferences editor strings into en and pl.
- @m5kdev/commons@0.38.19
  - @m5kdev/frontend@0.38.19

## 0.38.18

### Patch Changes

- Sign-up can pass a Trial Price (`?price=`, `User-Price-Id`, OAuth `userPriceId`) so Trial and Checkout use that Price instead of the catalog default.
  A Trial Plan Price at sign-up sets Organization currency and takes precedence over `User-Currency`.
  The Plan page shows the Price picked at sign-up when Trial requires a payment method.
- Updated dependencies
  - @m5kdev/commons@0.38.18
  - @m5kdev/frontend@0.38.18

## 0.38.17

### Patch Changes

- BillingPaywallProvider wraps BillingProvider and shows Organization Select, the impersonation banner, and an Admin panel link on the unpaid Plan page for User-role admin on their own session.
  Billing Module admin row actions are a 3-dot menu; Skip subscription check stays a Switch.
- @m5kdev/commons@0.38.17
  - @m5kdev/frontend@0.38.17

## 0.38.16

### Patch Changes

- @m5kdev/frontend@0.38.16
  - @m5kdev/commons@0.38.16

## 0.38.15

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.38.15
  - @m5kdev/frontend@0.38.15

## 0.38.14

### Patch Changes

- Auth Admin User Management lets an AdminActor change User Role (not self, not the last Active User-role admin), mark Email verified, and set a password.
  Changing locale remounts the Auth tree and refreshes the session without cookie cache so the UI and session follow the new language.
- Updated dependencies
  - @m5kdev/frontend@0.38.14
  - @m5kdev/commons@0.38.14

## 0.38.13

### Patch Changes

- AdminActor can set Organization `billingExempt` (Skip subscription check) so that Organization skips the paywall and Seat billing while it migrates onto paid billing; new Organizations start false and Kernel does not backfill.
  BillingProvider skips `getActiveSubscription` when the active Organization is exempt; `skipPlanCheck` still skips the whole app.
- Updated dependencies
  - @m5kdev/commons@0.38.13
  - @m5kdev/frontend@0.38.13

## 0.38.12

### Patch Changes

- Billing Module admin Create Subscription can start a Trial with Admin-entered days (pre-filled from the Trial Plan's `freeTrial.days`) on any catalog Price, as an alternative to a Coupon; an Admin Trial ends like catalog Trial.
  Without a payment method on the Customer, Create Subscription now requires a Trial or a 100%-off Coupon and is refused with a clear message instead of a Stripe error; an unknown Coupon id is refused as not found.
  Billing Module admin shows the catalog environment (Production / Sandbox), and `listAdminOrganizationBilling` returns `environment` plus each row's `defaultTrialDays`.
- Updated dependencies
  - @m5kdev/commons@0.38.12
  - @m5kdev/frontend@0.38.12

## 0.38.11

### Patch Changes

- Billing Module admin applies, replaces, or removes one existing Stripe Coupon and creates a Subscription on a catalog Price with an optional Coupon; the Complimentary enroll and remove Procedures are removed.
  AdminActor can create a missing Stripe Customer and set Organization currency when it is null, under the owned-Organization currency lock.
  Organizations store a separate sandbox Stripe Customer id (`stripe_sandbox_customer_id`) selected by the now-required `ResolvedStripePlans.environment`, so a sandbox Customer never overwrites the production one.
  A failed invoice without a payment method now stays `past_due` instead of canceling, and removing a Coupon never cancels.
- Updated dependencies
  - @m5kdev/commons@0.38.11
  - @m5kdev/frontend@0.38.11

## 0.38.10

### Patch Changes

- Auth Admin panel accepts optional sidecar `extraLinks` and `extraRoutes` so Module admin hangs beside Users / Organizations / Waitlist.
  AdminActor can enroll, replace, or remove Complimentary (a 100% Stripe Coupon) and cancel Organization Subscriptions from Billing Module admin.
- Updated dependencies
  - @m5kdev/commons@0.38.10
  - @m5kdev/frontend@0.38.10

## 0.38.9

### Patch Changes

- Start Trial on the Trial Plan's default Price at Organization create, or at Checkout when the catalog requires a payment method.
  Remove Interval pick; convert bills the Price chosen at start.
  The Trial Plan catalog is a per-currency map; card-off Trial Products must set `defaultPriceId`.
- Updated dependencies
  - @m5kdev/commons@0.38.9
  - @m5kdev/frontend@0.38.9

## 0.38.8

### Patch Changes

- filter
- Updated dependencies
  - @m5kdev/commons@0.38.8
  - @m5kdev/frontend@0.38.8

## 0.38.7

### Patch Changes

- pl fix
- Updated dependencies
  - @m5kdev/commons@0.38.7
  - @m5kdev/frontend@0.38.7

## 0.38.6

### Patch Changes

- filters i18n
- Updated dependencies
  - @m5kdev/commons@0.38.6
  - @m5kdev/frontend@0.38.6

## 0.38.5

### Patch Changes

- accepting invite check
- Updated dependencies
  - @m5kdev/commons@0.38.5
  - @m5kdev/frontend@0.38.5

## 0.38.4

### Patch Changes

- ui reset pass fix
- Updated dependencies
  - @m5kdev/commons@0.38.4
  - @m5kdev/frontend@0.38.4

## 0.38.3

### Patch Changes

- lang fixes
- Updated dependencies
  - @m5kdev/commons@0.38.3
  - @m5kdev/frontend@0.38.3

## 0.38.2

### Patch Changes

- Better Auth 1.7 boots without SCHEMA_MISMATCH: apikeys has configId (default "default"), required referenceId, and nullable userId.
- Updated dependencies
  - @m5kdev/commons@0.38.2
  - @m5kdev/frontend@0.38.2

## 0.38.1

### Patch Changes

- - Organization owners and admins can edit member names from the members page.
- Updated dependencies
  - @m5kdev/commons@0.38.1
  - @m5kdev/frontend@0.38.1

## 0.38.0

### Minor Changes

- Every publishable package and create-m5kdev share one Semver version.

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.38.0
  - @m5kdev/frontend@0.38.0

## 0.37.4

### Patch Changes

- mcp d
- Updated dependencies
  - @m5kdev/commons@0.37.4
  - @m5kdev/frontend@0.37.4

## 0.37.3

### Patch Changes

- mcp dynamic
- Updated dependencies
  - @m5kdev/commons@0.37.3
  - @m5kdev/frontend@0.37.3

## 0.37.2

### Patch Changes

- 0.37.2
- Updated dependencies
  - @m5kdev/commons@0.37.2
  - @m5kdev/frontend@0.37.2

## 0.37.1

### Patch Changes

- 0.37.1
- Updated dependencies
  - @m5kdev/commons@0.37.1
  - @m5kdev/frontend@0.37.1

## 0.37.0

### Minor Changes

- 0.37.0

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.37.0
  - @m5kdev/frontend@0.37.0

## 0.36.0

### Minor Changes

- 0.36.0

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.36.0
  - @m5kdev/frontend@0.36.0

## 0.35.0

### Minor Changes

- sse

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.35.0
  - @m5kdev/frontend@0.35.0

## 0.34.0

### Minor Changes

- base

### Patch Changes

- Updated dependencies
- Updated dependencies [9697356]
  - @m5kdev/commons@0.34.0
  - @m5kdev/frontend@0.34.0

## 0.33.0

### Minor Changes

- catalog

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.33.0
  - @m5kdev/frontend@0.33.0

## 0.32.9

### Patch Changes

- extracted
- Updated dependencies
  - @m5kdev/commons@0.32.9
  - @m5kdev/frontend@0.32.9

## 0.32.8

### Patch Changes

- createGeneratePromptParams
- Updated dependencies
  - @m5kdev/commons@0.32.8
  - @m5kdev/frontend@0.32.8

## 0.32.6

### Patch Changes

- fixes
- Updated dependencies
  - @m5kdev/commons@0.32.6
  - @m5kdev/frontend@0.32.6

## 0.32.5

### Patch Changes

- addFilters
- Updated dependencies
  - @m5kdev/commons@0.32.5
  - @m5kdev/frontend@0.32.5

## 0.32.4

### Patch Changes

- hrana
- Updated dependencies
  - @m5kdev/commons@0.32.4
  - @m5kdev/frontend@0.32.4

## 0.32.3

### Patch Changes

- logger
- Updated dependencies
  - @m5kdev/commons@0.32.3
  - @m5kdev/frontend@0.32.3

## 0.32.2

### Patch Changes

- org access
- Updated dependencies
  - @m5kdev/commons@0.32.2
  - @m5kdev/frontend@0.32.2

## 0.32.1

### Patch Changes

- web ai jobs
- Updated dependencies
  - @m5kdev/commons@0.32.1
  - @m5kdev/frontend@0.32.1

## 0.32.0

### Minor Changes

- member first

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.32.0
  - @m5kdev/frontend@0.32.0

## 0.31.11

### Patch Changes

- agentobject
- Updated dependencies
  - @m5kdev/commons@0.31.11
  - @m5kdev/frontend@0.31.11

## 0.31.10

### Patch Changes

- otel errors
- Updated dependencies
  - @m5kdev/commons@0.31.10
  - @m5kdev/frontend@0.31.10

## 0.31.9

### Patch Changes

- hrana otel
- Updated dependencies
  - @m5kdev/frontend@0.31.9
  - @m5kdev/commons@0.31.9

## 0.31.8

### Patch Changes

- otel hrana
- Updated dependencies
  - @m5kdev/commons@0.31.8
  - @m5kdev/frontend@0.31.8

## 0.31.7

### Patch Changes

- ai fallbacks
- Updated dependencies
  - @m5kdev/commons@0.31.7
  - @m5kdev/frontend@0.31.7

## 0.31.6

### Patch Changes

- suffix
- Updated dependencies
  - @m5kdev/commons@0.31.6
  - @m5kdev/frontend@0.31.6

## 0.31.5

### Patch Changes

- temp
- Updated dependencies
  - @m5kdev/commons@0.31.5
  - @m5kdev/frontend@0.31.5

## 0.31.4

### Patch Changes

- extract object
- Updated dependencies
  - @m5kdev/commons@0.31.4
  - @m5kdev/frontend@0.31.4

## 0.31.2

### Patch Changes

- span rename
- Updated dependencies
  - @m5kdev/commons@0.31.2
  - @m5kdev/frontend@0.31.2

## 0.31.1

### Patch Changes

- cli doctor
- Updated dependencies
  - @m5kdev/commons@0.31.1
  - @m5kdev/frontend@0.31.1

## 0.31.0

### Minor Changes

- cli tools

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.31.0
  - @m5kdev/frontend@0.31.0

## 0.30.0

### Minor Changes

- ai generate

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.30.0
  - @m5kdev/frontend@0.30.0

## 0.29.0

### Minor Changes

- align

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.29.0
  - @m5kdev/frontend@0.29.0

## 0.28.13

### Patch Changes

- claude support
- Updated dependencies
  - @m5kdev/commons@0.28.13
  - @m5kdev/frontend@0.28.13

## 0.28.12

### Patch Changes

- libsql
- Updated dependencies
  - @m5kdev/commons@0.28.12
  - @m5kdev/frontend@0.28.12

## 0.28.11

### Patch Changes

- types
- Updated dependencies
  - @m5kdev/frontend@0.28.11
  - @m5kdev/commons@0.28.11

## 0.28.10

### Patch Changes

- types
- Updated dependencies
  - @m5kdev/commons@0.28.10
  - @m5kdev/frontend@0.28.10

## 0.28.9

### Patch Changes

- cookie fix
- Updated dependencies
  - @m5kdev/commons@0.28.9
  - @m5kdev/frontend@0.28.9

## 0.28.8

### Patch Changes

- notif
- Updated dependencies
  - @m5kdev/frontend@0.28.8
  - @m5kdev/commons@0.28.8

## 0.28.3

### Patch Changes

- otel imp
- Updated dependencies
  - @m5kdev/commons@0.28.3
  - @m5kdev/frontend@0.28.3

## 0.28.2

### Patch Changes

- otel logs
- Updated dependencies
  - @m5kdev/commons@0.28.2
  - @m5kdev/frontend@0.28.2

## 0.28.1

### Patch Changes

- otel db.query
- Updated dependencies
  - @m5kdev/commons@0.28.1
  - @m5kdev/frontend@0.28.1

## 0.28.0

### Minor Changes

- otel

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.28.0
  - @m5kdev/frontend@0.28.0

## 0.27.2

### Patch Changes

- temperature
- Updated dependencies
  - @m5kdev/commons@0.27.2
  - @m5kdev/frontend@0.27.2

## 0.27.1

### Patch Changes

- ai types
- Updated dependencies
  - @m5kdev/commons@0.27.1
  - @m5kdev/frontend@0.27.1

## 0.27.0

### Minor Changes

- ai rework

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.27.0
  - @m5kdev/frontend@0.27.0

## 0.26.6

### Patch Changes

- objec extraction fix
- Updated dependencies
  - @m5kdev/commons@0.26.6
  - @m5kdev/frontend@0.26.6

## 0.26.5

### Patch Changes

- man fix
- Updated dependencies
  - @m5kdev/commons@0.26.5
  - @m5kdev/frontend@0.26.5

## 0.26.4

### Patch Changes

- ai fix
- Updated dependencies
  - @m5kdev/commons@0.26.4
  - @m5kdev/frontend@0.26.4

## 0.26.3

### Patch Changes

- ai opt
- Updated dependencies
  - @m5kdev/commons@0.26.3
  - @m5kdev/frontend@0.26.3

## 0.26.2

### Patch Changes

- model
- Updated dependencies
  - @m5kdev/commons@0.26.2
  - @m5kdev/frontend@0.26.2

## 0.26.1

### Patch Changes

- ai starte
- Updated dependencies
  - @m5kdev/frontend@0.26.1
  - @m5kdev/commons@0.26.1

## 0.26.0

### Minor Changes

- ai agent object

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.26.0
  - @m5kdev/frontend@0.26.0

## 0.25.3

### Patch Changes

- reconcile
- Updated dependencies
  - @m5kdev/commons@0.25.3
  - @m5kdev/frontend@0.25.3

## 0.25.2

### Patch Changes

- errors 500
- Updated dependencies
  - @m5kdev/commons@0.25.2
  - @m5kdev/frontend@0.25.2

## 0.25.1

### Patch Changes

- error handeling
- Updated dependencies
  - @m5kdev/commons@0.25.1
  - @m5kdev/frontend@0.25.1

## 0.25.0

### Minor Changes

- roles

### Patch Changes

- Updated dependencies
  - @m5kdev/frontend@0.25.0
  - @m5kdev/commons@0.25.0

## 0.24.0

### Minor Changes

- roles

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.24.0
  - @m5kdev/frontend@0.24.0

## 0.23.0

### Minor Changes

- i18next

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.23.0
  - @m5kdev/frontend@0.23.0

## 0.22.0

### Minor Changes

- i18n

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.22.0
  - @m5kdev/frontend@0.22.0

## 0.21.9

### Patch Changes

- table columns
- Updated dependencies
  - @m5kdev/commons@0.21.9
  - @m5kdev/frontend@0.21.9

## 0.21.7

### Patch Changes

- emails
- Updated dependencies
  - @m5kdev/frontend@0.21.7
  - @m5kdev/commons@0.21.7

## 0.21.4

### Patch Changes

- verify
- Updated dependencies
  - @m5kdev/commons@0.21.4
  - @m5kdev/frontend@0.21.4

## 0.21.3

### Patch Changes

- hide upgrade
- Updated dependencies
  - @m5kdev/commons@0.21.3
  - @m5kdev/frontend@0.21.3

## 0.21.2

### Patch Changes

- provider
- Updated dependencies
  - @m5kdev/commons@0.21.2
  - @m5kdev/frontend@0.21.2

## 0.21.1

### Patch Changes

- frontend rework
- Updated dependencies
  - @m5kdev/commons@0.21.1
  - @m5kdev/frontend@0.21.1

## 0.21.0

### Minor Changes

- frontend rework

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.21.0
  - @m5kdev/frontend@0.21.0

## 0.20.51

### Patch Changes

- admin create
- Updated dependencies
  - @m5kdev/frontend@0.20.51
  - @m5kdev/commons@0.20.51

## 0.20.50

### Patch Changes

- admin create org
- Updated dependencies
  - @m5kdev/commons@0.20.50
  - @m5kdev/frontend@0.20.50

## 0.20.49

### Patch Changes

- google oauth
- Updated dependencies
  - @m5kdev/commons@0.20.49
  - @m5kdev/frontend@0.20.49

## 0.20.48

### Patch Changes

- auth hooks
- Updated dependencies
  - @m5kdev/frontend@0.20.48
  - @m5kdev/commons@0.20.48

## 0.20.47

### Patch Changes

- auth hooks
- Updated dependencies
  - @m5kdev/commons@0.20.47
  - @m5kdev/frontend@0.20.47

## 0.20.38

### Patch Changes

- hooks
- Updated dependencies
  - @m5kdev/frontend@0.20.38
  - @m5kdev/commons@0.20.38

## 0.20.37

### Patch Changes

- hooks
- Updated dependencies
  - @m5kdev/frontend@0.20.37
  - @m5kdev/commons@0.20.37

## 0.20.34

### Patch Changes

- rc-5
- Updated dependencies
  - @m5kdev/commons@0.20.34
  - @m5kdev/frontend@0.20.34

## 0.20.33

### Patch Changes

- rc-4
- Updated dependencies
  - @m5kdev/frontend@0.20.33
  - @m5kdev/commons@0.20.33

## 0.20.32

### Patch Changes

- rc-4
- Updated dependencies
  - @m5kdev/frontend@0.20.32
  - @m5kdev/commons@0.20.32

## 0.20.31

### Patch Changes

- rc-3
- Updated dependencies
  - @m5kdev/frontend@0.20.31
  - @m5kdev/commons@0.20.31

## 0.20.30

### Patch Changes

- rc-2
- Updated dependencies
  - @m5kdev/frontend@0.20.30
  - @m5kdev/commons@0.20.30

## 0.20.29

### Patch Changes

- rc-1
- Updated dependencies
  - @m5kdev/frontend@0.20.29
  - @m5kdev/commons@0.20.29

## 0.20.8

### Patch Changes

- admin look
- Updated dependencies
  - @m5kdev/commons@0.20.8
  - @m5kdev/frontend@0.20.8

## 0.20.5

### Patch Changes

- organization
- Updated dependencies
  - @m5kdev/commons@0.20.5
  - @m5kdev/frontend@0.20.5

## 0.20.0

### Minor Changes

- auth compoinents

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.20.0
  - @m5kdev/frontend@0.20.0

## 0.19.3

### Patch Changes

- table bulkActions
- Updated dependencies
  - @m5kdev/commons@0.19.3
  - @m5kdev/frontend@0.19.3

## 0.19.2

### Patch Changes

- table props
- Updated dependencies
  - @m5kdev/commons@0.19.2
  - @m5kdev/frontend@0.19.2

## 0.19.1

### Patch Changes

- table empty
- Updated dependencies
  - @m5kdev/commons@0.19.1
  - @m5kdev/frontend@0.19.1

## 0.19.0

### Minor Changes

- table heroui

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.19.0
  - @m5kdev/frontend@0.19.0

## 0.18.0

### Minor Changes

- modules rc

### Patch Changes

- Updated dependencies
  - @m5kdev/frontend@0.18.0
  - @m5kdev/commons@0.18.0

## 0.17.7

### Patch Changes

- debug 2
- Updated dependencies
  - @m5kdev/commons@0.17.7
  - @m5kdev/frontend@0.17.7

## 0.17.6

### Patch Changes

- debug
- Updated dependencies
  - @m5kdev/commons@0.17.6
  - @m5kdev/frontend@0.17.6

## 0.17.5

### Patch Changes

- placement
- Updated dependencies
  - @m5kdev/commons@0.17.5
  - @m5kdev/frontend@0.17.5

## 0.17.4

### Patch Changes

- procedure fix
- Updated dependencies
  - @m5kdev/commons@0.17.4
  - @m5kdev/frontend@0.17.4

## 0.17.3

### Patch Changes

- invitation ui
- Updated dependencies
  - @m5kdev/commons@0.17.3
  - @m5kdev/frontend@0.17.3

## 0.17.2

### Patch Changes

- org invitation
- Updated dependencies
  - @m5kdev/commons@0.17.2
  - @m5kdev/frontend@0.17.2

## 0.17.1

### Patch Changes

- app types fix trpc
- Updated dependencies
  - @m5kdev/commons@0.17.1
  - @m5kdev/frontend@0.17.1

## 0.17.0

### Minor Changes

- app provider

### Patch Changes

- Updated dependencies
  - @m5kdev/frontend@0.17.0
  - @m5kdev/commons@0.17.0

## 0.16.9

### Patch Changes

- absolute callback url
- Updated dependencies
  - @m5kdev/commons@0.16.9
  - @m5kdev/frontend@0.16.9

## 0.16.8

### Patch Changes

- callback url
- Updated dependencies
  - @m5kdev/commons@0.16.8
  - @m5kdev/frontend@0.16.8

## 0.16.7

### Patch Changes

- login redirect
- Updated dependencies
  - @m5kdev/commons@0.16.7
  - @m5kdev/frontend@0.16.7

## 0.16.6

### Patch Changes

- sidbar fixes
- Updated dependencies
  - @m5kdev/commons@0.16.6
  - @m5kdev/frontend@0.16.6

## 0.16.5

### Patch Changes

- badges fix
- Updated dependencies
  - @m5kdev/commons@0.16.5
  - @m5kdev/frontend@0.16.5

## 0.16.4

### Patch Changes

- colors sidebar
- Updated dependencies
  - @m5kdev/frontend@0.16.4
  - @m5kdev/commons@0.16.4

## 0.16.3

### Patch Changes

- dropdown
- Updated dependencies
  - @m5kdev/frontend@0.16.3
  - @m5kdev/commons@0.16.3

## 0.16.2

### Patch Changes

- sidebar
- Updated dependencies
  - @m5kdev/frontend@0.16.2
  - @m5kdev/commons@0.16.2

## 0.16.1

### Patch Changes

- sidebar
- Updated dependencies
  - @m5kdev/frontend@0.16.1
  - @m5kdev/commons@0.16.1

## 0.16.0

### Minor Changes

- heroui v3

### Patch Changes

- Updated dependencies
  - @m5kdev/frontend@0.16.0
  - @m5kdev/commons@0.16.0

## 0.15.3

### Patch Changes

- types
- Updated dependencies
  - @m5kdev/frontend@0.15.3
  - @m5kdev/commons@0.15.3

## 0.15.2

### Patch Changes

- trpc types
- Updated dependencies
  - @m5kdev/frontend@0.15.2
  - @m5kdev/commons@0.15.2

## 0.15.1

### Patch Changes

- cli
- Updated dependencies
  - @m5kdev/frontend@0.15.1
  - @m5kdev/commons@0.15.1

## 0.15.0

### Minor Changes

- framework

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.15.0
  - @m5kdev/frontend@0.15.0

## 0.14.0

### Minor Changes

- file db

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.14.0
  - @m5kdev/frontend@0.14.0

## 0.13.1

### Patch Changes

- throwable
- Updated dependencies
  - @m5kdev/commons@0.13.1
  - @m5kdev/frontend@0.13.1

## 0.13.0

### Minor Changes

- notifications

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.13.0
  - @m5kdev/frontend@0.13.0

## 0.12.0

### Minor Changes

- cron

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.12.0
  - @m5kdev/frontend@0.12.0

## 0.11.0

### Minor Changes

- handler

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.11.0
  - @m5kdev/frontend@0.11.0

## 0.10.1

### Patch Changes

- job ids
- Updated dependencies
  - @m5kdev/commons@0.10.1
  - @m5kdev/frontend@0.10.1

## 0.10.0

### Minor Changes

- workflows

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.10.0
  - @m5kdev/frontend@0.10.0

## 0.9.8

### Patch Changes

- ownership
- Updated dependencies
  - @m5kdev/commons@0.9.8
  - @m5kdev/frontend@0.9.8

## 0.9.7

### Patch Changes

- log level
- Updated dependencies
  - @m5kdev/commons@0.9.7
  - @m5kdev/frontend@0.9.7

## 0.9.6

### Patch Changes

- soft delete
- Updated dependencies
  - @m5kdev/commons@0.9.6
  - @m5kdev/frontend@0.9.6

## 0.9.5

### Patch Changes

- error
- Updated dependencies
  - @m5kdev/commons@0.9.5
  - @m5kdev/frontend@0.9.5

## 0.9.4

### Patch Changes

- video ffmpeg
- Updated dependencies
  - @m5kdev/commons@0.9.4
  - @m5kdev/frontend@0.9.4

## 0.9.3

### Patch Changes

- exports
- Updated dependencies
  - @m5kdev/commons@0.9.3
  - @m5kdev/frontend@0.9.3

## 0.9.2

### Patch Changes

- pdf service
- Updated dependencies
  - @m5kdev/commons@0.9.2
  - @m5kdev/frontend@0.9.2

## 0.9.1

### Patch Changes

- loadResource
- Updated dependencies
  - @m5kdev/commons@0.9.1
  - @m5kdev/frontend@0.9.1

## 0.9.0

### Minor Changes

- docx service

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.9.0
  - @m5kdev/frontend@0.9.0

## 0.8.11

### Patch Changes

- short qs
- Updated dependencies
  - @m5kdev/commons@0.8.11
  - @m5kdev/frontend@0.8.11

## 0.8.10

### Patch Changes

- jsonArray support
- Updated dependencies
  - @m5kdev/commons@0.8.10
  - @m5kdev/frontend@0.8.10

## 0.8.9

### Patch Changes

- hero ui ver
- Updated dependencies
  - @m5kdev/commons@0.8.9
  - @m5kdev/frontend@0.8.9

## 0.8.8

### Patch Changes

- global filter
- Updated dependencies
  - @m5kdev/commons@0.8.8
  - @m5kdev/frontend@0.8.8

## 0.8.7

### Patch Changes

- rm fluent-ffmpeg
- Updated dependencies
  - @m5kdev/commons@0.8.7
  - @m5kdev/frontend@0.8.7

## 0.8.6

### Patch Changes

- ai retry
- Updated dependencies
  - @m5kdev/commons@0.8.6
  - @m5kdev/frontend@0.8.6

## 0.8.5

### Patch Changes

- export
- Updated dependencies
  - @m5kdev/commons@0.8.5
  - @m5kdev/frontend@0.8.5

## 0.8.4

### Patch Changes

- copy dist
- Updated dependencies
  - @m5kdev/commons@0.8.4
  - @m5kdev/frontend@0.8.4

## 0.8.3

### Patch Changes

- frontend
- Updated dependencies
  - @m5kdev/frontend@0.8.3
  - @m5kdev/commons@0.8.3

## 0.8.2

### Patch Changes

- types
- Updated dependencies
  - @m5kdev/frontend@0.8.2
  - @m5kdev/commons@0.8.2

## 0.8.1

### Patch Changes

- exports
- Updated dependencies
  - @m5kdev/frontend@0.8.1
  - @m5kdev/commons@0.8.1

## 0.8.0

### Minor Changes

- tsdown

### Patch Changes

- Updated dependencies
  - @m5kdev/frontend@0.8.0
  - @m5kdev/commons@0.8.0

## 0.7.0

### Minor Changes

- procedures

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.7.0
  - @m5kdev/frontend@0.7.0

## 0.6.0

### Minor Changes

- procedures

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.6.0
  - @m5kdev/frontend@0.6.0

## 0.5.0

### Minor Changes

- ai repair

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.5.0
  - @m5kdev/frontend@0.5.0

## 0.4.0

### Minor Changes

- cli

### Patch Changes

- Updated dependencies
  - @m5kdev/commons@0.4.0
  - @m5kdev/frontend@0.4.0

## 0.3.5

### Patch Changes

- organization preferences
- Updated dependencies
  - @m5kdev/commons@0.3.5
  - @m5kdev/frontend@0.3.5

## 0.3.4

### Patch Changes

- deps
- Updated dependencies
  - @m5kdev/commons@0.3.4
  - @m5kdev/frontend@0.3.4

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
