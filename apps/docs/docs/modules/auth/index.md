---
sidebar_label: Auth
---

# Authentication and membership

Use Auth for sign-in, invitations, organization selection and account recovery. The web starter already registers Email and Auth and mounts their account routes.

## Offer an invited workplace before creating another Organization

When someone signs up without an invitation link but has a live invitation for
their email, Auth creates the User and defers creating an owner Organization.
After email verification and sign-in, the shared protected-route and billing
wrappers show **Join** followed by the Organization name as the primary action. **Create a new
organization** is secondary and explains separate subscription billing when the
app has a commercial catalog. Multiple invitations are shown individually.

Custom protected shells should mount the same gate inside the Auth and tRPC
providers and before their paywall:

```tsx
import { AuthOrganizationRequired } from "@m5kdev/web-ui/modules/auth/components/AuthOrganizationRequired";

<AuthOrganizationRequired>
  <Application />
</AuthOrganizationRequired>
```

The gate reads `auth.getOrganizationSignupOptions` as the authenticated, verified
User. It never accepts an arbitrary email to discover invitations. The result
contains existing Organizations, live invitations with signed acceptance URLs,
and whether new Organizations require a subscription. Joining follows the normal
invitation acceptance flow. Creating calls `auth.createSignupOrganization` with
`{ name }`; this is available only to a verified User without a live Membership.
It preserves signup currency and trial-price intent, runs Organization creation
hooks, and activates the new owner seat. A repeated request returns the already
created Organization rather than creating another. Normal signup without live
invitations and explicit invitation-link signup keep their existing behavior.

For deferred signup, initialize a newly chosen Organization through
`AuthModule`'s `afterCreateOrganization` hook. The Better Auth `afterCreateUser`
hook requires a Membership and is not called while Organization choice is pending.
Joining an existing invitation preserves its Member id and role and does not run
new-Organization initialization. Platform administration remains accessible without
an Organization. No schema migration is required.

### Organization choice API

Both procedures require an authenticated User whose stored email is verified.
They use that User's email, never an email supplied by the caller.

| Procedure | Input | Result |
| --- | --- | --- |
| `auth.getOrganizationSignupOptions` | None | `{ organizations, invitations, billingRequired }` |
| `auth.createSignupOrganization` | `{ name }`: trimmed nonempty name, at most 200 characters | The created Organization, or the existing live Organization on a repeated request |

`organizations` contains the same simple Organization objects returned by
`auth.listUserOrganizations`. `invitations` contains
`{ id, organizationId, name, role, url }` objects: `role` comes from the existing
Member seat and `url` is a signed acceptance link on the current product website.
Only pending, unexpired invitations for open Organizations and live, unlinked
Member seats are returned. `billingRequired` is true when the registered Billing
service has commercial catalog currencies; a dormant empty catalog returns false.
Organization creation returns the same full Organization shape as
`auth.createOrganization`, including its `id`, `name`, `slug`, ownership hierarchy,
locale, currency, settings, and timestamps.

Missing authentication is rejected; an unverified email returns `FORBIDDEN`.
A missing or Closed User returns `NOT_FOUND`. Invalid name input or currency
returns `BAD_REQUEST`. An invalid product context or missing flow-signing setup
prevents invitation discovery. Database or initialization-hook failures return an
error without activating the new Organization. Retry after correcting the failure:
creation and its setup hook run in one transaction, so a failed hook rolls back
the new Organization, owner seat, and writes made through its supplied `orm`.
Hooks must use that supplied ORM for database work and keep external side effects
out of the transaction. Commercial billing setup runs after the transaction and
retains Billing's existing paywall and retry behavior.

## Invite someone to an organization

1. A signed-in member with permission creates an invitation through Auth.
   The invitation points to a membership even when the recipient has no account.
2. Keep `/organization/accept-invitation` reachable before sign-in. An invitee
   can create an account or sign in and accept.
