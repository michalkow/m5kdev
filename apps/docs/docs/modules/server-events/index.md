---
sidebar_label: Server events
---

# Refresh a screen after a background job

When a job finishes, send a small event and let the web client refetch the affected query. Auth supplies the audience and the Kernel serves the event stream.

## Emit when the work finishes

From the service doing the work, send the resource name, id and change:

```ts
this.service.auth.userEmit({
  userId: payload.userId,
  resource: "workflow",
  id: jobName,
  change: "updated",
  organizationId: null,
});
```

Use `userEmit` for one user, `batchUserEmit` for a collection of user ids and
`organizationEmit` for active members. `emitServerEvent` selects the audience
from the organization id. The methods return immediately. A regular mutation
can update its own screen from its response.

## Listen in the browser {#frontend}

Mount `ServerEventProvider` inside the Auth and tRPC providers. Register a
handler for the same `resource` used by the job. Refetch on reconnect too,
because missed events have no replay.

```tsx
import { ServerEventProvider } from "@m5kdev/frontend/modules/app/components/ServerEventProvider";

<AuthProvider>
  <AppTrpcQueryProvider>
    <ServerEventProvider
      handlers={{
        workflow: (_event, queryClient) => {
          void queryClient.invalidateQueries(trpc.workflow.list.queryFilter());
        },
      }}
      onReconnect={(queryClient) => {
        void queryClient.invalidateQueries(trpc.workflow.list.queryFilter());
      }}
    >
      {children}
    </ServerEventProvider>
  </AppTrpcQueryProvider>
</AuthProvider>
```

A route can register a temporary listener using `useServerEventHandler`.
The browser sends the session cookie to `GET /events`. Expo screens can
refetch their queries when the screen becomes active.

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

Kernel `emit` / `batchEmit` publish untyped JSON to UserIds. Auth
safe-parses the Shared envelope before forwarding. The client safe-parses and
ignores garbage. There is no replay: a reconnect must invalidate.

## Connect the stream through a proxy {#subscribe-route}

When Auth middleware exists, the Kernel mounts:

```http
GET /events
```

Cookie session, Auth middleware, `401` if unauthenticated. After Kernel
`close()`, attach returns `503`. Signal shutdown ends SSE streams first, then
HTTP. CORS already sends `credentials: true`. The response sets
`text/event-stream`, `Cache-Control: no-cache, no-transform`, and
`X-Accel-Buffering: no`, plus a 15s comment keepalive.

Do not mount a competing `GET /events` on a module `express` hook: Express
registers module routes first, so that handler would win.

Apps that omit Auth never get the route.

## Connect workers and multiple servers {#redis}

If Redis exists, the bus uses pub/sub (`m5kdev:server-event:<userId>`). Without
Redis it is in-process only. Worker processes and multiple HTTP instances that
emit must share Redis (same split-brain rule as Workflow). Missed events are
not replayed; recover with `onReconnect` invalidation.
