---
sidebar_label: API reference
---

# Notification API reference

[Send a notification](./index.md#send-orchestration) from a server service,
then use the `notification` tRPC router for the recipient's devices and inbox.

## Server delivery

`notification.send({ memberId, kind, title, body, data?, channels?, experienceId? })`
returns a Result containing the notification row. An unknown kind returns
`BAD_REQUEST`. A missing active membership returns `NOT_FOUND`. The optional
`channels` list narrows the kind's defaults. Muted channels are skipped.
Use a trusted Experience id for branded mail.

## Devices and delivery history

| Procedure | Input | Result |
| --- | --- | --- |
| `vapidPublicKey` | Public query | `{ publicKey }`. |
| `registerDevice` | Signed-in user. Send `{ platform: "web", subscription }` with endpoint and keys, or `{ platform, token }` for `ios` or `android`. Optional `label`. | `{ deviceId }`. |
| `unregisterDevice` | Signed-in user, `{ deviceId }` | `{ ok: true }` for an owned device. |
| `listMyDevices` | Signed-in user | Device array with masked web endpoints. |
| `listMySendLogs` | Signed-in user, `{ batchId?, limit? }`. Limit is 1–100. | Attempts with channel, provider, status and error. |
| `sendTest` | Admin, `{ memberId, kind, title, body, data? }` | `{ id }`. |

## Inbox and preferences

Each procedure uses the active membership in the selected organization.
The web inbox and preferences hooks pass `{ organizationId }` for the active
organization and cache each organization's results separately. Both reads
stay disabled until an organization is active.
An absent mute means an offered channel is enabled.

| Procedure | Input | Result |
| --- | --- | --- |
| `listMyInbox` | Organization context | Array of visible notifications, including `readAt`. |
| `markRead` | `{ id }` | Updated notification. |
| `getMyPreferences` | Organization context | Array of `{ kind, channels }` with an enabled flag per channel. |
| `setMyPreference` | `{ kind, channel, enabled }` | Updated preferences for this kind. Set `enabled: false` to mute. |

## Web components

| Component | Use |
| --- | --- |
| `NotificationSidebarInbox` | Sidebar chip/bar (bell only when collapsed). Optional `enablePush` slot and `renderRow`. |
| `NotificationInbox` | Icon-button popover (header). Same `enablePush` / `renderRow`. |
| `NotificationInboxPanel` | Shared list body. |
| `NotificationPreferences` | Per-kind Channel switches. Pass `kinds` and `offerEmail`. |

## Storage reference {#tables}

Export these tables from the app schema when you register Notifications.

| Table | Key | Role |
| --- | --- | --- |
| `notification_devices` | UserId | Push endpoint (web subscription or native token). |
| `notifications` | MemberId (+ UserId for delivery) | Inbox instance. Always inserted on `send`. |
| `notification_preferences` | MemberId + kind + channel | Mute rows only (presence = off). |
| `notification_send_logs` | User id and optional device | One outbound attempt per Device or email send. |

The inbox shows messages for the active membership. Devices belong to the
user, so one browser or phone can receive notifications across organizations.