3. Acceptance attaches the user to the existing membership. Keep its
   `memberId` on organization-owned records so attribution survives a role
   change or departure. [Ownership and roles](../../guides/organizations-and-members.md)

## Register Auth {#registration}

```ts
import { AuthModule } from "@m5kdev/backend/modules/auth/auth.module";
import { EmailModule } from "@m5kdev/backend/modules/email/email.module";

const accountModules = [new EmailModule(templates), new AuthModule()] as const;
```

Include these instances in `createBackendApp(config, accountModules)` or the
app's existing array. Supply the Better Auth factory in `config.auth` and
the app's template registry as `templates`. Set `grants`, `hooks` or
`closeAfterDays` on Auth when customizing the default behavior.


## Connect Better Auth {#better-auth-integration}

The Better Auth instance is created through the kernel `auth.factory` and comes
preconfigured with the `admin`, `organization`, `apiKey`, `magicLink`, and
`lastLoginMethod` plugins, plus email/password auth. Optional behaviors:

- **Waitlist mode** — signups require an invitation code (checked via the
  `waitlist-invitation-code` header or OAuth state); email verification is
  relaxed while the waitlist gates access.
- **Account claim** — admins pre-provision accounts and issue claim codes or
  magic links (`account_claim_magic_links`) that users redeem.
- **MCP OAuth** — when [McpModule](/modules/mcp) is registered, Auth also
  registers jwt + MCP + CIMD. MCP clients (Cursor, Claude Desktop) use Better
  Auth MCP OAuth, not API keys and not the webapp cookie session. API keys
  remain Better Auth HTTP credentials keyed by `referenceId` (User by default).

Express middleware: `createAuthMiddleware(auth)` populates `req.user` /
`req.session`; `createRoleAuthMiddleware(auth)` adds role checks.

## Configure roles {#roles}

Role keys for `user` and `organization` are configured once via
`createBackendApp({ app: { roles } })` and mirrored to the frontend through
`AppConfigProvider`. Defaults: users `user`/`admin`, organizations
`member`/`admin`/`owner`. `AuthRolesConfig` still requires a `team` block
because Kernel Grant level `team` / `TeamActor` remain; Auth does not create
Teams. See the [custom app roles migration](/guides/custom-app-roles-migration)
and [Team drop in 0.36.0](/guides/v0.36.0-team-drop-migration).

## Account and membership procedures {#trpc-surface}

The `auth` router covers, by area:

- **Settings** — get/set `onboarding`, `preferences`, `locale`, `metadata`, and
  `flags` at user, organization, and member scope.
- **Organizations** — `createOrganization`, `listUserOrganizations`,
  `listChildOrganizations`, `updateChildOrganization`, org preferences/flags.
- **Members and invitations** — `inviteOrganizationMember`,
  `listOrganizationMembers`, `updateMemberRole`,
  `acceptOrganizationInvitation` (authenticated User),
  `cancelOrganizationInvitation`, `removeOrganizationMember`,
  `leaveOrganization`. `readInvitation` stays public. There is no
  `updateInvitationRole`.
- **Admin Owner** — `transferOrganizationOwner`; add-member may assign Owner
  only when none exists.
- **Waitlist** — `joinWaitlist` (public), `validateWaitlistCode` (public),
  `inviteToWaitlist`, `createWaitlistCode` (not `createInvitationCode`),
  `listWaitlist` (own rows include `code`), `listAdminWaitlist` (no codes),
  plus admin add/invite/remove. Minted-code cap is 3 per User, separate from
  the emailed-invite cap of 3.
- **Account claims** — stored on `account_claims`, not Waitlist.
  `createAccountClaimCode`, `listAccountClaims`,
  `generateAccountClaimMagicLink`, `getMyAccountClaimStatus`,
  `setMyAccountClaimEmail`, `acceptMyAccountClaim`.
- **Admin** — organization CRUD, `searchAdminUsers`, member add/update/remove.
- **Close / Restore / Purge** — `closeUser` (self, typed email), `closeOrganization`
  (Owner, typed name), Admin-only `adminCloseUser`, `adminCloseOrganization`,
  `restoreUser`, `restoreOrganization`, `purgeUser`, `purgeOrganization`.

