---
sidebar_label: API reference
---

# Server event API reference

[Refresh a screen after a job](./index.md#frontend) by sending an event
from Auth and invalidating the affected query on the client.

## Audience methods

| Method | Audience fields in addition to the event | Return |
| --- | --- | --- |
| `userEmit(input)` | `userId` and nullable `organizationId` | Void. |
| `batchUserEmit(input)` | `userIds` array and nullable `organizationId` | Void. |
| `organizationEmit(input)` | `organizationId` for the member lookup | Promise of void. |
| `emitServerEvent(input)` | `userId` and nullable `organizationId`. A supplied organization selects its members. A null value selects the user. | Void. |

## Event fields {#shared-contract}

Import from `@m5kdev/commons/modules/base/server-event.schema`:

- `SERVER_EVENT_SUBSCRIBE_PATH` — `"/events"`
- `serverEventEnvelopeSchema` / `ServerEventEnvelope`

Envelope fields:

| Field | Meaning |
| --- | --- |
| `resource` | App-defined string (for example `"workflow"`). Handlers key on this. |
| `id` | Resource id (or a stable job name when that is the signal). |
| `change` | `"created"` \| `"updated"` \| `"deleted"` |
| `organizationId` | Tag for the client, **not** the bus audience. `null` always delivers. A set id delivers only when it matches `session.activeOrganizationId`. |
| `snapshot` | Optional opaque payload. The bus does not enforce Grants on it. |

## Browser client

`ServerEventProvider` accepts a `handlers` map keyed by resource and an
optional `onReconnect(queryClient)`. Each handler receives
`(event, queryClient)`. `useServerEventHandler({ resource, handler })`
registers a listener for the lifetime of a mounted component.

The credentialed `GET /events` stream requires Auth. Reconnects have no replay.
[Configure proxies and shared Redis](./index.md#subscribe-route)
