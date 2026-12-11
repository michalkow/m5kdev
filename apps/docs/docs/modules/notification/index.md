---
sidebar_label: Notifications
---

# Notify a member

Deliver a message to a member’s inbox. Offer push or email when someone needs to hear about a change after leaving the app.

## Declare a kind {#shared-contract}

Give each kind a stable id in the app’s shared package. Start with one inbox channel:

```ts
import type { NotificationKind } from "@m5kdev/commons/modules/notification/notification.constants";

export const NOTIFICATION_KINDS = [
  {
    id: "notification.test",
    defaultChannels: ["in-app"],
  },
] as const satisfies readonly NotificationKind[];
```

Add `new NotificationModule({ kinds: NOTIFICATION_KINDS })` from
`@m5kdev/backend/modules/notification/notification.module` to an app with
Auth, Workflow and Redis. Export the notification tables in the app schema
and apply the app migration locally. Unknown kinds are rejected.

## Send the message {#send-orchestration}

In the service that owns the event, send to a live member:

```ts
await this.service.notification.send({
  memberId,
  kind: "notification.test",
  title: "Welcome",
  body: "Your membership is ready.",
  data: { path: "/" },
  // channels: optional subset of the kind's defaultChannels
});
```

`send` creates an instance for that membership. The member’s channel preferences
at send time determine inbox visibility and scheduled deliveries. A later mute
affects future messages. Delayed jobs skip a read notification or a channel
already delivered. Web and mobile device registrations belong to the user.

| Optional channel | Configure |
| --- | --- |
| `web-push` | VAPID public and private keys, subject and a service worker. Default delay 2 minutes. |
| `mobile-push` | APNs or FCM credentials. Default delay 5 minutes. |
| `email` | An Email template named by the kind. Default delay 15 minutes. |

Set `delays.webPushMs`, `mobilePushMs` or `emailMs` on a kind to adjust the
schedule. For product-specific mail, pass the approved `experienceId` when
sending or configure an [Email communication policy](../email/index.md).
The worker reloads the member and recipient before delivery.

## Read the inbox and preferences {#frontend}

Hooks live in `@m5kdev/frontend`. There is no `NotificationProvider`.

```ts
import { useNotificationInbox } from "@m5kdev/frontend/modules/notification/hooks/useNotificationInbox";
import { useNotificationPreferences } from "@m5kdev/frontend/modules/notification/hooks/useNotificationPreferences";
```

`useNotificationInbox` lists `listMyInbox` keyed by `activeOrganizationId`,
marks read, and registers `useServerEventHandler` for
`resource: "notification"` (org-tagged; ignored when the active Organization
does not match). Compose `ServerEventProvider` as in
[Server events](/modules/server-events) — the inbox hook does not replace that
provider.

`useNotificationPreferences` lists and sets mutes for the active Membership.

## Display the web inbox {#web-ui}

In the app layout, render the inbox inside the sidebar. Starter supplies
`StarterWebPush`, its own control for registering the current device.

```tsx
import { NotificationSidebarInbox } from "@m5kdev/web-ui/modules/notification/components/NotificationSidebarInbox";

<NotificationSidebarInbox enablePush={<StarterWebPush />} />
```

Omit `enablePush` for an inbox without a subscribe prompt. For a header
instead of a sidebar, use the [web inbox components](./api.md#web-components).

Web push subscribe: `useWebPush` from `@m5kdev/web-ui/hooks/useWebPush`. Pass
`vapidPublicKey.queryOptions()` and `registerDevice.mutationOptions()`. Starter
hides the CTA after `flowStatus === "done"` (`StarterWebPush`).

## Display the Expo inbox {#expo}

```ts
import { useNativePush } from "@m5kdev/expo/hooks/useNativePush";
import { NotificationInbox } from "@m5kdev/expo/modules/notification/components/NotificationInbox";
```

`useNativePush` registers an iOS/Android Device (UserId). The inbox list uses
the same frontend hook as web. Expo has no Server event provider in this
release — navigate away and back, or refetch, to pick up new rows.

## Mark a message as read {#trpc-procedures}

After the reader opens a notification, pass its inbox row id. With a signed-in
client and the current organization selected, the updated row tells the
screen when it was read.

```ts
const updated = await client.notification.markRead.mutate({ organizationId, id: row.id });
const readAt = updated.readAt;
```

Use the membership's inbox id here. The device id belongs to push registration.
[Notification API reference](./api.md)

## Delivery credentials {#providers-and-environment}

| Channel / provider | Configuration |
| --- | --- |
| Web push | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`. Client script default `/push-sw.js`. |
| APNs | `APNS_KEY_PATH`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_BUNDLE_ID`, optional `APNS_PRODUCTION=true` |
| FCM | `FIREBASE_SERVICE_ACCOUNT_PATH` or `GOOGLE_APPLICATION_CREDENTIALS` |
| Email | Register `EmailModule`; set `emailTemplate` on the kind |

Delivery jobs need Redis (same as Workflow). A single in-process server without
Redis will not run delayed push/email.

<span id="tables" />

[Notification storage](./api.md#tables)