Better Auth's own HTTP endpoints stay under `/api/auth/*`. Better Auth
`deleteUser` is disabled; there is no `/api/auth/delete-user` product path and
Close does not send an account-deletion email. Browser sign-in keeps the
session cookie. The bearer plugin is enabled with `requireSignature: true`, so
a native client can send a signed session token in `Authorization: Bearer`.
Unsigned bearer tokens are rejected.

## Close, restore or purge {#close-restore-and-purge}

**Closed** is a restorable lockout, not Membership soft-delete and not Better
Auth Ban. A Closed User cannot sign in. A Closed Organization cannot be used
and is hidden from product UI. Slug and email stay taken until Purge. Changing
`closedAt` increments `users.lifecycle_version` (`integer NOT NULL DEFAULT 0`)
so later work can see that the account lifecycle moved. Generate that column
before running 0.46.0.

Who may act:

- Close User: the User (Danger zone, type email) or an AdminActor (Admin panel,
  no typed confirm).
- Close Organization: Owner (Danger zone, type org name) or an AdminActor.
  Organization Role admin cannot Close.
- Restore: AdminActor only, and only while the row is still Closed. There is no
  self-serve Restore.
- Purge now: AdminActor. A User who still Owns an Organization cannot be
  Purged.

Close User also Closes Organizations they Own when they are the only live
Member; otherwise they must Close or transfer those Organizations first. Close
User refuses if they are the last User-role admin. Close Organization refuses
while a child Organization is live and cancels Stripe at Close (it does not
resurrect on Restore).

Owner Membership stays until the Organization is Purged, even if that Owner
User is Closed. Other seats and pending invites leave on Organization Close.
User Close leaves non-Owner seats. Restore does not revive left Memberships.
Closed Organizations still count for currency until Purge.

When Workflow is registered, Auth runs one daily File-shaped sweep that Purges
Closed rows older than `closeAfterDays`: child Organizations before parents,
Organizations before Users; skip a User who still Owns an Organization. Apps
hook extra cleanup on the same Purge path Admin Purge uses. Without Workflow
there is no cron and Close does not Purge in-request; Closed rows stay until
Restore or Admin Purge.

Ban stays Better Auth `banUser` / `unbanUser` on the Admin user list. It is not
Close: a banned User is not Restored through Close, and Close does not set
`banned`.

## Connect a React client {#frontend}

`@m5kdev/frontend` exports the auth client plus hooks: `useSession`,
`useAuthClient`, `useAuthAdmin`, `useAuthLocale`, `useAuthMemberInvite`,
`useOrganizationAccess`, `useUserOrganizations`, `useUpdateUser`, and
`useUpdateUserPreferences`. Wrap the app in `AuthProvider` (composed in
`Providers.tsx` alongside `AppConfigProvider`). `useAuthLocale` persists
locale then refreshes the session with cookie cache disabled;
`AuthProvider` remounts children when the language changes.

### Record successful sign-ins

Pass `onSignIn` to `AuthProvider` to record an actual successful sign-in in an
app-owned integration. The handler receives the confirmed authenticated session:

```tsx
<AuthProvider
  onSignIn={(session) => {
    analytics.capture("user_signed_in", { userId: session.user.id });
  }}
>
  {children}
</AuthProvider>
```

Shared email/password login, signup flows that explicitly sign the User in,
and correlated successful OAuth returns invoke it after fetching the authenticated
session and before navigation. Signup that waits for email verification does not invoke it. Initial session loading,
page reloads, restored sessions, routine refreshes, Organization changes, failed
authentication, and logout do not invoke it. Callback errors are reported to the
console without failing sign-in; returned promises do not delay navigation.

Keep using `onSession` for SDK identity synchronization: it also runs for initial
loading, refreshes, Organization changes, and logout (`null`). It is not a
sign-in event. Existing apps may omit `onSignIn`.

