# Organizationless sign-in: production repair and framework follow-up

Investigated 2026-12-11. Scope: one verified production login account intended to
join `pch-sklep-dubois`. Personal email, session tokens, and credentials are omitted.

## Production findings and repair

The login account existed, was verified, and was neither banned nor closed. Its
existing Dubois Member seat was live and had role `supervisor`, but `user_id` was
null. Its latest invitation was still pending. The account had no attached Member
in any Organization, and all eight live Sessions had all four active-Organization
fields null. Dubois was open and already `billing_exempt = true`.

The invitations preceded and followed account creation: the seat was created
November 26, the login account December 8, and the latest invitation December 10.
None of the invitation rows inspected had status `accepted` before the repair.
No additional Organization was currently attached to the account. Current rows
cannot establish the creation or removal history of the reported extra Organization.

One transaction, with a five-second statement timeout and three-second lock
timeout, locked and checked the exact User, Organization, and Member identities,
email, open state, existing role, and absence of another live membership. It:

- Attached the login account to the existing Member seat, preserving `supervisor`.
- Marked that seat's latest pending invitation accepted.
- Set the four active-Organization fields on all eight live Sessions and updated
  their modification times.

No Organization, Employee, or business data was deleted, no role was elevated,
and the existing billing exemption was preserved. No schema or deployment changed.

An independent post-commit query confirmed one live supervisor membership, an
accepted invitation, and zero inconsistent live Sessions. Production HTTP checks
using an existing ordinary Session then passed:

- `GET /api/auth/get-session?disableCookieCache=true`: HTTP 200; expected User,
  Dubois Organization, existing Member id, supervisor role, Organization type.
- `GET /trpc/auth.listUserOrganizations`: HTTP 200; Dubois visible and the existing
  billing exemption true. The tRPC response must be decoded with `devalue`, as in
  the framework transformer; its wire payload is a string.

The HTTP checks were performed twice because the first harness expected plain
JSON instead of the configured tRPC serialization. Both session requests and
both organization-list requests returned HTTP 200. No browser sign-in or rendered
production UI was exercised. A fresh sign-out/sign-in avoids stale browser session
state; the inspected framework caches Session cookies for up to five minutes.

## Confirmed failure mechanism

The affected horecaAI consumer pinned m5kdev 0.49.0. The backend and frontend release tags resolve
to commit `aa4fe2814b6c4f83355335de32bd2a4ec6cf76c8`; the analysis uses that release,
not the newer sibling checkout's working files.

