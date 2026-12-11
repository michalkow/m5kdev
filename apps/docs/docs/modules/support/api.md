---
sidebar_label: API reference
---

# Support API reference

Use the app's typed `support` router from a framework client. An external
signed-in client can call the HTTP equivalents below under `/api/v1/support`.
For exact request and response schemas, request `GET /api/v1/support/openapi.json`
with the same session. Guest intake has a separate [product-scoped session
and routes](./standalone-clients.md#guest-device-local-support).

## Cases, messages and attachments

Open a Case, keep the returned id and use it to fetch history or send the
next message. Keep the change cursor for reconnects. A read receipt identifies
the latest message actually displayed. [Walk through a client session](./standalone-clients.md#create-and-send)

| tRPC procedure | HTTP equivalent |
| --- | --- |
| `support.createCase` | `POST /cases` |
| `support.listCases` | `GET /cases` |
| `support.getCase` | `GET /cases/:id` |
| `support.sendMessage` | `POST /cases/:id/messages` |
| `support.sync` | `GET /cases/:id/changes` |
| `support.markRead` | `POST /cases/:id/read` |
| `support.initiateAttachment` | `POST /cases/:id/uploads` |
| `support.downloadAttachment` | `POST /cases/:id/download` |
| `support.requestHuman` | `POST /cases/:id/human` |
| `support.rate` | `POST /cases/:id/feedback` |
| `support.getAvailability` | `GET /availability` |
| `support.getUnreadCount` | `GET /unread` |

## Staff and administration

These calls check the role and Case access required by the operation. For a
staff state change, send the current `expectedVersion` and reload the Case on
a conflict. Desk metrics and publication settings have their own permissions.

| tRPC procedure | HTTP equivalent |
| --- | --- |
| `support.updateCase` | `POST /cases/:id/state` |
| `support.getCatalog` | `GET /catalog` |
| `support.saveCatalog` | `POST /catalog` |
| `support.setTags` | `POST /cases/:id/tags` |
| `support.redactMessage` | `POST /cases/:id/redact` |
| `support.getSettings` | `GET /settings` |
| `support.saveSettings` | `POST /settings` |
| `support.setWorkingLocale` | `POST /working-locale` |
| `support.setLanguage` | `POST /cases/:id/language` |
| `support.requestTranslation` | `POST /cases/:id/translate` |
| `support.controlMessage` | `POST /cases/:id/publication` |
| `support.getDocumentation` | `GET /documentation` |
| `support.stageDocumentation` | `POST /documentation` |
| `support.withdrawDocumentation` | `POST /documentation/withdraw` |
| `support.getCaseMetrics` | `GET /cases/:id/metrics` |
| `support.overview` | `GET /overview` |


### Request human help

Call `support.requestHuman({ id })` or `POST /cases/:id/human` with authorized
Case access. The result is the updated Case. When it changes AI handling to
human handling, the same transaction stores one public system confirmation and
leaves the Case open, waiting on support. Concurrent requests and retries for a
human-handled Case return its state without publishing another confirmation.
Disable the customer action when `handling === "human"`; reload or sync messages
to show the confirmation. The notice is not counted as a human response.
