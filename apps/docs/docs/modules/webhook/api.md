---
sidebar_label: API reference
---

# Inbound callback API reference

## Receiver configuration

`new WebhookModule(mountPath?, secrets?)` mounts one Express POST route.
The default prefix is `/webhook`. The second argument maps provider names to
server-side credentials. For example, register
`new WebhookModule("/callbacks", { exports: exportProviderSecret })` and
pass `{ name: "exports" }` as the third argument to the wait.

| Wait option | Credential used to create and receive the delivery |
| --- | --- |
| `{ secret }` | The explicit secret for this row, including when a name is also supplied. |
| `{ name }` | The configured secret for that name. An unknown name returns `BAD_REQUEST` before the provider runs. |
| Omitted | `WEBHOOK_SECRET`. If missing, starting the wait returns `INTERNAL_SERVER_ERROR`. |

## Service methods

| Method | Input | Success value |
| --- | --- | --- |
| `waitForRequest<T>(callback, timeoutSec?, options?)` | Function receiving the issued URL. It returns void or a Promise of void. Timeout is in seconds, default 60. | `ServerResultAsync<T>` containing the posted body. Choose `unknown` and validate external data. |
| `receive({ id, token, payload })` | Callback id, presented token and parsed request body. Used by the HTTP receiver. | A successful Result with no value once delivery is recorded. |
| `completed(id, payload)` | Internal service call with a waiting id and payload. The caller is responsible for trust. | A successful Result with no value. Unknown id returns `NOT_FOUND`, a row already out of waiting returns `CONFLICT`. |

The first recorded outcome wins. If a delivery completes before the service
records a timeout or provider failure, the waiter returns the delivered body.
A later delivery cannot replace it.

## Delivery responses

POST JSON to the issued URL, including its `token` query parameter. A
provider that supports bearer authentication can move that token to an
`Authorization: Bearer …` header. The bearer header takes precedence.

| Outcome | What the caller sees |
| --- | --- |
| First accepted delivery | HTTP 200 with `{ message: "Webhook completed" }`. |
| Missing token, wrong token or unknown callback id | HTTP 401. Check that the full URL or corresponding bearer credential reached the provider. |
| Authenticated delivery after completion or a recorded timeout | HTTP 409. The row has left the waiting state. |
| Provider start throws or rejects while waiting | The waiting service returns `INTERNAL_SERVER_ERROR` and records a callback error. |
| Deadline passes while still waiting | The waiting service returns `GATEWAY_TIMEOUT`. Starting a new wait creates a new URL and calls the provider again. |

[Try a complete delivery](./index.md#request-a-callback)
