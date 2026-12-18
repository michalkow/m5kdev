---
sidebar_label: Support
---

# Add private customer support

Give customers a private conversation and staff a shared desk. A signed-in Case belongs to one user. A guest Case belongs to the device-local guest session that opened it.

| Where will the customer ask for help? | Integration |
| --- | --- |
| Your signed-in web app | [Mount the widget](#react-integration) in its existing layout. |
| A native or independent client with an account | [Call the Support API](./standalone-clients.md#sign-in-and-call-the-api) with a signed user session. |
| An external product with device-local history | [Enable guest intake](#guest-support-without-a-local-user), then [mount the Expo screen](./expo-clients.md) or [use fetch](./standalone-clients.md#guest-device-local-support). |

## Register Support {#composition}

Include Auth, File, Tag and Workflow in the module array. Workflow needs
Redis. Human support works as soon as these dependencies are available.
In the app schema, re-export the Tag and Support tables, including
`supportGuests`, then generate and apply the app migration locally.

```ts
import { SupportModule } from "@m5kdev/backend/modules/support/support.module";

const support = new SupportModule({
  maxAttachments: 5,
  maxFileBytes: 10 * 1024 * 1024,
});
```

Add the instance to `createBackendApp`. By default, a user can read and write
their own Cases. Platform admins can publish, redact and manage the shared
taxonomy. Membership in an organization or assignment to a Case does not
grant access to its transcript.

## Mount the web widget and staff desk {#react-integration}

Mount the widget inside the existing signed-in router, session, query, i18n and Server event providers. Keep it mounted while the user changes routes:

```tsx
import { Outlet, useMatch } from "react-router";
import { SupportWidget } from "@m5kdev/web-ui/modules/support/components/SupportWidget";

export function SignedInLayout() {
  const desk = useMatch("/admin/support");
  return (
    <>
      <Outlet />
      <SupportWidget source="customer-web" hidden={!!desk} />
    </>
  );
}
```

On the desk, `hidden` pauses widget queries and retains drafts and staged files. Extend the existing admin router with its link and protected routes:

```tsx
import { Headset } from "lucide-react";
import { Route, Routes } from "react-router";
import { useTranslation } from "react-i18next";
import { AuthUtilityProtectedRoutes as ProtectedRoutes } from "@m5kdev/web-ui/modules/auth/components/AuthUtilityProtectedRoutes";
import { AuthAdminRouter } from "@m5kdev/web-ui/modules/auth/components/AuthAdminRouter";
import { SupportAdminRouter } from "@m5kdev/web-ui/modules/support/components/SupportAdminRouter";

export function AppRouter() {
  const { t } = useTranslation("web-ui");
  return (
    <Routes>
      <Route element={<ProtectedRoutes><SignedInLayout /></ProtectedRoutes>}>
        {/* Keep the app's existing protected routes here. */}
        {AuthAdminRouter({
          extraLinks: [{ to: "/admin/support", label: t("support.desk"), icon: <Headset /> }],
          extraRoutes: SupportAdminRouter({ source: "admin-web" }),
        })}
      </Route>
    </Routes>
  );
}
```

The user starts a conversation by sending a message. The desk lists Open, Resolved and All Cases. Staff can publish replies or write private notes. For a custom screen, use `useSupport(false, true, { source: "embedded-web" })`. Set the second argument to false while the screen is inactive. The hook retains request ids across retries. Scope an injected query client to the current session so switching users clears its cached data.

### Choose a support button {#widget-trigger}

To leave more room for page controls, select the circular chat button in the
signed-in layout above. Keep the same `hidden` condition on the staff desk.

```tsx
<SupportWidget source="customer-web" hidden={!!desk} trigger="icon" />
```

The icon keeps the translated accessible name and shows an unread badge.
Omit `trigger` or use `trigger="icon-text"` to show the icon and text together.

To replace the whole button, return a HeroUI `Button` from the
[trigger callback](./api.md#widget-trigger). The popover handles opening,
closing and focus. Use the supplied label for screen readers and decide how
to display unread messages.

```tsx
import { Button } from "@heroui/react";
import { SupportWidget } from "@m5kdev/web-ui/modules/support/components/SupportWidget";

<SupportWidget
  trigger={({ isOpen, unreadCount, ariaLabel }) => (
    <Button variant="secondary" aria-label={ariaLabel}>
      {isOpen ? "Close support" : "Support"}
      {unreadCount > 0 && <span>{unreadCount}</span>}
    </Button>
  )}
/>
```

## Use the HTTP API {#apps-outside-the-framework-including-react-native}

Use the versioned JSON API at `/api/v1/support`. An authenticated request to
`/openapi.json` under that base returns the operation contract. Browser
clients can use session cookies with credentials and an allowed origin.
Native clients use a signed Better Auth bearer session. Use a configured guest
product for clients that have neither. [HTTP examples](./standalone-clients.md)

## Label the source of a message {#message-source}

`createCase` and `sendMessage` accept optional `source`, for example `web`, `react-native`, `ios`, `android` or `partner-app`. On creation it applies to the opening Support Message. Each later message supplies its own source, so one Case can continue across devices. History and change-sync messages expose the stored `source`, and the Support desk shows it alongside each message.

Use a stable client label: 1–64 characters, starting with an ASCII letter/digit and containing only ASCII letters, digits, `.`, `_`, `:` or `-`. Omitted sources and historical messages use `unknown`; new AI-generated messages use `ai`. The label is self-reported metadata, not verified platform identity, authorization, or authenticated authorship. Do not put tokens, personal data or device/user identifiers in it. `authorKind` and `authorUserId` remain server-controlled. This is still the in-app communication channel; source labels do not enable email or another transport.

Source is immutable with the accepted message and is part of idempotency: retain it together with the request ID/body across retries; changing it under the same ID conflicts. Omitting the optional argument preserves the previous request shape. Redaction clears the source, and staff Purge clears it from retained staff-authored messages along with identity links.

## Enable guest intake {#guest-support-without-a-local-user}

Enable guest intake explicitly when an external product cannot authenticate its
customers as local Users. Keep the signed-in widget and API for existing Users.
Guest Cases share the same Support desk, lifecycle, AI/translation and attachment
rules. Desk rows distinguish the product and **unverified** guest contact details.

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
  // Retain the application's other Support configuration.
});
```

The product key selects `/api/v1/support/guest/nospoilers`; the configured
Experience selects documentation. Publish the appropriate entries in the active
documentation manifest. There is no cross-Experience documentation fallback.
An email, external ID or message `source` never authorizes transcript access.

For an external browser, allow guest preflight to reach the guest router while
preserving the Kernel's CORS defaults elsewhere. The `createBackendApp` CORS mapper
accepts a request delegate:

```ts
cors: (defaults) => (request, callback) => {
  callback(null, request.url?.startsWith("/api/v1/support/guest/")
    ? { ...defaults, origin: false, preflightContinue: true }
    : defaults);
},
```

The guest router enforces its configured product Origins and sends guest CORS
headers. Native clients may omit Origin. Do not add the external product to Auth
trusted origins merely to enable guest support. Intake uses shared global and
per-client hourly session allowances, independently of AI/translation limits.

Re-export the new `supportGuests` table with all Support tables. Existing Support
installations need the additive requester-column migration generated by their
normal app command before running the new server/workers. Review the change
against existing User-owned rows; do not hand-write migration SQL or copy Starter
migration history. Consumer code must handle a guest Case's nullable `userId` and
its `guestId`, rather than treating every requester as a User.

See the [guest plain-fetch walkthrough](./standalone-clients.md#guest-device-local-support)
for session persistence, requests and recovery. Guest tokens provide device-local
access only: they expire, and email cannot recover or merge history.

## Add translation or a documentation assistant {#optional-automation}

Configure translation, documentation answers or both. The assistant can hand off to a human when it cannot support an answer from the product guides. [Configure models and handoff](./assistant.md#optional-automation)

## Publish documentation for the assistant {#documentation-releases}

Export the public product help and activate a compatible indexed release before expecting the assistant to cite it. [Publish a documentation release](./assistant.md#documentation-releases)

## Protect attachments and remove data {#files-and-privacy}

Support reserves personal File uploads, verifies bounded actual bytes/type, then rotates them to an immutable sealed key. Initial types are JPEG/PNG/WebP, PDF and text/logs, with defaults of five Files per message and 10 MiB each. A Case-authorized trusted File seam issues short-lived downloads without proxying response bytes; generic File endpoints cannot bypass it. Note Files remain staff-only.

Redaction scrubs originals/renditions/citations, records an audit reason and publishes a tombstone. It revokes new access and physically deletes issued-download targets. Cleanup stays pending while an issued upload authorization could recreate its source; the durable sweep retries after expiry. Immediate Purge can return a retryable conflict rather than falsely finish that cleanup.

Support explicitly registers an Auth User lifecycle participant. Close/Restore cancel work and advance handling epochs; Auth's monotonic lifecycle generation also fences work created before a temporary module omission. Staff retain grace-period access. Requester Purge removes owned Cases and derivatives. Staff Purge preserves another requester's published business replies/Files and non-identifying resolution facts, while erasing private/unsent content, audit reasons, source labels and staff identity links. Keep Support composed while retained Support data needs lifecycle cleanup; removing a module from an already populated installation requires an app data migration.

Resolved history has no default expiry. Optional `retentionDays` removes old resolved Cases through the same cleanup path. Retained-data reports change after Purge; permanent anonymized analytics and legal-hold tooling are not supplied.

## Read desk metrics {#reporting-limits}

Response times start when a reply becomes visible to the customer. Private notes,
previews and translations awaiting publication do not count as responses. The first
human response includes time with the AI assistant. Handoff wait is measured separately.

The default report covers Cases created in the last 30 days. Choose up to 90 days.
If the cohort reaches its 500-Case cap, narrow the window. Read the sample size
and unanswered count alongside median and p95 times. Human and AI satisfaction
scores are reported separately.

[Support API reference](./api.md) maps typed procedures to HTTP routes and links to the live request and response schemas.
