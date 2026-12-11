---
sidebar_label: HTTP client
---

# Build a Support client with fetch

Connect an independent web or native app to a Support backend over HTTPS. Ask the operator for the API origin and the supported authentication flow. On a phone, use a reachable address for the server.

## Choose the session

| Client | API base | How the customer keeps access |
| --- | --- | --- |
| Signed-in user | `/api/v1/support` | A Better Auth session for the same user as the web app |
| Guest | `/api/v1/support/guest/{product}` | A private token stored for this local account on this device |

Start with the example for your session type. The later create, receive and
read examples use the signed-in helper. For a guest, keep using the guest
base and token throughout the conversation.

## Sign in and call the API {#sign-in-and-call-the-api}

This native-style example uses the backend's enabled email/password login. Apps using another enabled Better Auth login flow should obtain their signed session through that flow. The source is a client label; it does not authenticate the app.

```js
const API = "https://api.example.com";
const SOURCE = "react-native";
let token; // restore/store through your app's secure storage in production

async function request(path, { method = "GET", body } = {}) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      Origin: new URL(API).origin, // native fetch; browsers set their actual Origin
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const refreshed = response.headers.get("set-auth-token");
  if (refreshed) token = refreshed; // persist refreshed sessions in secure storage too
  const result = await response.json();
  if (!response.ok) {
    throw Object.assign(new Error(result.message ?? "Request failed"), {
      status: response.status,
      code: result.code,
    });
  }
  return result;
}

await request("/api/auth/sign-in/email", {
  method: "POST",
  body: { email: "user@example.com", password: "user's password" },
});
if (!token) throw new Error("Sign-in returned no signed bearer session");
const support = (path, options) => request(`/api/v1/support${path}`, options);
const contract = await support("/openapi.json");
```

This sample keeps the token in memory. In a mobile app, keep session persistence in platform secure storage, update it when the response returns `set-auth-token`, and remove it on sign-out. `GET /api/auth/get-session` checks a session; `POST /api/auth/sign-out` with `{}` revokes it. On 401, stop receiving updates and return to the app's login flow. Never embed an admin API key in a customer app.

A separate browser app should use its approved cookie/session flow with `credentials: "include"`, and omit the manually set Origin header. The backend must allow its actual origin in Auth and CORS. If it reads a bearer header in browser JavaScript, its server must expose `set-auth-token` through CORS. No browser CORS configuration is needed in this native-style fetch example.

## Start a device-local guest history {#guest-device-local-support}

If the operator enables a guest product, use its guest API instead of signing in
with a local User. The product key and allowed browser origins come from the
operator; they are public routing configuration, not credentials. The example
below assumes a token has already been restored from private, local-account-scoped
storage, or is absent for a new history.

```js
const GUEST = "https://api.example.com/api/v1/support/guest/nospoilers";
let guestToken; // restore from the current local account's private storage

async function guestRequest(path, { method = "GET", body } = {}) {
  const response = await fetch(`${GUEST}${path}`, {
    method,
    credentials: "omit",
    headers: {
      ...(guestToken ? { Authorization: `Bearer ${guestToken}` } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) {
    throw Object.assign(new Error(result.message ?? "Support request failed"), {
      status: response.status,
      code: result.code,
    });
  }
  return result;
}

// Only after the customer explicitly starts a new device-local history:
const session = await guestRequest("/sessions", {
  method: "POST",
  body: { email: "customer@example.com", name: "Customer", uiLocale: "en" },
});
guestToken = session.token;
// Persist token + expiresAt successfully before accepting messages.

const created = await guestRequest("/cases", {
  method: "POST",
  body: { clientId: "YOUR_SAVED_COMMAND_UUID", body: "How do I count inventory?", source: "partner-web" },
});
const history = await guestRequest(`/cases/${encodeURIComponent(created.id)}`);
```

Reuse an existing token on later visits instead of creating a session on each
mount. All guest dates are ISO strings. The shared
`@m5kdev/commons/modules/support/support-client.schema` exports wire schemas and
inferred types for clients that use the framework's shared contracts; a legacy
client can use ordinary `fetch` without installing any framework package.

`GET /openapi.json` on the guest base describes the customer-only contract.
Conversations, messages, changes, reads, human requests, uploads/downloads,
translations, feedback, availability and unread counts use the same relative
paths and recovery rules described below. Guest clients must not send `userId`,
`experienceId`, private-note visibility or publication previews. Always use the
same guest/product base for later operations.

Keep the token out of URLs and telemetry. Email, name and supplied external IDs
remain unverified contact information; matching them never links histories. Scope
local storage and active state to the current local account, and abort pending
requests and polling on logout/account switches. Poll serially only while the
screen is active. Native clients should persist tokens in secure storage.

On 401, stop synchronization, preserve the unsent draft and let the customer
explicitly start a new history. Lost or expired credentials cannot be recovered
by entering an email, and web/mobile histories do not merge. A session creation
failure must not start an automatic retry/bootstrap loop. On 429, wait before an
explicit retry; creating new identities is not a recovery strategy.

## Create a Case and send a message {#create-and-send}

Prefer `GET /cases` to list existing Cases first; follow its `cursor` to load more. Reuse a selected Case for the same issue. To start one, send a message. The subject is optional. List rows include the requester name and a preview of the latest visible public message.

