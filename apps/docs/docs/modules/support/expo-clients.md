---
sidebar_label: Expo screen
---

# Add guest Support to Expo

Mount SupportChat in a native screen to let customers return to their private conversations on this device. The backend operator must first [enable a guest product](./index.md#guest-support-without-a-local-user).

## Mount the screen {#add-the-screen}

Install `@m5kdev/expo` at the matching framework version. The example uses
`expo-secure-store` to implement the storage adapter. Supply the API origin,
product key and a stable scope for the active local account. Pass the screen’s
focus state so polling pauses when the customer leaves.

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
    await SecureStore.setItemAsync(key, JSON.stringify(session), {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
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

The component serializes session read/create/write/reset operations for the same
storage key within one JavaScript runtime. A remount waits for earlier pending
writes before restoring access. If an adapter shares credentials across separate
runtimes, such as browser tabs, implement the optional
`exclusive(key, action): Promise<T>` storage method with a shared lock. Hold it
until `action` settles and let `read`, `write` and `remove` operate directly inside
it; do not recursively acquire the same lock. A native adapter used only by one
runtime does not need this method. Storage methods must settle or reject rather
than leave persistence unknown indefinitely.

The device-only accessibility option prevents iOS backup migration to another
device. iOS Keychain entries can survive reinstalling the same app; reinstalling
is not a reliable way to clear access. Android removes these entries on uninstall;
keep SecureStore's backup exclusion enabled, including in custom backup rules.
See [Expo SecureStore persistence and backup rules](https://docs.expo.dev/versions/latest/sdk/securestore/).
Messages and files are stored by the support service; only the private access
credential is retained on this device. Do not copy it into synchronized storage.

## Follow a conversation {#customer-flow-and-synchronization}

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

Once message submission starts, failed sends retain their exact command ID and
payload. **Retry** does not change them when the customer edits a later draft.
An upload failure before message submission leaves attachments editable: retrying
uses the current draft and selection with a new command, preserving successful
uploads. Once the server confirms acceptance,
retrying a subsequent refresh failure only reloads data; it does not send the
message or upload files again. A definite input/permission/conflict rejection lets
the customer correct the request with a new command. A rate limit pauses polling
until a deliberate retry.

A missing token opens a new-message composer without issuing requests until the
customer sends. Lost, malformed, expired or revoked credentials do not trigger
session loops or email-based recovery. **Start a new history** explicitly removes
old local credentials and preserves the unsent draft; it does not recover old
Cases. Access remains separate between web and mobile and between devices. The
storage adapter controls reinstall persistence, as described above. Once guest
access expires, public replies and automation stop for that history; staff retain
authorized access to its existing records.

## Handle attachments and links {#attachments-and-external-links}

Supply `pickAttachments` to show **Attach files** after the first message creates
a Case. The pending draft may contain at most five files in total, each at most
10 MiB. If an added selection exceeds that total, or any selected file has invalid
metadata or exceeds the size limit, the entire new selection is rejected; files
already selected remain. Ask the customer to select fewer valid files.

Metadata uses the Support upload contract: `originalName`, `contentType` and
`sizeBytes`. The exact MIME allow-list is `image/jpeg`, `image/png`, `image/webp`,
`application/pdf` and `text/plain`. A log must be plain text with `text/plain`
metadata; a `.log` extension or `application/octet-stream` is not sufficient.
Each file supplies an abort-aware reader returning a Blob:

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
A definitively expired failed upload authorization is renewed on an explicit retry.
The customer can also remove and reselect a failed file before message submission.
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

## Localize and test the screen {#labels-and-verification}

`labels` accepts overrides for every visible and accessibility label. Import
`SupportLabels` from the component path or infer it from `SupportChatProps`; pass
translated labels when the application's UI language changes. The default labels
are English. `locale` selects the initial guest/case language and accompanies
replies; an existing Case's Support language remains server-owned.

The optional `transport` prop supplies the HTTP boundary for synthetic tests. Its
signature accepts a URL and `RequestInit` and returns `ok`, `status`, and an async
`json()` result. Production normally uses native `fetch`. Never pass production
telemetry or model integrations into a synthetic client test.

## Troubleshoot the screen {#faq}

### Why is the screen empty on another device?

The support service stores the conversations; their private access credential
stays on the original browser or device. An email or external ID cannot grant
access to existing Cases. Use the current device or explicitly start a separate
history. iOS Keychain access may survive reinstalling the same app, so do not
promise that uninstalling clears it.

### Why is Send unavailable?

A request may be running, the screen may be inactive, or chat access may have
expired. Return to the foreground, wait for the pending action or use the visible
new-history action. A missing or failed storage adapter must be repaired/retried
before sending; the component does not pretend credentials were saved.

### Why is there no attachment button?

The host has not supplied a picker, the first Case has not been created, or a
pending send is preserving its exact files for retry. Send an initial text message
first and finish the pending operation before changing attachments.


### Why is Talk to a person disabled?

The Case already has human handling, a request is running, or the screen is
inactive. A successful human request publishes a system confirmation in the
transcript and disables this action, including after reopening the Case.
A failed request remains retryable. If refreshing messages fails after the
server accepted the request, human handling stays visible and the action stays
disabled; retry the refresh to load the confirmation.
