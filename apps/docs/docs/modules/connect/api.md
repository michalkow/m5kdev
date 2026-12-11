---
sidebar_label: API reference
---

# Connection API reference

[Link a Google Drive account](./index.md#link-google-drive) before calling
the provider on a user's behalf. The default router is `connect`.

## Account procedures

| Procedure        | Auth                    | Description                                            |
| ---------------- | ----------------------- | ------------------------------------------------------ |
| `connect.list`   | Required                | Pass `{}` or filter by `providers: string[]` or `inactive: true` (revoked only). Returns an array of connections with both tokens omitted. |
| `connect.delete` | Required + delete grant | Pass `{ id }` to remove a connection. Returns `{ id }`.                              |

## Browser routes

All three require a user session. Keep the same session through consent.

| Route | Request | Response |
| --- | --- | --- |
| `GET /connect/:provider/start` | Optional `redirect` query parameter. | Redirect to the provider consent URL. |
| `POST /connect/:provider/start` | JSON `{ redirect? }`. The path selects the provider. | `{ url, outcome }` for the browser to navigate to. |
| `GET /connect/:provider/callback` | Provider state with an authorization code or error. | Redirect to the resolved return destination. |

Invalid start input returns 400. A missing session returns 401. For an
expired state, [start the flow again](./index.md#state-lifetime-and-service-consumers).

## Service methods

`getProvider(id)` returns the configured adapter or `null`.
`startAuth(input, context)` and `handleCallback(input, context)` use a trusted
`ConnectFlowContext` and return a navigation Result. The outcome is
`authorized`, `connected` or `failed`.

`refreshToken(connectionId)` returns a Result with the updated Connection,
including server-side credentials. Authorize the connection before calling it.
A missing row returns `NOT_FOUND`. If the provider supplied no refresh token,
the service returns `BAD_REQUEST` and the user may need to reconnect.
