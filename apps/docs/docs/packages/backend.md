# @m5kdev/backend

Compose your Express server in `apps/server/src/app.ts`. The Kernel connects PostgreSQL, resolves module dependencies and builds the typed router used by clients.

## Register a module

For example, to add tags to a server that already uses Email and Auth, add
`TagModule` to its module array. Here `config` and `templates` are the app's
existing Kernel configuration and email template registry.

```ts
import { createBackendApp } from "@m5kdev/backend/app";
import { AuthModule } from "@m5kdev/backend/modules/auth/auth.module";
import { EmailModule } from "@m5kdev/backend/modules/email/email.module";
import { TagModule } from "@m5kdev/backend/modules/tag/tag.module";

export const builtBackendApp = createBackendApp(config, [
  new EmailModule(templates),
  new AuthModule(),
  new TagModule(),
]);

export type AppRouter = typeof builtBackendApp.trpc.router;
```

Export the module's tables from the app schema, generate the app migration and
apply it locally. A signed-in client can now call the [Tag procedures](../modules/tag/index.md).
Other modules follow the same registration pattern. Look up their required
dependencies and configuration in the [module reference](../modules/index.md).

## Extend the server

| Need | Entry point |
| --- | --- |
| Add repositories, services and router fragments | [BaseModule](../modules/base/index.md) |
| Mount an HTTP endpoint | A module's `express` hook. The Kernel configures JSON and CORS and owns listen and shutdown. |
| Run a queue or schedule | [WorkflowModule](../modules/workflow/index.md) |
| Publish an update to connected clients | [Server events](../modules/server-events/index.md) |
| Select product branding by domain | [App experiences](../modules/app/index.md#experiences) |

## Telemetry

OpenTelemetry tracing and correlated Pino logging are opt-in via
`import "./instrumentation"` first in the server entry and `OTEL_*` environment
variables. Initialize optional PostHog after OTel, then flush both clients in
Kernel `onShutdown`. See
[Telemetry migration](/guides/telemetry-migration),
[PostHog error tracking](/guides/v0.45.0-posthog-error-tracking-migration), and
[Kernel Express HTTP shell](/guides/v0.33.0-kernel-express-http-shell-migration).
