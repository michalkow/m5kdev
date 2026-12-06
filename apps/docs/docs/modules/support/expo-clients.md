---
sidebar_position: 2
---

# Guest Support in Expo

`SupportChat` is a reusable native screen for an operator-enabled [guest Support
product](./index.md#guest-support-without-a-local-user). It needs no Auth, tRPC,
TanStack Query, Router or web UI provider. It does not create a local User or sign
in against the external product. Existing signed-in clients continue to use the
[User API](./standalone-clients.md#sign-in-and-call-the-api).

## Add the screen

Install `@m5kdev/expo` and its matching framework release. Use the dedicated
component subpath, which imports only React, React Native and the shared Support
contracts. This avoids loading the notification integration or web frontend.
React 19 is supported; retain the Expo-compatible React/React Native versions in
the consuming app.

```tsx
import {
  SupportChat,
  type SupportSessionStorage,
} from "@m5kdev/expo/modules/support/components/SupportChat";
import * as SecureStore from "expo-secure-store";

const supportStorage: SupportSessionStorage = {
  async read(key) {
    const value = await SecureStore.getItemAsync(key);
    return value ? JSON.parse(value) : null;
  },
  async write({ key, session }) {
    await SecureStore.setItemAsync(key, JSON.stringify(session));
  },
  async remove(key) {
    await SecureStore.deleteItemAsync(key);
  },
};

<SupportChat
  apiUrl="https://api.example.com"
  product="nospoilers"
  scope={`nospoilers:${currentAccount.id}`}
  customer={{
    email: currentAccount.email,
    name: currentAccount.name,
    externalId: String(currentAccount.id),
  }}
  storage={supportStorage}
  source="nospoilers-mobile"
  locale="en"
  active={screenIsFocused}
  accentColor="#8cc63e"
/>;
```

The host owns safe-area and keyboard-avoidance layout, navigation focus, storage
and local account identity. Install any native storage/picker dependency through
the consuming app's normal Expo workflow and rebuild its native binary when
required. `scope` must change between local accounts; it should remain stable
when switching restaurants. The component adds the API URL and product to storage
keys. `customer` is unverified contact context, never a way to restore history.

The example's SecureStore adapter stores a structured JSON session. The component
validates loaded data and persists a newly issued token **before** sending a
message. Implementations of `write` must reject if persistence fails. A failed
write keeps the issued session in memory for explicit retry rather than issuing
more sessions. Keep storage callbacks stable; they must never share one account's
session with another.

## Customer flow and synchronization

The screen lists retained Cases and offers **New conversation**, message history,
**Older messages**, **Latest messages**, **More conversations**, replies and
**Talk to a person**. A first message needs text; later replies can contain files
without text. Source links open through the native link handler. The native body
surface displays text, emphasis and Markdown links, original text, system notices
and redaction tombstones; it never renders HTML or remote images.

Published messages are marked read only when React Native reports them visible.
The screen uses serial five-second synchronization while focused and in the
foreground; it stops and aborts network work on background, blur, account changes
and unmount. It resumes through durable change cursors and merges messages by ID.
Each synchronization batch follows at most ten change pages, continuing at its
saved cursor in the next batch. Requests have a 20-second timeout.

Failed sends retain their exact command ID and payload. **Retry** does not change
them when the customer edits a later draft. Once the server confirms acceptance,
retrying a subsequent refresh failure only reloads data; it does not send the
message or upload files again. A definite input/permission/conflict rejection lets
the customer correct the request with a new command. A rate limit pauses polling
until a deliberate retry.

A missing token opens a new-message composer without issuing requests until the
customer sends. Lost, malformed, expired or revoked credentials do not trigger
session loops or email-based recovery. **Start a new history** explicitly removes
old local credentials and preserves the unsent draft; it does not recover old
Cases. History remains separate between web and mobile and between installations.

## Attachments and external links

Supply `pickAttachments` to show **Attach files** after the first message creates
a Case. The picker returns up to five files, each at most 10 MiB. Metadata uses the
Support upload contract: `originalName`, `contentType` and `sizeBytes`. Supported
MIME types are JPEG, PNG, WebP, PDF and plain text/logs. Each file supplies an
abort-aware reader returning a Blob:

```tsx
pickAttachments={async () => [{
  originalName: pickedFile.name,
  contentType: "image/png",
  sizeBytes: pickedFile.size,
  read: async (signal) => {
    const response = await fetch(pickedFile.uri, { signal });
    if (!response.ok) throw new Error("Could not read the selected file");
    return response.blob();
  },
}]}
```

Derive accurate MIME/size metadata from the actual picker result rather than
always labeling bytes PNG. The callback above illustrates a known PNG. Reserving,
uploading and sending are separate stages; successful uploads survive retries.
An expired upload URL may require removing that file and selecting it again.
The backend checks Case access and actual bytes before publication.

Downloads always request an authorized, short-lived URL through Support. HTTP and
HTTPS links open through `Linking.openURL`; unsafe URL schemes are rejected.
Pass `openUrl` to integrate another trusted native link handler. Guest bearer
credentials are never sent to upload/download URLs, included in URLs or sent as
cookies. Keep private tokens and message content out of logs and analytics.

Eligible resolved exchanges show the three-face feedback control. AI/human
handling, system handoff notices and the configured human reply expectation are
visible in the conversation. Translation originals remain available when the
published wording differs.

## Labels and verification

`labels` accepts overrides for every visible and accessibility label. Import
`SupportLabels` from the component path or infer it from `SupportChatProps`; pass
translated labels when the application's UI language changes. The default labels
are English. `locale` selects the initial guest/case language and accompanies
replies; an existing Case's Support language remains server-owned.

The optional `transport` prop supplies the HTTP boundary for synthetic tests. Its
signature accepts a URL and `RequestInit` and returns `ok`, `status`, and an async
`json()` result. Production normally uses native `fetch`. Never pass production
telemetry or model integrations into a synthetic client test.

## FAQ

### Why is the screen empty on another device?

Guest history is local to the original browser or installation. An email or
external ID cannot grant access to existing Cases. Use the current device or
explicitly start a separate history.

### Why is Send unavailable?

A request may be running, the screen may be inactive, or chat access may have
expired. Return to the foreground, wait for the pending action or use the visible
new-history action. A missing or failed storage adapter must be repaired/retried
before sending; the component does not pretend credentials were saved.

### Why is there no attachment button?

The host has not supplied a picker, the first Case has not been created, or a
pending send is preserving its exact files for retry. Send an initial text message
first and finish the pending operation before changing attachments.
