# @m5kdev/backend

Compose a TypeScript server from Express, tRPC, Drizzle on PostgreSQL and
the Core Modules your app uses. Import the Kernel from `@m5kdev/backend/app`
and add module instances to `createBackendApp(config, modules)`.

- [Register a module](../../apps/docs/docs/packages/backend.md) and export the app’s router type.
- [Build a module](../../apps/docs/docs/modules/base/index.md) with its own repository, service and permissions.
- [Browse the module API](../../apps/docs/docs/modules/index.md) for Auth, Billing, File, Workflow and the other capabilities.
- [Find an upgrade guide](../../apps/docs/docs/upgrades.md) for an existing app.

Use `@m5kdev/backend/base/*` for Kernel infrastructure and
`@m5kdev/backend/modules/<id>/*` for Core Modules. Clay, Docx, PDF, Social and
Video each have their own `@m5kdev/module-*` package.

From the framework root, run `pnpm --filter @m5kdev/backend check-types`,
`pnpm --filter @m5kdev/backend lint` or `pnpm --filter @m5kdev/backend test`.