For custom credential forms, call this only after successful authentication:

```tsx
registerSession(onSuccess, { signIn: true }); // registerSession comes from useSession()
```

This bypasses the cookie cache and notifies at most once per session in the mounted provider. Ordinary
session refreshes should continue calling `registerSession()` without that flag.
Direct custom auth-client calls and externally initiated Account claim magic
links do not automatically notify this UI callback.

### OAuth sign-in completion

`AuthPublicRouter` includes the public `/auth/sign-in/:attemptId` route needed
when `onSignIn` is configured. Apps that compose individual auth components must
also mount the exported callback route outside protected routes:

```tsx
import { AuthPublicSignInCallbackRoute } from
  "@m5kdev/web-ui/modules/auth/components/AuthPublicSignInCallbackRoute";

<Route path="/auth/sign-in/:attemptId" element={<AuthPublicSignInCallbackRoute />} />
```

Shared provider buttons keep the intended destination (including its query and
fragment), correlate the return in same-tab browser session storage, and confirm
a new session with the cookie cache disabled. Starting a redirect does not
notify. A successful return consumes the correlation before notifying, so Strict
Mode, reloads, and repeated returns cannot replay the event. A return with the
previous session or no authenticated session does not notify.

OAuth recording requires same-origin app configuration and browser session
storage. Attempts expire after 15 minutes. When storage is unavailable at
initiation, authentication retains its original redirect without recording an
event. Missing or expired return correlations navigate to `/` without recording.
This client callback is suitable for app integrations, not a durable server
audit log. Apps without `onSignIn` retain their original direct provider return.

## Mount the account routes {#web-ui}

`@m5kdev/web-ui` ships route-level routers you mount in your app router:

- `AuthPublicRouter` — login, signup, forgot/reset password, waitlist card and
  code validation, OAuth provider buttons, account claim,
  `/consent` (MCP allowlist picker during Better Auth MCP OAuth), and
  `/organization/accept-invitation` (must stay public so a logged-out invitee
  can be sent to signup instead of bouncing inside protected routes).
- `AuthUserRouter` — profile editor, preferences (Danger zone Close User),
  logout, invite friends.
- `AuthOrganizationRouter` — org profile, preferences (Owner Danger zone Close
  Organization), members, child organizations, org select.
- `AuthAdminRouter` — user management (change User Role, mark Email verified,
  set password, Close / Restore / Purge distinct from Ban), organization
  management (Close / Restore / Purge), waitlist. Role change is blocked
  for the signed-in User and for the last Active User-role admin. Optional
  `extraLinks` and `extraRoutes` add Module admin screens to the app sidebar below
  the built-in links. Each link accepts a label, destination and optional icon.
  **Back to app** above the profile returns to the app home.
- Utilities — `AuthUtilityProtectedRoutes`, impersonation banner, locale and
  theme pickers.

## Keep invitation links on the right domain {#experience-bound-invitations-and-account-links}

With an explicit Experience registry, issue invitations, waitlist messages and
account-claim links with the trusted request `ctx.experience`. AuthModule injects
the shared flow signer. Presentation does not change Membership, Organization,
email ownership or saved language preferences.

Custom clients preserve the generated `experienceFlow` when calling
`readInvitation`, `acceptOrganizationInvitation` and `validateWaitlistCode`. Send
the same value in `X-M5kdev-Experience-Flow` on password signup, or as opaque social
additionalData at initiation. The framework validates it before copying values to
server-owned OAuth state; another Experience cannot replace an existing binding.
Missing, revoked, expired or tampered continuations produce an error before
acceptance. The shared UI handles this contract and keeps the intended website.

Managers copy links using `createOrganizationInvitationLink({ id, path? })`;
Users share their own waitlist codes with `createWaitlistLink({ id })`. Use the
returned URL rather than assembling a raw id/code link in the browser. These
operations enforce the existing resource permissions and current expiry.

