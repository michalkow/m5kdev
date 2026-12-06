---
sidebar_position: 10
title: Support API
---

The signed-in Support API is available under `/api/v1/support` on the application's API origin. It provides the same operations used by the web widget and Support desk. Signed-in native clients can use this JSON interface; operator-enabled guest products can use the separate Expo Support component with the Guest Support API.

Operators may also enable a separate [Guest Support API](support-guests.md) for external products without local User accounts. Guest tokens do not authenticate the signed-in API below.

## Authenticate

Use the application's existing Better Auth User credentials. For a native client:

1. Send `POST /api/auth/sign-in/email` with JSON `{ "email": "you@example.com", "password": "your password" }`.
2. Store the signed session from the `set-auth-token` response header in your platform's secure storage.
3. Send `Authorization: Bearer <signed-session>` on Support requests.
4. Use `GET /api/auth/get-session` to check the session and `POST /api/auth/sign-out` to revoke it. Expired or revoked sessions require sign-in again.

Browser clients use their existing session cookie. Do not embed platform admin API keys in a customer widget. Access is checked against the current User and platform role; an organisation ID cannot grant access to another User's Case.

## Contract and messages

Fetch `GET /api/v1/support/openapi.json` for the current OpenAPI 3.1 schemas, query parameters, inputs, outputs and operation IDs. JSON timestamps are ISO date/time strings. All successful operations return HTTP 200.

```json
POST /api/v1/support/cases
{
  "clientId": "unique-request-id",
  "body": "I need help with my invoice",
  "uiLocale": "en",
  "source": "react-native"
}
```

Support uses the recipient’s saved locale. For a customer opening their own request without a saved locale, the optional `uiLocale` supplies the fallback.

The opening message needs only a client ID and body. A caller may still supply an optional `subject`. List responses include the requester's display name (`requesterName`) and a short `preview` from the latest published public message that has not been redacted. A conversation with no such message has a null preview.


Keep the same `clientId` and payload when retrying a create/send after a network failure. Reusing that ID with different content, `source`, authored `locale` or `preview` controls returns 409. Use a new ID for each genuinely new message.

| Method and path | Operation | Access |
| --- | --- | --- |
| `POST /cases` | Create Case; admins may supply recipient `userId` | User/staff |
| `GET /cases` | List/search/filter Cases | Own Cases or platform staff |
| `GET /cases/{id}` | Bounded history; `beforeSequence` loads older messages | Participant/staff |
| `POST /cases/{id}/messages` | Send text, reserved `attachmentIds`, optional staff note/translation preview | Participant/staff |
| `GET /cases/{id}/changes` | Durable change cursor, changed messages and state | Participant/staff |
| `POST /cases/{id}/read` | Acknowledge viewed published `messageIds` and `throughSequence` | Participant/staff |
| `POST /cases/{id}/state` | Resolve/reopen; staff assignment, priority, wait, snooze and handling | Platform staff |
| `POST /cases/{id}/human` | Request human help | Participant/staff |
| `POST /cases/{id}/language` | Set explicit support language, or `null` for detection/fallback | Platform staff |
| `POST /cases/{id}/uploads` | Reserve a File upload | Participant/staff |
| `POST /cases/{id}/download` | Get a currently authorised short-lived File URL | Participant/staff |
| `POST /cases/{id}/redact` | Audit-redact a message and revoke its Files | Staff |
| `POST /cases/{id}/translate` | Request an additional viewing translation | Participant/staff |
| `POST /cases/{id}/publication` | Retry, send original or publish a translation preview | Staff |
| `POST /cases/{id}/feedback` | Rate the current genuine resolved cycle | Requesting User |
| `GET /cases/{id}/metrics` | Retained publication/resolution facts | Staff |
| `GET /catalog`, `POST /catalog` | Shared Tags and saved replies | Staff |
| `POST /cases/{id}/tags` | Replace shared Tag assignments | Staff |
| `GET /settings`, `POST /settings` | Settings, feature switches, explicit budgets and versioned hours | Staff |
| `POST /working-locale` | Staff working locale | Staff |
| `GET /unread` | Total unread indicator | Signed-in User/staff |
| `GET /availability` | Human hours, expectation and supported languages | Signed-in User |
| `GET /overview` | Queue counts and bounded response/CSAT cohorts | Staff |
| `GET /documentation`, `POST /documentation` | Inspect/stage a complete documentation manifest | Staff |
| `POST /documentation/withdraw` | Withdraw a documentation release | Staff |