```js
// Generate these UUIDs in your app and retain each exact command until confirmed.
const createInput = {
  clientId: "YOUR_SAVED_CREATE_UUID",
  body: "I need help with my invoice",
  uiLocale: "en",
  source: SOURCE,
};
const created = await support("/cases", { method: "POST", body: createInput });
const casePath = `/cases/${encodeURIComponent(created.id)}`;

const sendInput = {
  clientId: "YOUR_SAVED_MESSAGE_UUID",
  body: "Here are more details",
  source: SOURCE,
};
await support(`${casePath}/messages`, { method: "POST", body: sendInput });
```

Reuse the exact input, including `clientId`, `source`, body and attachment IDs, after a lost response. A new message gets a new ID. A changed payload under the same ID returns 409; do not silently replace an uncertain command with a new ID. A message can supply another source when the User moves between clients. Omission means `unknown`; it is not inferred from User-Agent.

## Receive updates and reconnect {#receive-reconnect-and-render}

Get the current history once, then keep its change cursor. The customer API excludes Internal notes and unpublished staff replies. Render `publishedBody ?? body`, so the customer sees the exact delivered translation. `redactedAt` takes precedence: show a tombstone and remove old text/attachment previews. Mark AI messages from the server's `authorKind`; never infer author identity from the client-provided source.

```js
const snapshot = await support(casePath);
const messages = new Map(snapshot.messages.map((message) => [message.id, message]));
let currentCase = snapshot.case;
let cursor = snapshot.cursor;

// Call serially while the screen is active, and once after reconnect/app resume.
async function receiveUpdates() {
  let page;
  do {
    const query = new URLSearchParams({ cursor });
    page = await support(`${casePath}/changes?${query}`);
    for (const message of page.messages) messages.set(message.id, message);
    currentCase = page.case;
    cursor = page.cursor;
  } while (page.hasMore);
  return {
    case: currentCase,
    messages: [...messages.values()].sort((a, b) => a.sequence - b.sequence),
  };
}
```

Upsert the full changed message by ID, including tombstones; an append-only list would keep stale redacted content. Save the returned cursor only after applying that page. If you persist a cursor across launches, persist its corresponding messages/state too; otherwise start from a new history snapshot. A rejected cursor requires a fresh snapshot.

Poll only while the Support screen is active, run one receiver at a time, stop on logout/background/unmount, and back off after network failures. On resume, fetch changes from the saved cursor and refresh the Case list/unread total so admin-initiated Cases are discovered too. SSE is optional; HTTP polling and change recovery provide send/receive without WebSockets or a framework provider. Kernel hints have no replay guarantee.

For older messages call `GET /cases/{id}?beforeSequence=<earliest-loaded-sequence>&limit=50` and merge that history page. Keep the active change cursor; an older-history read is not a replacement for synchronizing already displayed messages.

## Render the published reply {#render-markdown-safely}

Support message `body`, `publishedBody` and viewing-translation `renditions[].text` contain Markdown, not HTML. The built-in AI assistant is instructed to return Markdown with descriptive public documentation links wherever its retrieved guides support the answer. Custom clients must render that format themselves; no framework React components or new API flag are required.

Use a CommonMark-compatible renderer for `publishedBody ?? body`, originals and viewing translations. Support paragraphs, preserved line breaks, bold/italic text, ordered/unordered lists, inline and fenced code, and `[label](url)` links. For example:

```json
{
  "authorKind": "ai",
  "publishedBody": "Open **Settings**.\n\n1. Choose **Employees**.\n2. Select `Add employee`.\n\n[Read the team guide](https://help.example.com/team)",
  "citations": ["https://help.example.com/team"]
}
```

This is an illustrative message fragment. Display formatted steps and a clickable link, and retain `citations` as separate source links. Use the actual canonical URLs returned in messages; do not construct help URLs from guide titles. Plain-text messages remain valid Markdown.

Treat all authors' text as untrusted. Keep raw HTML disabled and reject unsafe link schemes such as `javascript:`. Disable inline images to avoid loading remote content; attachments must use the authorised Support download flow. Web links should open with `target="_blank" rel="noopener noreferrer"`; native apps should use their platform's link handler for approved URLs. The built-in web widget follows these rendering rules. Apply redaction before any rendering and discard cached bodies, originals and viewing translations for redacted messages.

## Mark displayed messages as read {#acknowledge-only-what-was-displayed}

After rendering a history page, acknowledge its actual published message IDs:

```js
const displayed = snapshot.messages.filter((message) => message.publishedAt);
await support(`${casePath}/read`, {
  method: "POST",
  body: {
    throughSequence: Math.max(0, ...displayed.map((message) => message.sequence)),
    messageIds: displayed.map((message) => message.id),
  },
});
```

Use the page actually rendered, not a newer background result; use at most 100 IDs per acknowledgement. An acceptance watermark alone cannot acknowledge a translated reply delivered later. The plain-JavaScript reference client's `markViewed(transcript)` constructs this payload.

## Handle errors and attachments {#other-operations-and-errors}

Use the Case’s upload operation, PUT the bytes and pass its `fileId` in
`attachmentIds`. Resolve downloads through the Case so file access follows
transcript access. For handoff use `/human`, for satisfaction use `/feedback`.
A staff state change supplies the current `expectedVersion`.

| HTTP status | Next step |
| --- | --- |
| 400 | Correct the input, or fetch a fresh snapshot for a rejected cursor. |
| 401 | Stop polling. Restore a valid user session or let the guest explicitly start a new history. |
| 403 or 404 | Check access to this Case or attachment under the current identity. |
| 409 | Reconcile the command payload or refresh the current revision before retrying. |
| 429 | Respect the retry information. Keep the existing identity and unsent command. |
