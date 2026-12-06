---
sidebar_position: 11
title: Guest Support API
---

External applications can offer private support without creating a local User
account when their operator has enabled a guest product. Use the configured API
origin and `/api/v1/support/guest/{product}`, replacing `{product}` with the product
key supplied by the operator. Signed-in support remains available through the
[Support API](support-api.md).

## Start and retain a device-local history

1. Send `POST /sessions` with JSON `email` and optional `name`, `externalId`, and
   `uiLocale`. Supply the customer's contact information, never staff credentials.
2. Save the returned `token` and `expiresAt` in storage private to this app and
   the current local account. Native clients should use secure storage. Do not
   put the token in URLs, logs, analytics or screenshots.
3. Send `Authorization: Bearer <token>` on every customer operation below. Browser
   clients must use an origin configured by the operator. Native clients may omit
   the Origin header.
4. Reuse the saved token when the person returns on that browser or app
   installation. Stop synchronization and clear active conversation state on
   logout or account changes; never show one local account another's history.

Email, name and external IDs are **unverified contact information**. Supplying the
same email on another device creates separate history and cannot restore access
to an existing conversation. History does not synchronize between web and mobile.
A lost or expired token requires starting a new history. Never retry session
creation in an automatic loop.

## Ask and follow a request

Send `POST /cases` with a unique `clientId`, `body`, and optional `subject`,
`uiLocale`, and `source`. No subject is required. Identity and product context are
bound by the session; do not send `userId` or `experienceId`.

Keep the returned case `id`. Send replies to `POST /cases/{id}/messages` with a new
`clientId`, `body`, optional `source`, `locale`, and `attachmentIds`. Retry a failed
command with exactly the same ID and payload. Changed content under the same ID
returns `409`. Guest clients cannot send private notes or publication previews.

All paths below are relative to the product base. Responses use JSON and ISO date
strings. `GET /openapi.json` describes the complete guest contract.

| Operation | Purpose |
| --- | --- |
| `GET /cases`, `GET /cases/{id}` | List personal cases and read bounded history |
| `GET /cases/{id}/changes` | Recover messages, redactions and state changes |
| `GET /unread`, `POST /cases/{id}/read` | Show unread counts and acknowledge viewed messages |
| `POST /cases/{id}/human` | Ask a person to take over |
| `POST /cases/{id}/uploads`, `POST /cases/{id}/download` | Reserve uploads and obtain authorized downloads |
| `POST /cases/{id}/translate` | Request a viewing translation when enabled |
| `POST /cases/{id}/feedback` | Rate a genuine resolved exchange |
| `GET /availability` | Read human hours, languages and response expectations |

List and history requests accept `limit` and their returned paging cursor or
`beforeSequence`. After reading a case, retain its change `cursor`; pass it to
`/cases/{id}/changes` and follow `hasMore` serially until caught up. Apply messages by ID and
advance the cursor only after applying the response. Render `publishedBody ?? body`
and a tombstone for `redactedAt`. Include public System messages explaining
human handoff. Private notes and unpublished replies are excluded.

Poll serially only while the support screen is active. Stop on background, hidden
browser tabs, unmount and logout. Guest clients use HTTP synchronization; they do
not subscribe to authenticated User server events. Send only displayed
`messageIds` and their `throughSequence` to `/cases/{id}/read`, up to 100 message IDs.

Reserve attachments with `originalName`, `contentType` and `sizeBytes`. PUT bytes to
the returned upload `url`, then include its `fileId` in the reply. Default limits
are five attachments per message and 10 MiB per file; the operator may configure
limits. JPEG, PNG, WebP, PDF and UTF-8 text/log files are supported. Actual bytes
are checked before publication. Download through the API so case privacy,
publication and redaction are rechecked.

Send `POST /cases/{id}/human` with an empty object to request a person. Send
`POST /cases/{id}/feedback` with
`cycle` and `score` (`-1`, `0` or `1`) only when the transcript's feedback is
eligible. Staff assignment, settings, redaction, documentation management and
state/language controls are not guest operations.

## FAQ

### Why did access return 401?

The token is missing, invalid, expired or belongs to another product. Keep any
unsent draft and explain that a new history is needed. Never attempt email-based
recovery or repeatedly create sessions. Starting a new history does not restore
old conversations. Once access expires, new public replies and automation stop
for that history, while staff retain authorized access to its existing records.
Start a new history and send a new request if further help is needed.

### Why did access return 403 or 404?

The origin or operation may be forbidden, the case belongs to another requester,
or the requested content is unavailable. A file may also have been redacted or
not yet published. Do not change product or case IDs to bypass the denial.

### What does 429 mean?

The shared intake or guest request allowance has been reached. Wait before an
explicit retry; do not rotate tokens or identities. Automation has separate shared
operating limits and hands requests to human support when unavailable.

### What if sending or uploading fails?

Keep the draft, original command ID and files that already uploaded. Retry the
same command after a transient failure; inspect history before sending a second
copy. A `400` means invalid input, while `409` means an idempotency or version
conflict that requires refetching and an intentional correction.