State and Tag edits include `expectedVersion` from the current Case. Settings edits include their settings version. Set `inactivityDays` to a whole number from 1 to 365 to change the auto-resolution period. New installations use 7 days. Staff can set `aiHandoffMessages` to a map of configured app locale keys and non-empty message strings (up to 2,000 characters each), for example `{"en":"I cannot help with this. A support team member will contact you here.","en-GB":"I cannot answer this question. Our team will be in touch here."}`. Omit the map to preserve existing templates; send `{}` to restore built-in defaults for all locales, or omit a locale from the supplied map to clear just that override. The effective support language selects an exact locale, then its base language, then the configured fallback locale, then built-in Polish or English. Automatic handoff publishes one public `system` message through normal history and change polling, without counting it as an AI answer or resolving the Case. Refetch after 409 before intentionally applying a new edit. Public messages are immutable; corrections are new messages. Customer reads never return Internal notes, pending staff replies, or their Files.

## Use it from another app

A React Native or other independent app can use this API without framework React components, hooks or tRPC. It must sign in as a User of this backend; a token from an unrelated authentication system is not automatically accepted. Use the API origin supplied by the operator, and an HTTPS address reachable from the device.

For a complete standalone plain-fetch example covering login, sending, cursor-based receiving and read acknowledgements, see the framework [standalone client walkthrough](https://github.com/michalkow/m5kdev/blob/main/apps/docs/docs/modules/support/standalone-clients.md). The requests below are sufficient for a custom mobile screen:

1. List `/cases` or create a Case with the JSON above; retain the returned `id`.
2. Send `POST /cases/{id}/messages` with `{ "clientId": "another-saved-uuid", "body": "More details", "source": "react-native" }`.
3. Fetch `/cases/{id}` and render its `messages`, using `publishedBody ?? body`; show a tombstone when `redactedAt` is set. Save its `cursor`.
4. While the screen is active, poll `/cases/{id}/changes?cursor=...` serially. Upsert returned messages by ID, replace Case state, and advance the cursor only after applying the page. Follow `hasMore` until caught up.
5. Stop polling on background/logout/unmount. On app resume or reconnect, catch up from the cursor and refresh `/cases` and `/unread` to discover new admin-initiated Cases. No WebSocket or framework frontend is required.
6. Mark only actually displayed published IDs read as described below. Loading older history must not replace the active change cursor.

The reference client accepts `createSupportReferenceClient(apiUrl, fetch, { source: "react-native" })`; a `source` passed on an individual create/send overrides that default. It is demonstration code with an in-memory token. Store/restore signed sessions and refreshes through the app's secure storage for a mobile release. Browser clients use their real Origin and approved cookie/CORS settings; they cannot set an Origin header themselves.

## Render Markdown messages

Message `body`, `publishedBody`, and viewing-translation `renditions[].text` are Markdown strings, not HTML. AI answers use Markdown and include descriptive public documentation links where supported by the returned guides. This applies to custom web, React Native, iOS, Android and other clients that do not use the framework UI.

Render `publishedBody ?? body` with a safe CommonMark-compatible renderer, preserving paragraphs, line breaks, emphasis, lists, inline/fenced code and `[label](url)` links. Render originals and viewing translations the same way. Keep raw HTML disabled, reject unsafe URL schemes such as `javascript:`, and disable inline images; fetch attachments through the authorised download endpoint. The web widget opens links in a new tab with `rel="noopener noreferrer"`. Native apps should open approved documentation URLs through their platform's link handler.

Display the separate `citations` URL array as source links as well; inline Markdown links do not replace it. Check `redactedAt` before rendering any body, original, viewing translation or cached preview. Display a tombstone for a redacted message. Message formatting requires no additional endpoint or format flag, and plain-text messages remain valid.

For example, the delivered text `Open **Settings**. [Read the guide](https://help.example.com/team)` should show a bold **Settings** label and a clickable guide link, rather than visible Markdown markers. Treat every message and link as untrusted content regardless of `authorKind`.

## Client source

Both Case creation and message sending accept optional `source`: a stable 1–64 character client label, starting with an ASCII letter/digit and using ASCII letters, digits, `.`, `_`, `:` or `-`. Examples are `web`, `react-native`, `ios`, `android` and `partner-app`. The opening message records the creation source; later messages record their own sources, so the same Case can move between devices.

Message history and change results include `source`. Unspecified and historical sources are `unknown`; new server-generated AI replies use `ai`. It is self-reported, not verified platform identity, a permission or an author role. Use the authenticated `authorKind`/`authorUserId` for authorship. Avoid personal data, tokens or device identifiers. Keep the same source on an exact command retry. Redaction clears it; staff Purge clears the label on retained staff replies.

## Reconnect and attachments

`GET /cases` returns `items` and a next-page `cursor`; keep the same filters and follow that cursor to browse the complete Case list.

`GET /cases/{id}` returns a history page, whether older messages exist, and a durable change cursor. Save the cursor, then call `GET /cases/{id}/changes?cursor=...` after reconnect or app resume. Apply changed messages by ID, including redaction tombstones, and replace the returned Case state. Follow `hasMore` until caught up, saving each returned cursor. Hidden staff-note positions do not represent missing public messages.

To acknowledge a viewed history page, send `POST /cases/{id}/read` with `throughSequence` (the highest acceptance sequence on that page) and required `messageIds` (only the published messages you actually displayed, up to 100). Preserve this exact payload if retrying. A higher acceptance sequence alone never marks a held reply read: a translation first published later remains unread until its own ID is acknowledged. Pages accumulate read receipts; viewing an older page cannot undo them. For example:

```json
{"throughSequence": 3, "messageIds": ["first-message-id", "third-message-id"]}
```

The reference client's `markViewed(transcript)` builds this acknowledgement from a displayed `getCase` page.

Kernel Server events are optional hints containing identifiers. They have no replay guarantee; always recover through HTTP. A client may poll the change endpoint without WebSockets or Server events. The framework repository includes `scripts/support-native-reference.mjs`, a plain JavaScript reference for login and operation calls.

For attachments, call `initiateAttachment` (`POST /cases/{id}/uploads`), upload bytes directly to its returned URL with the declared Content-Type, then include its `fileId` in `attachmentIds` when sending a message. The server verifies the actual bytes before publication. The default is five files per message, 10 MiB each: JPEG, PNG, WebP, PDF and text/logs. Obtain each download through the Support API; generic File permissions do not replace Case access. A redaction response reports whether storage cleanup is pending.

## Errors and automation

400 means invalid input or unavailable configuration; 401 means the session is missing, expired, revoked or no longer authorised; 403 means the current operation is forbidden; 404 means the resource is unavailable; 409 means an idempotency/revision conflict or pending cleanup; 429 means a rate limit. Server errors do not expose private transcript content. Preserve drafts and request IDs on transient failures.

A message's `acceptedAt` differs from `publishedAt`. Only a non-null publication timestamp means the customer can read the reply. Staff can retry failed translation or explicitly publish the original; optional previews wait for publication. A support-language change automatically prepares held replies for the current language and invalidates any earlier preview. Wait for the new preview before sending `publish-preview`; a preview is never published automatically. Attachments become available to the customer only after the reply publishes. AI and translation use independent configured limits. Exhaustion preserves human support. Human requests, changed permissions, Close/Restore and changed sources invalidate pending autonomous publication.