Account-claim magic links are still stored for administrator retrieval. Preserve
`claim` and `claimFlow` on the claim page. Pass `{ claimId, experienceFlow: claimFlow }`
to claim status/completion, include those fields when setting the claim email or
creating its password, and retain them in a canonical provider-link callback.
Generation and completion stay scoped to that exact claim/User. Changing its
email invalidates older login links for the previous email; no email delivery is
added by this feature.

Single-Experience shorthand keeps raw outstanding links. Strict adoption uses the
explicit bounded legacy policy described in the repository's
`docs/experience-adoption.md`; missing proof is never a general default-brand
fallback. See [Email](/modules/email) for sender/template precedence.

## Show the product during MCP consent {#mcp-browser-presentation}

MCP keeps its canonical issuer, resource and key URLs when several Experiences
share native authentication. By default its login and consent screens use the
default Experience. To retain the entered Experience through that browser flow,
pass `mcp: { resource, presentation: "entered" }` to `createBetterAuth` and supply
the same deployment registry and stable `ExperienceFlowSigner` used by the app.
Missing registry/signing configuration fails at composition.

The framework binds a host-only, HttpOnly presentation cookie to the authorize
parameters for ten minutes. Browser continuations on a shared API can recover
that signed presentation without an Origin header. Tampered, expired and
wrong-Experience proofs fail; independent authorize flows use independent
cookies. This selects login/consent branding only: app-owned principal approval,
Organization allowlists, token authority and content authorization remain
mandatory. After publication, apps with a copied presentation plugin should
remove it when enabling this option; do not install both implementations.

## Extend an account screen {#extending-account-screens}

`AuthPublicRouter` accepts `loginElement`, `signupElement` and `consentElement`.
A supplied element replaces that screen's route; do not register a competing
route next to the factory. Omitted elements retain the existing screens.
`termsOfServiceUrl` and `privacyPolicyUrl` configure the default login footer.

Use `signupProps` to extend the existing signup screen rather than copying its
invitation, waitlist and continuation orchestration:

```tsx
AuthPublicRouter({
  header: brandName,
  providers: ["google"],
  termsOfServiceUrl: "/tos",
  privacyPolicyUrl: "/privacy",
  signupProps: {
    children: <AppTermsCheckbox />,
    beforeSignUp: (method) => termsAccepted
      ? { headers: { "X-App-Terms-Version": termsVersion },
          additionalData: { appTermsVersion: termsVersion } }
      : false,
  },
});
```

`beforeSignUp` runs for email and social signup initiation. Return `false` to
cancel or an object to proceed. Email uses its headers; social signup uses its
headers and additional data. Existing signed continuation, invitation, locale
and trial fields retain precedence. Thrown/rejected hooks report the existing
authentication error and do not initiate authentication. Legal wording, accepted
versions, evidence and server enforcement belong to the app; the hook does not
replace server checks. Standalone signup forms/providers also accept the hook.

`AuthUserPreferences` and `AuthOrganizationPreferences` accept `children` for
app-owned sections before the danger zone, and `showPreferences={false}` to hide
and disable loading of their preference form. Profile and close behavior remain
unchanged. Apps keep their schema, controls and ownership-specific composition.

## Storage reference {#database-tables}

`AuthModule` ships these Drizzle tables: `users`, `sessions`, `accounts`,
`verifications`, `organizations`, `members`, `invitations`, `apikeys`,
`waitlist`, `account_claims`, and `account_claim_magic_links`. There are no
`teams` / `teammembers` tables. OAuth/JWKS tables live in `auth.oauth.db` and
are composed into App schema only when [McpModule](/modules/mcp) is registered.

`createBetterAuth` always registers Better Auth's `apiKey` plugin, so `apikeys`
must match that plugin schema even if the app never mints keys:
`configId` (required, default `"default"`), `referenceId` (required owner id;
User by default), and nullable `userId` (Better Auth never writes it). Existing
rows keep `user_id` and copy it onto `reference_id` when migrating.
