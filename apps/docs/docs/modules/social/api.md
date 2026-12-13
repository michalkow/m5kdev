---
sidebar_label: API reference
---

# Social publishing API reference

Use the injected `social` service after the user has linked a provider.
[Publish a post](./index.md#publish-a-post)

| Method | Input | Success value |
| --- | --- | --- |
| `getProvider(id)` | Registered provider id. | Adapter or `null`. |
| `postToProvider(id, input, { actor })` | User actor, post `text`, and `visibility` of `PUBLIC` or `CONNECTIONS`. Optional `media` entries carry `s3Path` and can specify `mediaType`, `title` and `description`. | Result with provider fields `shareUrn?` and `rawResponse?`. |

The publishing operation is a server service. An app exposing it through
tRPC can use the package's `socialPostInputSchema`, which defaults visibility
to `PUBLIC` and accepts up to four media entries.

The LinkedIn adapter accepts a single media asset. Its media type may be
`image`, `video` or `document`. Choose the most recent matching Connection
by linking the desired account before publishing. An unknown provider returns
`BAD_REQUEST`. A missing Connection returns `NOT_FOUND`. A refresh failure
returns `INTERNAL_SERVER_ERROR`.