1. [`getActiveOrganization`](https://github.com/michalkow/m5kdev/blob/aa4fe2814b6c4f83355335de32bd2a4ec6cf76c8/packages/backend/src/modules/auth/auth.utils.ts)
   finds attached, live Members by `user_id`, not pending seats by email. With no
   attached Member it correctly returns no active Organization. The Session-create
   hook copies this result into the new Session, so repeated sign-in cannot repair
   an unaccepted invitation by itself.
2. [`BillingProvider`](https://github.com/michalkow/m5kdev/blob/aa4fe2814b6c4f83355335de32bd2a4ec6cf76c8/packages/frontend/src/modules/billing/components/BillingProvider.tsx)
   returns its loader when `organizations.isPending || !organizationId`. The second
   condition remains true after the Organization query has completed with an empty
   list. This is a persistent state presented as ongoing work; neither application
   content nor a recovery action is rendered. The app supplies `AppLoader` through
   `apps/webapp/src/modules/billing/components/BillingPaywall.tsx`.
3. [`Auth's User-create hook`](https://github.com/michalkow/m5kdev/blob/aa4fe2814b6c4f83355335de32bd2a4ec6cf76c8/packages/backend/src/modules/auth/auth.lib.ts)
   attaches the invited Member only when the signup includes an Organization
   invitation code. Without it, signup creates a new Organization with an owner
   seat. This explains how an invited person can create an extra Organization by
   ordinary signup. It is a supported code path, not proof of this user's exact
   historical navigation or how the extra Organization disappeared.

The direct data problem was an unlinked invited seat. The confirmed framework bug
was the endless loader for a legitimate authenticated User without an Organization.
Automatically attaching seats by email on every sign-in would bypass explicit
invitation acceptance and is not the appropriate general repair.

## Local reproduction

[`scripts/verify-organizationless-session.mjs`](../../scripts/verify-organizationless-session.mjs)
loads the exact release's `getActiveOrganization` implementation into local PGlite
and runs the exact `BillingProvider` implementation with settled query hooks. All
fixtures are synthetic; it has no hosted database connection, model calls, or
telemetry. It does not import the backend application or modify the framework.

```sh
node scripts/verify-organizationless-session.mjs /path/to/m5kdev /path/to/installed/horecaai
```

The second checkout supplies already installed TypeScript, Drizzle, and PGlite
dependencies. With dependencies installed here, omit the second argument. The
framework checkout must contain the 0.49.0 release tags. Observed output:

```text
REPRODUCED: unlinked invited seat -> no active organization -> settled organization query still renders LOADER.
VERIFIED: attaching existing seat restores organization selection and renders APPLICATION with the existing exemption.
```

This is a diagnosis harness, not a passing regression test for the future recovery
UI: it deliberately asserts today's broken loader behavior. It also proves that
the existing Member link is sufficient for fresh Organization selection even when
the previous Session had null Organization fields.

## Follow-up implementation

Fix the shared framework in its own repository; do not patch installed packages
or introduce a workaround inside horecaAI's data services.

- In `BillingProvider`, distinguish pending queries from a settled missing active
  Organization. Render a recovery screen outside the commercial paywall. It should
  allow selecting an existing workplace, explicitly accepting a valid invitation,
  signing out, or contacting support. An Organization selector hidden behind the
  loader cannot provide recovery.
- Preserve invitation context across existing-account sign-in and signup,
  including OAuth. Guide an existing User back through invitation acceptance,
  rather than ordinary signup or a context-free dashboard redirect. The explicit
  acceptance route already exists; investigate the originating link and login
  navigation before changing default signup semantics.
- After acceptance, await active-Organization selection and refresh the Session
  without cookie caching before entering protected routes. Clear Organization-scoped
  query caches. Treat this as a separate regression case, not a proven historical
  cause of this incident.
- Add framework integration coverage for: verified User with pending unlinked
  invitation and zero Organizations; existing User signing in from an invitation;
  last Organization removed/closed; Member attached while the previous Session has
  null context; and multiple legitimate Organizations. Confirm other Users cannot
  claim an invitation or another Member's seat.
- Test the recovery UI with the app's `BillingPaywall` wrapper and add the affected
  English and Polish public-guide updates when behavior changes.

These changes support the project's goal of reliable everyday access without
changing Organization ownership or commercial admission rules. The operational repair preceded the framework change in this branch. The current
framework implementation now defers automatic Organization creation for a User
with a pending invitation, and offers an authenticated choice before its shared
protected routes and billing paywall. Custom shells use `AuthOrganizationRequired`.
Regression coverage lives in Auth invitation and Organization-required UI tests.
The historical reproducer below remains pinned to the original broken release.

## Hosted usage

Target: Horecaai Neon account, Launch plan, ProfitMeter project
`spring-cloud-49424087`, production branch `br-nameless-thunder-b9zfsl74`, `app`
schema, plus `https://pm.horecaai.com`. Billing resets January 1, 2027. Metadata
confirmed the local production connection's endpoint matches this branch before
opening it. Queries were restricted to the affected identities and auth catalogs;
the data repair changed ten rows. Runtime verification used two bounded one-row
Session-token lookups and four HTTP reads, without logging tokens or credentials.
Every direct connection was closed. There were no bulk scans, exports, or workers.
Exact incremental compute/transfer cost and remaining plan headroom were not
measured; provider usage reporting can lag. No limits or tiers were changed.
