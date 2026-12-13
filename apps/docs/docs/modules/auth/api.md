---
sidebar_label: API reference
---

# Auth API reference

Use the `auth` namespace on the signed-in tRPC client. Organization calls
accept `organizationId` or use the active organization. The server checks
membership and the grants for each operation. Admin calls require a platform
admin. [Invite a member](./index.md#invite-someone-to-an-organization)

## Organization choice API

[Offer an invited workplace](./index.md#offer-an-invited-workplace-before-creating-another-organization) before creating a new one.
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

## Invitations and membership {#members}

| Procedure | Caller and input | Result |
| --- | --- | --- |
| `inviteOrganizationMember` | Organization, `{ email, role }` | `{ member, invitation }` with separate ids. |
| `createOrganizationInvitationLink` | Organization, `{ id, path? }` using the invitation id | `{ url }` to continue the invitation. |
| `readInvitation` | Public, `{ id, experienceFlow? }` | Organization id, email, name, slug and logo. |
| `acceptOrganizationInvitation` | Signed-in invitee, `{ id, experienceFlow? }` | `{ organizationId, memberId, role }`. |
| `cancelOrganizationInvitation` | Organization, `{ invitationId }` | Invitation id and nullable member id. |
| `listOrganizationMembers` | Organization | Array of memberships with the linked user and pending invitation id when present. |
| `updateMemberName` / `updateMemberRole` | Organization, `memberId` plus `name` or `role` | `{ id, name }` or `{ id, role }`. |
| `removeOrganizationMember` / `leaveOrganization` | Organization, `{ memberId }` for removal or current membership for leave | `{ id }`. |

## Organizations

| Procedure | Input | Result |
| --- | --- | --- |
| `listUserOrganizations` | Signed-in user | Array of their organizations. |
| `listChildOrganizations` | Current organization | Array of child organizations. |
| `createOrganization` | Organization context, `{ name, currency? }` | Created organization. |
| `updateChildOrganization` | Organization context, `{ id, name, metadata? }` | Updated child. |

## Settings

Each getter reads the current value. Each setter returns the saved value.
Member settings apply to the caller's membership in the selected organization.

| Get and set | Setter input | Result |
| --- | --- | --- |
| `getLocale` / `setLocale` | `{ locale }` from the configured locales | Locale string. |
| `getOnboarding` / `setOnboarding` | Number | Number. |
| `getFlags` / `setFlags` | String array | String array. |
| `getPreferences` / `setPreferences`, `getMetadata` / `setMetadata` | Object with string keys | Record. |
| `getOrganizationFlags` / `setOrganizationFlags`, `getMemberFlags` / `setMemberFlags` | `{ flags: string[] }` | String array. |
| `getOrganizationOnboarding` / `setOrganizationOnboarding`, `getMemberOnboarding` / `setMemberOnboarding` | `{ onboarding: number }` | Number. |
| `getOrganizationPreferences` / `setOrganizationPreferences`, `getMemberPreferences` / `setMemberPreferences` | Object with string keys | Record. |
| `getOrganizationMetadata` / `setOrganizationMetadata`, `getMemberMetadata` / `setMemberMetadata` | Object with string keys | Record. |

## Waitlist

| Procedure | Caller and input | Result |
| --- | --- | --- |
| `joinWaitlist` / `validateWaitlistCode` | Public, `{ email }` or `{ code, experienceFlow? }` | Waitlist entry or `{ status }`. |
| `getUserWaitlistCount` / `listWaitlist` | Signed-in user | Count or own entries including codes. |
| `createWaitlistCode` / `inviteToWaitlist` | Signed-in user, `{ name? }` or `{ email, name? }` | Full entry. The three-code and three-email invitation limits are separate. |
| `createWaitlistLink` | Signed-in user, `{ id }` | `{ url }`. |
| `listAdminWaitlist` | Admin | Array of waitlist summaries with codes omitted. |
| `addToWaitlist` / `inviteFromWaitlist` / `removeFromWaitlist` | Admin, `{ email }` to add or `{ id }` to invite or remove | Affected entry with the code and expiry omitted. |

## Account claims

| Procedure | Caller and input | Result |
| --- | --- | --- |
| `createAccountClaimCode` / `listAccountClaims` | Admin, `{ userId, expiresInHours? }` to create | Created claim or array of summaries. |
| `generateAccountClaimMagicLink` / `listAccountClaimMagicLinks` | Admin, `{ claimId }` with optional `email` when generating | Link record or array of records with tokens omitted. |
| `getMyAccountClaimStatus` | Signed-in user, optional `{ claimId?, experienceFlow? }` | Claim with `hasPassword`, or `null`. |
| `setMyAccountClaimEmail` / `acceptMyAccountClaim` | Same continuation fields, plus `email` when setting it | `{ status: boolean }`. |

## Admin organization management

| Procedure | Input | Result |
| --- | --- | --- |
| `searchAdminUsers` / `listAdminOrganizations` | [List query](../../guides/list-query-and-match-query.md) | `{ rows, total }`. |
| `createAdminOrganization` | `{ name, slug, locale, type? }` | Created organization. |
| `updateAdminOrganization` | `{ id, name?, slug?, type?, parentId? }` | Updated organization. |
| `listAdminOrganizationMembers` | `{ organizationId }` | `{ organization, members }`. |
| `addAdminOrganizationMember` / `updateAdminOrganizationMemberRole` | `organizationId` and `role` with `userId` to add or `memberId` to edit | Membership. Assign Owner when adding only if the organization has none. |
| `transferOrganizationOwner` / `removeAdminOrganizationMember` | `{ organizationId, memberId }` | `{ previousOwner, owner }` or `{ id }`. |

## Close, restore and purge

`closeUser({ email })` requires the current user's email.
`closeOrganization({ name })` requires the owner and the organization's name.
Both return `{ id, closedAt }`. Use these procedures for product account
closure. Better Auth's `deleteUser` endpoint is disabled.

Admin procedures take `{ id }`. `adminCloseUser` and `adminCloseOrganization`
return the id and closure time. `restoreUser` and `restoreOrganization` return
the id and nullable closure time. `purgeUser` and `purgeOrganization` return
the id. [Recovery windows and permanent deletion](./index.md#close-restore-and-purge)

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
