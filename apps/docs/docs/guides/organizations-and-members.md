---
sidebar_label: Record ownership
---

# Choose who owns a record

Use organization membership when a record belongs to someone’s work in a particular organization. Use the global user account when the record follows that person across organizations.

| Record | Identifier | Why |
| --- | --- | --- |
| Post in a workspace | `organizationId` and `memberId` | The same user can write for two organizations with different roles. |
| Notification device or OAuth account | `userId` | The device or provider login follows the user. |
| Notification inbox item | `memberId` | Each organization has its own inbox and preferences. |
| Stripe customer | Organization id | Billing applies to the organization. The membership can still identify who acted. |

## Create and authorize a record {#member-vs-user-ownership}

Require an organization actor before creating an organization record. Stamp
its ownership from the authenticated actor:

```ts
await this.repository.item.create({
  ...input,
  userId: ctx.actor.userId, // optional audit / legacy dual-write
  memberId: ctx.actor.memberId,
  organizationId: ctx.actor.organizationId,
});
```

Use the stored ownership in the service's grant check. The `own` access mode
compares membership when available. Scope a personal list within the active
organization with `.addContextFilter(["member", "organization"])`. For an
organization-wide list use `.addContextFilter(["organization"])`.

## Follow a membership through an invitation {#membership-lifecycle}

1. Inviting an email address creates a membership with a stable id. A
   returning invitee can reuse a previous membership. The invitation token
   points to that row.
2. On acceptance, Auth attaches the user to the same membership. The session
   records the active organization, member and role.
3. On departure, the membership is soft-deleted and can no longer be selected
   as active. Historical records retain the id and the member’s name and
   image snapshots for attribution.

## Build a single-user product

The default sign-up flow creates an organization even if the UI never shows
an organization switcher. Keep that membership and use the same ownership
fields. A later invitation can then share the existing workspace.

See [Auth](../modules/auth/index.md) for invitation and role procedures,
[Base](../modules/base/index.md#actors) for actors and Grants, and
[Billing](../modules/billing/index.md) for organization subscriptions.
