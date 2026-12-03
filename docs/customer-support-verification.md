# Support implementation verification

The accepted contract is GitHub issue [#124](https://github.com/michalkow/m5kdev/issues/124), derived from [the agreed scope](customer-support-module-scope.md). Stories below use its numbering. These checks use synthetic accounts, loopback PostgreSQL/Redis and deterministic provider ports. No hosted model, object storage, database or telemetry allowance was used. No staging or production migration was applied.

## Story trace

Implementation paths are relative to `packages/backend/src/modules/support/` unless qualified. The `tests/` files exercise public services against disposable PostgreSQL schemas; native tests cross real Better Auth/HTTP boundaries.

| Stories | Implemented boundary | Evidence |
| --- | --- | --- |
| 1–3, 9 | User-owned Cases; current User/grants checked independently of Membership | `tests/support.service.test.ts`; browser uses customer without Organization |
| 4 | Reusable `SupportWidget`, `SupportPanel`, localized controls and loading/error states | `scripts/verify-support-browser.cjs`; 420px widget artifact |
| 5 | Actor/payload-bound command identities | service and native tests repeat Case/message submissions and reject changed payload |
| 6–7 | Consistent cursor snapshots, paged history, changes/redaction recovery, explicit viewed-message receipts and unread count | service/native tests; local SSE/cursor experiment below |
| 8, 29 | Admin-origin contact starts human-handled | service boundary; local native staff-initiated SSE recovery Case |
| 10, 19 | Public/internal visibility and distinct composer; notes leave demand/lifecycle unchanged | service tests; real browser submits private note and checks customer API/widget |
| 11–14 | Expected-version updates, assignment/take, priority, waiting responsibility, shared catalog and filters | `tests/support.service.test.ts`; `SupportDeskTools` + list/update/catalog APIs |
| 15–17 | Snooze wake, explicit resolution, unlimited reopen into new cycle, retained takeover | service workflow tests; browser resolves Case |
| 18, 36–38 | Accepted/publication split, immutable published text, previews, original viewing, held failures and explicit original/retry | `tests/support.automation.test.ts`; translated real-worker/browser reply |
| 20–23 | Audited tombstones, sealed File sharing, guarded download, authoritative bytes/type/count | `tests/support.attachments.test.ts` uses local object store and issued URLs |
| 24–28 | Opt-in cited answers, explicit person request, generation/source fences and failure handoff; resolve remains explicit | `tests/support.ai.test.ts`; Redis/browser synthetic cited answer; always-present human/resolve controls |
| 30–32 | Rendered documentation exporter, version/origin/hash/applicability validation, staged activation/withdrawal | documentation/AI tests; actual Docusaurus en/en-GB manifest build |
| 33–35 | App-native/fallback/working locales, explicit/detected/UI precedence, provider language catalog | automation tests including gated detection across handoff; settings/language APIs and UI |
| 39–40 | Independent capability switches, persisted usage reservation, retry/lease/concurrency and per-User/month caps | automation/AI tests; real Redis worker with bounded synthetic provider configuration |
| 41–42 | Versioned static expectation and IANA timezone/weekly/holiday display calendar | `tests/support.calendar.test.ts`; availability/settings API and localized UI |
| 43–46 | Retained event ledger, publication-based response distributions, handoff, cycle/lifetime/unresolved clocks | `tests/support.metrics.test.ts`; overview projection/API; service tests |
| 47–49 | Eligible resolved-cycle editable three-face feedback and human/AI split | service tests; browser single happy-face click observes persisted selection |
| 50–51 | Close/Restore generation invalidation, User purge, redaction, configured retention and File cleanup recovery | `tests/support.privacy.test.ts`; attachment tests; generated additive migration applied locally |
| 52–54 | Versioned JSON/OpenAPI parity with tRPC; signed bearer expiry/logout; plain JS reference client | HTTP test compares all operation IDs; native + `auth.bearer.test.ts`; actual Node-fetch reference used against Kernel |
| 55 | Live identity/grants and authorization/lifecycle/source checks before autonomous publication | service/AI/privacy/attachment tests; frontend identity cache isolation tests |
| 56–57 | Explicit omittable module, Auth/File/Tag/Workflow dependencies, reusable package exports, established frontend stack | real `createBackendApp` fixture + Redis worker; package and Starter builds; 76 CLI composition tests |
| 58 | User widget, admin desk and API journeys in every Starter locale | en/en-GB documentation build; generated manifest contains the shipped guides |

## Checks run

- Affected backend suites: 103 tests in 26 suites passed, including Support, bearer Auth, account lifecycle, Server events, File and Tag regression tests. The focused Support/native subset has 31 tests in 11 suites. These include PostgreSQL isolation, idempotency, pagination, notes, lifecycle, budgets, translation failure/retry, takeover, File sealing/redaction, docs, metrics, calendars and CSAT.
- Web UI: identity-cache isolation for default/injected QueryClients and safe announced message rendering, settings/documentation loading and failed-read recovery, retained semantic request identities, exact mutation Retry, immediate unread badge invalidation and scoped Escape cleanup: 8 tests passed.
- CLI creation/product-documentation/feature-catalog suites: 76 tests passed with Support selected and omitted. Required modules are implied; default documentation remains independent.
- Backend, frontend and web-ui types/builds; Starter server and webapp types/builds passed. Build dependent packages in order: backend, frontend, web-ui, then Starter. Concurrent builds can observe an intermediate cleaned declaration directory.
- Generated migrations `0002_happy_barracuda`, `0003_chilly_abomination` and `0004_hesitant_peter_parker` applied through Starter `drizzle:migrate` against the disposable loopback database. No SQL/journal/snapshot was hand-authored.
- Actual Starter Docusaurus build produced both en and en-GB output and a versioned help manifest. No external corpus crawl was used.
- Real Kernel/Auth/File/Tag/Support/Workflow composition on local PostgreSQL/Redis published a deterministic cited AI answer, then a translated human reply. The browser verified note isolation through API and UI, smiley feedback, single trigger semantics and Enter/Escape behavior with zero page errors.
- A User-authenticated `/events` stream received a minimal Case-ID notification without message text. Closing it, sending another reply and resuming from the prior cursor recovered both replies from PostgreSQL.

## Review regression evidence

The six Standards/Spec findings were reproduced through generated-app, real PostgreSQL Service, local object-store and React Query hook boundaries before fixing them:

- Notifications no longer excludes Support's screen guides. The Support-without-Notifications creation regression checks both en and en-GB guide files.
- Settings and corpus loading/failure remain visible. Retry refetches failed reads independently and resends the exact latest failed create/send command. A/B/A failures retain separate request identities; changed UI locale and preview intent produce new identities. Backend retries with changed authored locale or preview return 409.
- File sealing persists both source and intended target locators before writing bytes. Interruptions before the target write and after the write are recoverable by retry or purge. Pending sharing intents cannot bypass the generic File boundary.
- AI claims and publications fingerprint every supplied transcript source under the Case lock. Gated completion after historical public-message redaction cannot publish stale text. Unrelated human translation still publishes across that redaction; no new Work/Case lock inversion was introduced.
- Read acknowledgements require published `messageIds` from the actual viewed page alongside `throughSequence`. Retrying a pre-publication acknowledgement cannot consume a translated reply published later at a lower acceptance sequence. Case, list and widget unread counts remain one until that reply's ID is acknowledged. The native reference client exposes `markViewed(transcript)`; JSON/OpenAPI/tRPC share the same required schema.
- A configured user-level read-all grant sees the same public Cases in list and direct reads. Platform-admin-only settings and notes remain unchanged.

The assembled browser check additionally gates a send while a newer draft is typed, commits a second send while losing its response, closes/reopens the widget, retries the identical payload/client ID and verifies one persisted message. It acknowledges the displayed published IDs, selects feedback and closes with Escape. `browser-result.json` records zero page errors. Drafts and unresolved commands remain in the authenticated component tree and are discarded when that tree remounts for a different identity.

Migration `0004_hesitant_peter_parker` adds the cumulative message-ID receipts with an empty-array default. It was generated through Starter `drizzle:generate` and applied through `drizzle:migrate` only to loopback `support_migrations` on port 55439, schema `app`. The temporary Starter shared `.env` was removed. No hosted resources or telemetry were used; local fixture app workers were stopped after verification. Existing disposable PostgreSQL/Redis infrastructure was reused.

## Bugbot language-change regression evidence

The outbound language race was reproduced through public Support services against loopback PostgreSQL before the fix: a staff reply accepted before detection completed remained absent from the customer transcript. A gated provider also reproduced cancellation after an explicit language change during translation. Both now converge automatically to the current support language. Effective detection changes fence the old generation and queue held staff replies just as explicit changes do; outbound claims wait for the latest pending detection. Source, handling, lifecycle and current publication authorization fences remain enforced. Translation-state changes append message-specific internal Case events, including retargeting, explicit retry and terminal capability/allowance failures, so cursor recovery observes the same message state as a full refresh.

`tests/support.outbound.test.ts` adds eight deterministic cases:

- Detection completes before the held reply is claimed: only the detected target is translated and the customer sees one reply.
- An explicit language change during translation discards the old result and publishes the replacement once.
- The new target matches the authored language: the authored text is used without another provider call, both with automatic publication and with preview approval still required.
- Detection changes a ready preview: the old preview cannot be approved; the replacement remains held for fresh approval.
- Translation is disabled during a provider call: the held reply is visibly failed instead of remaining pending.
- The superseded call finishes after its replacement preview: it cannot clear that ready preview; repeated approval produces one publication event and one unread reply.
- Several held replies retarget in one transaction: admin cursor recovery returns every affected message with distinct Case changes, then returns their ready previews. The detection and capability-loss cases also recover pending/failed fields from pre-change admin cursors.

The existing real local object-store fixture also gates an attached reply across an in-flight language change. Customer download fails while held and after the stale completion, then returns the expected bytes after the corrected translation publishes. Its two-call allowance and one-attempt-per-work configuration remain enforced; replacements use normal durable work and shared usage reservations, with no hidden provider retries.

For this fix, the affected backend command passed **103 tests in 26 suites**, including the **31 Support tests in 11 suites**. Backend, frontend, web-ui and Starter server/webapp types and builds passed in dependency order. The complete Starter help build passed for en and en-GB; generated customer and desk pages contain the updated language-change/preview guidance, and the API guides were updated in both locales. Targeted Biome checks passed with six existing optional-chain warnings. The earlier browser/Redis evidence above was reused; no assembled browser or UI/CLI test rerun was needed because their sources did not change. No schema changed and no migration ran. All new execution used synthetic provider ports, loopback PostgreSQL and local object storage; hosted usage was zero and existing disposable infrastructure was reused.

## Reproduce the assembled browser check

Use a disposable local database named `support_*`, migrated with Starter's `drizzle:migrate`, and a disposable loopback Redis instance. The fixture rejects non-loopback storage and exits after ten minutes. It seeds only synthetic `@fixture.test` accounts with a public local-test password. It is maintainer verification code, excluded from published backend output.

Build the reusable packages in dependency order, then build Starter webapp with `VITE_SERVER_URL=http://127.0.0.1:43191`, `VITE_APP_URL=http://127.0.0.1:43191`, and `VITE_PUBLIC_POSTHOG_KEY=demo`. Keep hosted source-map upload credentials absent. From the repository root:

```sh
APP_ENV=local APP_SLUG=support-verification DATABASE_SCHEMA=app PORT=43191 \
OTEL_SDK_DISABLED=true \
SUPPORT_VERIFICATION_DATABASE_URL=postgresql://USER@127.0.0.1:PORT/support_verification \
SUPPORT_VERIFICATION_REDIS_URL=redis://127.0.0.1:REDIS_PORT \
pnpm --filter @m5kdev/backend exec tsx src/test/support-runtime.ts
```

In another terminal run `node scripts/verify-support-browser.cjs` with Chrome installed and workspace E2E dependencies available. It writes `admin.png`, `widget.png`, and `browser-result.json` under `/tmp/m5kdev-support-execution/`. Stop the fixture and local storage after the run. The fixture intentionally has no Posts/AI provider integration beyond Support's deterministic ports; other Starter example screens are outside this experiment.

## Practical limits

Synthetic providers prove orchestration, authorization, persistence and UI behavior. They do not measure a hosted model's answer quality or translation quality. Overview statistics describe retained data and expose a partial cohort when capped; no SLA or active work-time measurement is claimed. Email ingestion, a React Native widget, WebSockets and the other agreed deferrals remain outside this release.

## Council prerequisites (2026-11-30)

The previous hosted backend check exposed four hand-written Users fixtures missing `lifecycle_version` (Auth Organization creation, Billing, Notification and MCP). Those fixtures now derive the Users table from the actual Drizzle model while preserving their other explicit constraints. The four directly failing suites passed all 169 tests before council review. Backend types and build passed.

All 115 backend suites passed across local synthetic runs. The initial monolithic Node24/macOS process exited with native SIGSEGV after 61 passing suites; its successful suite results were retained and the remaining 54 suites passed in three fresh groups of18. This is complete suite coverage, not a claim that the monolithic local process completed. No hosted provider or production telemetry was enabled. The branch also incorporates the current main commit before review.

## Council corrections

Round 1 independently identified seven distinct correctness defects. Service regressions reproduced the allowance refund, admin opening-language error, a full-page prerequisite queue stall, revoked documentation use, silent AI cancellation and destructive staff Purge before correction. The desk hook also verifies the active/all snooze query.

Allowance reservations now survive Case cleanup and lose User identity on Purge. Detached reservations retain a User link only for the current daily cap and survive anonymously only through the current month; maintenance removes expired detached data. These are conservative attempt reservations for enforcing caps, including uncertain interrupted attempts, not a provider billing report or permanent anonymized analytics. The generated `0005_young_colossus` migration makes those links nullable with `ON DELETE SET NULL`; it was generated through Starter’s command and applied only to loopback `support_migrations`.

Staff Purge preserves another requester’s published replies and Files while removing staff identity, private/unsent content and unused uploads. Non-identifying transition facts preserve Resolution cycles and CSAT; explicit identity-erasure changes permit cursor recovery. The actual local File fixture verifies continued customer download after staff deletion. Requester Purge still removes their Cases and artifacts.

The queue regression creates 21 Cases, held staff replies and newer language-detection prerequisites, exceeding the 20-row worker page. Durable deferral lets detection and all replies complete. Documentation-policy tests cover a positive control, revocation with a failed manifest refresh, and revocation during an in-flight answer; unauthorized sources never become a new published answer. Redacted answer context hands off to a person. Admin opening messages use the recipient’s stored locale and the same held-publication pipeline as later replies.

The desk defaults to Active work, with an All requests view for snoozed Cases. Closed widgets pause transcript/list polling while retaining drafts; unread hints use SSE/focus and poll while open. Late translated replies preserve responsibility for newer customer demand. Independent maintenance steps still run when an earlier step returns an error. Starter help is updated in both configured locales.


## Second council corrections

Round two confirmed all earlier fixes and identified three remaining defects. A deterministic retention race now pauses candidate selection, reopens a Case through the public message service, and verifies that cleanup preserves that active Case and its new message while deleting a second still-expired Case. Retention eligibility is rechecked under the same Case lock that commits deletion intent; unconditional requester Purge and recovery of already-marked deletion remain separate from that eligibility check.

Current Case write grants now fence queued outbound work at claim and completion, including same-language publication without a provider. Held-message control also rechecks its author’s current write permission in addition to the caller’s publish permission. AI claims and completions check the requester’s current Support write permission and hand off a live Case when it is revoked. Tests cover revocation before provider use, during a gated provider call, the same-language path, and retry/send-original/preview controls, with successful controls before revocation.

Staff Purge now removes the actual free-text `auditReason` field. Cases where the staff member appears only in an event or historical assignment also receive a cursor-visible identity-erasure notice. A public admin-sync regression first reads a sensitive audit reason, then verifies its removal after staff deletion while the redaction tombstone and customer Case remain.

All three defects were reproduced before their fixes. The focused Support/File/Auth lifecycle run passes 22 suites and 97 tests, including all 20 council regressions. Backend type checking/build pass. The prior full backend, UI, native, CLI and migration evidence remains applicable; these corrections introduce no schema or transport contract changes and need no further migration.


## Third council correction

Round three confirmed every earlier correction. Its single required reporting defect was reproduced through both public metrics APIs: after an older held reply publishes, newer customer demand disappeared from `overview.oldestUnanswered` and `getCaseMetrics.outstandingSince`. Both calculations now use Case message sequence to establish which questions a reply can cover, while retaining visible publication timestamps for clocks. The metrics helper scans acceptance order with a suffix publication-time maximum; it does not add a quadratic comparison across a long transcript.

A service regression sends two newer consecutive customer messages before the older translation completes. The original demand clock remains until publication, then advances to the first newer question; a later eligible reply clears both reports. A second regression reproduces a delayed admin opening incorrectly counted as the first response to a question submitted afterwards. First-response and first-human-response eligibility now also require a later message sequence, and a genuinely later reply records its actual publication duration. Both regressions failed before their fixes.

The correction changes metrics and its existing SQL projection, with no schema, migration or transport-contract change. Local Support verification passes 11 suites / 53 tests, including 23 council regressions. Backend types/build pass. Both Starter help locales explain delayed-translation reporting. Prior full-backend, UI, native, File/lifecycle, CLI and migration evidence remains applicable and is not represented as rerun here.

The round-three optional badge-scope inconsistency is also corrected: configured read-all and read-own grants now produce the same Case audience for unread totals and lists, independently of staff Internal-note visibility. A regression verifies both scopes with public replies and Internal notes.


## Client source and standalone documentation follow-up

After the four-round council approval at `e8f59231`, the requested follow-up adds optional per-message client source. Case creation applies it to the opening message; each later message records its own source. Omitting the input keeps older request hashes unchanged and persists `unknown`; existing rows receive the same default through generated migration `0006_magical_namor`. The migration was generated through Starter and applied only to loopback `support_migrations`. No hosted migration or provider workload ran.

The service regression first failed because source was absent, then verifies history/sync persistence, cross-device labels, exact retries, changed-source conflicts, bounded validation, legacy omission, server-controlled author identity and redaction/staff-Purge scrubbing. New AI messages record `ai`. Raw HTTP/OpenAPI and real signed-bearer reference-client tests verify the same argument without framework frontend imports, including factory defaults and per-message overrides. The React hook forwards its configured source, and rendered message tests show the localized label only in the staff presentation.

Framework help now has explicit React widget/admin-route composition and a complete standalone-fetch walkthrough. Public Starter API and desk guides are updated in en and en-GB. Standalone examples cover signed sessions, create/send, publication rendering, ID-based merge/tombstones, serialized change polling/resume, history paging and exact viewed-ID acknowledgements. Source is clearly self-reported metadata, not authentication or device attestation.

Verification: all 12 backend Support suites / 54 tests pass; the final HTTP/native/source subset passes 14 tests after the extra contract/override assertions. All 3 Support UI suites / 12 tests and 57 CLI create/catalog tests pass. Backend/frontend/web-ui and Starter type checks, reusable package and CLI builds, the framework documentation build and both Starter help locales pass. The extracted standalone JavaScript example and reference client pass Node syntax checks. The built framework guides were also loaded in installed Chrome with all non-loopback requests blocked, and their hydrated headings and usage text were verified; both Starter locales were checked in the built HTML. The first attempted test could not connect because the owned local database restarted on its default port; it was corrected to the isolated port before the verified red/green runs. Council scores describe the earlier reviewed head, not this later follow-up.

## Localized AI handoff messages (2026-12-03)

Automatic AI-to-human handoff now appends one public System message in the same transaction as the handling change. Platform administrators configure `aiHandoffMessages` per app locale in Support settings. Exact locale, base language, fallback locale and built-in Polish/English selection are deterministic; the Case remains open and waiting on support. The notice has no answer provenance or resolution offer and does not satisfy response clocks. Explicit human takeover and requester permission/lifecycle fences retain their existing suppression behavior. Existing JSONB settings need no migration; omitted maps preserve saved overrides.

The first service regression failed because settings discarded the template map, and the first rendered-form regression failed because regional message fields were absent. Both passed after implementation. Independent Standards review found swallowed provider assertions; the tests and verifier now assert provider call counts outside the provider boundary. Independent Spec review found an inherited-property lookup for an unrecognised locale. A `constructor` locale regression reproduced the wrong published text, then passed after the built-in dictionary lookup required an own property. Both review findings are fixed.

The complete local backend run passed 123 suites / 1,284 tests, with 3 suites / 36 tests skipped by existing configuration. After review corrections, the affected Support run passed all 17 suites / 77 tests. Full frontend (14 suites / 44 tests), web-ui (22 suites / 118 tests), and CLI (15 suites / 188 tests; 2 configured skips) runs passed. Commons, backend, frontend and web-ui types pass; their relevant package builds and CLI template preparation/build pass. Starter help builds in en and en-GB, and the framework help build passes. Rendered HTML was checked for the customer notice, settings controls and API field in all six affected Starter pages; generated CLI help templates include the updated guidance in both locales. Targeted Biome checks pass with five existing optional-chain warnings.

The final Starter server and webapp typechecks each expose the same pre-existing error in `apps/starter/server/src/app.ts:212`: the configured assistant supplies a model but omits required `search` settings. Both the app configuration and required provider type are unchanged from baseline `d833663d`. This task does not claim a passing Starter app typecheck.

Reproduce the distributable-package check after building Commons and Backend:

```sh
SUPPORT_VERIFICATION_DATABASE_URL=postgresql://USER@127.0.0.1:PORT/support_fallback \
  pnpm --filter @m5kdev/backend exec tsx ../../scripts/verify-support-handoff.mjs
```

The verifier rejects non-loopback databases, non-`support_` database names and URL connection overrides, uses a disposable schema and bounded queries, and closes its pool. Against the built ESM services it read back exactly two public messages (customer question plus configured en-GB notice), one incremental changed message, human handling, support responsibility, an open Case, a null first-response duration and outstanding unanswered demand after repeated work processing. Its provider counter was zero. Verification used only synthetic accounts/providers and owned loopback PostgreSQL; hosted database/model/storage/telemetry usage was zero. No migration or hosted workload ran, and previously successful broader tests were reused after the focused review corrections. The owned PostgreSQL process was stopped after verification.
