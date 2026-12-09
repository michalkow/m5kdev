# Experience reference composition

This private test app serves **one compiled SPA** through the real Kernel. Alpha
Reports and Partner Reports reuse the reports product/workflow; Beta Assistant
owns a different shell. Membership, Test-plan/Subscription Bundles and Grants authorize operations; configured product ceilings keep each Experience distinct even for a full-suite Organization.
It is outside Starter and is never copied into generated apps.

Build the affected framework packages first, then:

```sh
pnpm --filter @m5kdev/experience-reference build
TEST_DATABASE_URL=postgresql://localhost:55488/m5kdev_88_test TEST_REDIS_URL=redis://127.0.0.1:55489 pnpm --filter @m5kdev/experience-reference test
TEST_DATABASE_URL=postgresql://localhost:55488/m5kdev_88_test TEST_REDIS_URL=redis://127.0.0.1:55489 REFERENCE_TOPOLOGY=shared pnpm --filter @m5kdev/experience-reference test
```

Use an explicitly disposable local PostgreSQL database. The Node worker creates
a unique owned `test_<uuid>` schema before importing database models and drops
only that schema on shutdown or failed boot. Run one fixture per worker process:
Drizzle's schema is selected when its owning module is imported. No app migration,
production database or external Stripe account is involved. Real Redis is required;
Workflow uses a unique `reference-test_<uuid>` prefix and removes only its own keys
after worker shutdown. Local File objects use a uniquely owned bucket directory
and only that directory is removed. If Playwright's
Chromium is unavailable but Chrome is installed, add `PLAYWRIGHT_CHANNEL=chrome`.
Chromium host-resolver rules map the configured `.test` authorities to loopback;
no OS DNS or hosts file changes are needed.

Default topology uses unrelated `alpha.test`, `beta.test` and `partner.test`
with domain-local API/session cookies, representing same-origin reverse proxies.
Shared topology uses `a.experience.test`, `b.experience.test` and
`partner.experience.test` against `api.experience.test`, so the browser can send
its SameSite API cookie while Origin selects presentation. This proves that
supported shared-API topology; it does not promise cross-site cookie support or
SSO between unrelated domains.

Every navigation, including `/supplied`, uses the Kernel's `spa.document`
interface to embed the matching public identity and app-owned JSON configuration.
The client validates it with `loadExperienceBootstrap` before mounting providers;
no manual document injection or extra bootstrap fetch is needed. All routes use
the same asset root. The app owns routing and commercial policy.

For an independent startup check with no PostgreSQL/Redis, build commons,
backend, frontend and web-ui, then run:

```sh
PLAYWRIGHT_CHANNEL=chrome node scripts/verify-experience-startup.mjs
```

This loads the built public exports, serves two approved hosts through one SPA,
and executes the generated blocking appearance script in a real browser. It
checks first-render appearance, embedded/fetched parity, assets, reserved paths
and unknown hosts. All browser traffic is fulfilled from loopback output or
aborted. The summary is saved under `/tmp/m5kdev-experience-startup` by default.

Stripe's SDK uses its supported recording HTTP transport. Only the external API
responses and external browser destination are simulated. Actual app service,
repository, authorization and PostgreSQL behavior are exercised. Node-held test
controls change the recorded upstream Subscription then run real reconciliation;
there are no public test-control endpoints. This does not verify hosted Stripe
appearance, actual payment or account-level branding.

Browser screenshots/HTML and the test report are written under
`REFERENCE_ARTIFACT_ROOT` (default `/tmp/m5kdev-implement-88/99-artifacts`).
Set it to a new directory to retain an independent run.

The same composition includes real verification/recovery, invitations, waitlist,
exact account claim, Connection callback/cancellation, Checkout/Portal return,
immediate/delayed emails and signed trial webhook journeys. Connection browser
initiation uses private JSON POST before provider navigation, including shared API.
Only the external provider authorization/token and Stripe boundaries are recorded;
actual callbacks, token consumption, cookies, resource state and reconciliation use
the real Kernel, PG and Redis. No public test-control routes are exposed. They contain disposable test data only.


## Internal Test-plan verification

The reference catalog opts into product ceilings and internal Reports/Assistant/Suite Test plans. The admin journey uses `admin@example.test` with the same synthetic password as the member fixture, assigns/removes access through the real compiled admin page, inspects Product access, and repairs a retired assignment. These credentials exist only in the disposable fixture. Member journeys prove distinct products, neutral access and preservation of the legacy exemption.

Run `node scripts/verify-test-plans.mjs` from the repository root with explicitly owned loopback `TEST_DATABASE_URL` / `TEST_REDIS_URL` (and `PLAYWRIGHT_CHANNEL=chrome` when needed). It builds the packages/SPA and runs the Test-plan journey in both topologies. Add `--built` to reuse current builds or `--full` for the whole reference suite. Artifacts default to `/tmp/m5kdev-test-plan-reference`; fixture pools, schema and Workflow workers are closed per run. Shut down the local PostgreSQL/Redis processes you supplied afterwards.
