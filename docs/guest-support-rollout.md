# Guest Support integration and schema rollout

Guest Support extends the existing Support module with device-local requesters,
not local User accounts. ADR-0043 records the ownership boundary. Source changes
and local tests do not apply a migration or enable guest intake on a live app.

## Application composition

Opt in through `SupportModule` configuration:

```ts
new SupportModule({
  guest: {
    products: {
      nospoilers: {
        experienceId: "nospoilers",
        allowedOrigins: ["https://app.nospoilers.ai"],
      },
    },
    sessionDays: 30,
    maxSessionsPerHour: 100,
    maxSessionsPerClientHour: 10,
  },
  // Existing documentation, models, grants and File configuration still apply.
});
```

The configured origins are examples; set the actual permitted origins. Native requests may omit Origin. Product keys
are public routing keys, not secrets or evidence of requester identity.

Kernel CORS runs before module routes and normally answers OPTIONS itself. Keep
its ordinary policy and delegate only guest paths to the guest router:

```ts
cors: (defaults) => (request, callback) => callback(
  null,
  request.url?.startsWith("/api/v1/support/guest/")
    ? { ...defaults, origin: false, preflightContinue: true }
    : defaults,
),
```

This leaves authenticated API preflight behavior and Auth trusted origins unchanged.
The guest router sets the exact allowed browser origin and accepts bearer tokens;
it does not enable cookie credentials. Do not set `preflightContinue` globally or
add external products to Auth trusted origins solely for guest support.

Every guest session binds a product to one documentation Experience. Keep that
binding stable for the lifetime of the session. Export public documentation into
that Experience. The existing active release and locale filtering governs search,
read and citations; no cross-product fallback is introduced. Existing `source`
labels remain self-reported client metadata.

Expiry and revocation end customer access and stop public replies and automation
for that Guest, including queued translation/AI publication. They are treated as
recipient unavailability, not just a failed browser login. Staff retain authorized
access to existing Case records and can continue internal notes; public sending
returns `FORBIDDEN` with `Support recipient is unavailable`. For further customer
help, use a fresh private history and a new request; email never restores access.
Keep ordinary Case retention and authorized cleanup policies in force.

The guest API base is `/api/v1/support/guest/{product}`. Customer usage is documented
in Starter's public Guest Support API guide. Framework-independent clients may
import JSON schemas/types from `@m5kdev/commons/modules/support/support-client.schema`;
they use ISO strings for dates and do not import the backend or React.

## Required generated schema migration

Applications registering Support must include `supportGuests` in their schema
exports alongside the existing Support tables (Starter now does). No migration
files were generated or edited for this change. The consuming app's maintainer
must run its normal Drizzle generation command after reviewing the schema diff,
review the generated additive migration, and apply it through that app's normal
local/Development and deployment workflow. Do not hand-write SQL or copy Starter
migration artifacts. Follow the consuming repository's permission rules.

The migration must create `support_guests`; add guest references to Cases,
Messages, Events, Reads, Attachments, Work, Usage and Feedback; add guest contact
snapshots and initiator attribution to Cases; allow nullable user ownership on
Cases, Reads, Work and Feedback; preserve existing User foreign keys; add Case
exactly-one-requester and guest command/read uniqueness constraints and indexes.
Existing User-owned rows remain valid. No existing table/column is dropped or
renamed, and no existing ownership backfill is required.

Migrate before starting code that selects the new columns, even when guest intake
is disabled. Older production code can continue handling User Cases after the
additive migration, but cannot process new Guest Cases. Do not enable intake until
all API servers/workers use the updated code. Rollback requires first disabling
guest intake and settling/holding guest automation; an older worker must not be
allowed to process Guest Cases. Keep new tables/columns during rollback.

## Limits and privacy

Bootstrap uses a transactional global hourly allowance (100 by default) and an
hourly allowance per hashed client address (10). Express `req.ip` follows the
operator's trusted-proxy policy; raw forwarded headers/body values are ignored.
Each guest token is limited to 120 service operations per minute. Allowances are
shared in PostgreSQL across servers, not per-process counters. Do not configure
an untrusted proxy as trusted. Session tokens are random 256-bit secrets; only
SHA-256 verifiers are stored. Sessions expire after 30 days by default. Names,
emails and external IDs remain unverified and never restore or link history.

AI/translation retain global monthly/concurrency caps and per-requester daily
caps, including guest requesters. Human messages remain independent of provider
availability. Per-token limits alone do not prevent token churn; the shared intake
allowance bounds it. These controls do not replace provider-enforced billing caps.

Support guest uploads are unowned by a User in the File inventory and carry a
server-owned guest-sharing attribution. Only the trusted Support sharing boundary
can seal them after checking exact Case/uploader ownership and actual bytes.
Generic User File APIs do not acquire guest ownership. Retain the existing file
cleanup/retention schedules and configure a case-retention policy for the product.

## Verification

Use disposable loopback PostgreSQL and local File storage with synthetic providers.
The guest suites exercise actual Support service/repository and JSON transports,
shared-email isolation, product routing, pagination/sync/read state, idempotency,
staff privacy, AI evidence, handoff, translated replies, sealed attachments and CSAT.
Run existing Support, File, privacy and native bearer tests as regressions. Build
Commons before testing and build Backend before dependent frontend packages.
Production schema generation/application, deployments and metered verification are
separate rollout work and were not performed by these tests.
