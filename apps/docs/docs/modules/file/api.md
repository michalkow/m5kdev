---
sidebar_label: API reference
---

# File API reference

Use the `file.user` router for a signed-in user's personal inventory. Use
`file` for organization files and supply the organization id through your
organization-scoped client. Both routers expose the same seven procedures.
For a complete upload, follow [Upload and open a file](./flow.md).

## Client procedures

In this table, a **locator** is either `{ fileId }` or `{ bucket, key }`.
Save the id with your application record. A URL expires and a display name can change.

| Procedure | Input | Success value |
| --- | --- | --- |
| `initiate` mutation | Required `originalName` and `contentType`. Optional `sizeBytes`, `pathHint`, `metadata`, `bucket`. | `{ fileId, bucket, key, url }`. PUT the bytes to `url` with the same content type. |
| `finalize` mutation | Locator and optional `etag`. | No value. Confirms the object exists and marks the row uploaded. Calling again on an uploaded file succeeds. |
| `get` query | Locator. | One uploaded File row, including its id, name, content type and status. |
| `getDownloadUrl` query | Locator. | `{ url, expiresAt }`. The download URL has a five-minute lifetime. |
| `list` query | Optional [list query](../../guides/list-query-and-match-query.md). | `{ rows, total }` for the caller’s visible uploaded files. |
| `update` mutation | Locator and optional `originalName` or `metadata`. Pass `null` to clear metadata. | Updated File row. |
| `delete` mutation | Locator. | `{ id }`. The file disappears from inventory. Storage cleanup depends on [purge configuration](./backend.md#delete-and-purge). |

## React and Expo helpers

| Helper | Input | Result |
| --- | --- | --- |
| `useS3Upload({ scope? })` | `"organization"` (default) or `"user"`. Pass a browser Blob/File or native `{ uri, name?, type?, size? }` to `upload`. | `upload(file)` resolves to the File id. Read `progress`, `fileId`, `error` and `status` (`idle`, `uploading`, `success`, `error`). `reset()` clears the hook state. |
| `useFileDownloadUrl({ scope? })` | Same scope choices. Pass a locator to the returned `getUrl` function. | `getUrl(locator)` resolves to `{ url, expiresAt }` for a cookieless client. |
| `fileCookieDownloadUrl(serverUrl, fileId)` | API origin and File id. | URL to the default authenticated download route for a browser link. |

[Use the helpers in a component](./frontend.md)

## Server and HTTP access

| Call | Input | Success value |
| --- | --- | --- |
| `file.putObject(input)` | A Node `Buffer` in `body`, `contentType`, `originalName` and owner ids. Optional metadata, size, path hint and bucket. | Uploaded File row. |
| `file.getObject(locator)` | File id or bucket and key. Authorize the caller in the consuming service before reading. | `{ fileId, body, contentType?, etag? }`, with the bytes in a Node `Buffer`. |
| `GET /files/:id` | Authenticated request with a File id. Set the `downloadPath` constructor option to change the prefix. | HTTP 302 to the download URL. |

An unsupported upload content type or a requested bucket outside the allowlist
returns `BAD_REQUEST`. If finalization reports that the object is missing,
the row is marked failed. Check the PUT response, then initiate a fresh upload. An unknown or deleted file returns
`NOT_FOUND` on lookup. A sealed Support attachment must be opened through
its Case. [Storage and permissions](./backend.md)

[Back to the guide](./index.md)
