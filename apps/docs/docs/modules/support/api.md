---
sidebar_label: API reference
---

# Support API reference

Use the app's typed `support` router from a framework client. An external
signed-in client can call the HTTP equivalents below under `/api/v1/support`.
For exact request and response schemas, request `GET /api/v1/support/openapi.json`
with the same session. Guest intake has a separate [product-scoped session
and routes](./standalone-clients.md#guest-device-local-support).

For tRPC, include the Case `id` in the input wherever the route shows
`:id`. HTTP clients put it in the path. Use a new `clientId` for each
create or send command and reuse it when retrying that same command.
[Handle conflicts and upload failures](./standalone-clients.md#other-operations-and-errors)

## Assistant instructions

Set `models.assistant.instructions` in `new SupportModule(...)` on the server.
It affects only the built-in documentation assistant.
[Configure the assistant](./assistant.md#optional-automation)

| Value | System instructions |
| --- | --- |
| Omitted | Use the built-in prompt unchanged. |
| `string` | Append the text as a separate paragraph after the built-in prompt. |
| `{ override: string }` | Use only the supplied text. [Override example](./assistant.md#assistant-instructions) |

The module rejects empty or whitespace-only instructions at startup in either mode.
Custom text counts toward `maxInputCharacters`. Support records the mode and a
hash of that text in the answer's prompt version, keeping the instructions out
of the Case history.

## Web widget {#widget-trigger}

[`SupportWidget`](./index.md#widget-trigger) renders a floating button and a
conversation panel. All props are optional.

| Prop | Behavior |
| --- | --- |
| `source` | Identifies the client that opens a Case. Defaults to `"web"`. |
| `hidden` | Defaults to `false`. Set to `true` to hide the widget and pause its queries while keeping drafts. |
| `trigger` | `"icon-text"` (default), `"icon"`, or a function receiving `{ isOpen: boolean, unreadCount: number, ariaLabel: string }` and returning one React element. |

A custom button must support the HeroUI popover trigger context, as HeroUI
`Button` does. The translated `ariaLabel` includes the count when there are
unread messages. The callback replaces the built-in badge as well as the button.

## Cases, messages and attachments

Open a Case, keep the returned id and use it to fetch history or send the
next message. Keep the change cursor for reconnects. A read receipt identifies
the latest message actually displayed. [Walk through a client session](./standalone-clients.md#create-and-send)

| tRPC procedure | HTTP equivalent | Input and result |
| --- | --- | --- |
| `support.createCase` | `POST /cases` | `{ clientId, body, subject?, source?, uiLocale?, experienceId? }`. Returns the new Case, including its `id`. |
| `support.listCases` | `GET /cases` | Optional `cursor`, `limit` (default 30), `search` and filters. Returns `{ items, cursor }`. A null cursor ends the list. |
| `support.getCase` | `GET /cases/:id` | `{ id, beforeSequence?, limit? }`. Returns `{ case, messages, feedback, hasOlder, cursor }`. |
| `support.sendMessage` | `POST /cases/:id/messages` | `{ id, clientId, body, attachmentIds?, source?, locale? }`. Returns the message. An empty body requires an attachment. |
| `support.sync` | `GET /cases/:id/changes` | `{ id, cursor?, limit? }`. Returns `{ case, messages, changes, cursor, hasMore }`. Keep the new cursor. |
| `support.markRead` | `POST /cases/:id/read` | `{ id, throughSequence, messageIds }` for up to 100 displayed messages. Returns `{ sequence }`. |
| `support.initiateAttachment` | `POST /cases/:id/uploads` | `{ id, originalName, contentType, sizeBytes }`. PUT the bytes to the returned `url` and keep `fileId` for the message. |
| `support.downloadAttachment` | `POST /cases/:id/download` | `{ id, fileId }`. Returns `{ url, expiresAt }` for this attachment. |
| `support.requestHuman` | `POST /cases/:id/human` | `{ id }`. Returns the updated Case. [Handoff confirmation](#request-human-help) |
| `support.rate` | `POST /cases/:id/feedback` | `{ id, cycle, score }` using the current feedback cycle and −1, 0 or 1. Returns `{ cycle, score }`. |
| `support.getAvailability` | `GET /availability` | `{}`. Returns opening hours, `openNow`, reply expectations, languages and feedback availability. |
| `support.getUnreadCount` | `GET /unread` | `{}`. Returns `{ count }`. |

Page sizes range from 1 to 100. History and sync default to 50.
Use `beforeSequence` for older messages and the change cursor for
[updates after reconnecting](./standalone-clients.md#receive-reconnect-and-render).
List filters include `experienceId`, `product`, `status`, `waitingOn`,
`priority`, `assignedUserId`, `tagId` and `active`.

### Request human help

Call `support.requestHuman({ id })` or `POST /cases/:id/human` with authorized
Case access. The result is the updated Case. When it changes AI handling to
human handling, the same transaction stores one public system confirmation and
leaves the Case open, waiting on support. Concurrent requests and retries for a
human-handled Case return its state without publishing another confirmation.
Disable the customer action when `handling === "human"`; reload or sync messages
to show the confirmation. The notice is not counted as a human response.

## Staff and administration

These calls check the role and Case access required by the operation. For a
staff state change, send the current `expectedVersion` and reload the Case on
a conflict. Desk metrics and publication settings have their own permissions.
Staff can set `visibility: "internal"` on `sendMessage` for a private note.
Visibility defaults to `"public"` and `preview` defaults to `false`.
For a public staff reply, `preview: true` holds the text and attachments until
staff choose `publish-preview` or `send-original`. When translation is off or
the languages match, the original text is ready for review immediately.
A preview of a private note or a requester message returns `FORBIDDEN`.
An administrator replying to their own Case as the requester also gets
`FORBIDDEN`. An attachment-only preview returns `BAD_REQUEST`. Add message
text or omit `preview` to send the attachments directly.

| tRPC procedure | HTTP equivalent | Input and result |
| --- | --- | --- |
| `support.updateCase` | `POST /cases/:id/state` | `{ id, expectedVersion }` plus changed `status`, `waitingOn`, `priority`, `assignedUserId`, `snoozedUntil` or `handling`. Returns the updated Case. |
| `support.getCatalog` | `GET /catalog` | `{}`. Returns `{ tags, replies }`. |
| `support.saveCatalog` | `POST /catalog` | `{ kind, name, id?, body?, remove? }` for a `tag` or `reply`. Returns the refreshed catalog. |
| `support.setTags` | `POST /cases/:id/tags` | `{ id, expectedVersion, tagIds }` with up to 30 tag ids. Returns the updated Case. |
| `support.redactMessage` | `POST /cases/:id/redact` | `{ id, messageId, reason }`. Returns `{ id, cleanupPending }`. |
| `support.getSettings` | `GET /settings` | `{}`. Returns desk settings, `version`, `locales` and `workingLocale`. |
| `support.saveSettings` | `POST /settings` | Supply `expectedVersion` and settings including `nativeLocales`, `fallbackLocale`, `translation` and `ai`. Returns the saved settings. |
| `support.setWorkingLocale` | `POST /working-locale` | `{ locale }`. Returns the selected staff locale. |
| `support.setLanguage` | `POST /cases/:id/language` | `{ id, locale }`. Pass `null` to clear the override. Returns the updated Case. |
| `support.requestTranslation` | `POST /cases/:id/translate` | `{ id, messageId, locale }`. Returns the work item’s `{ id, state }`. |
| `support.controlMessage` | `POST /cases/:id/publication` | `{ id, messageId, action }` with `retry`, `send-original` or `publish-preview`. Returns the message. |
| `support.getDocumentation` | `GET /documentation` | `{}`. Returns documentation versions with their publication states. |
| `support.stageDocumentation` | `POST /documentation` | `{ manifest }`. Returns the updated version list. |
| `support.withdrawDocumentation` | `POST /documentation/withdraw` | `{ version }`. Returns the updated version list. |
| `support.getCaseMetrics` | `GET /cases/:id/metrics` | `{ id }`. Returns response and handoff times in milliseconds, plus Case activity. |
| `support.overview` | `GET /overview` | `{ since? }`. Returns desk metrics with the time range, sample size and a `partial` flag. |

[Back to the guide](./index.md)
