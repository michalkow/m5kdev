# @m5kdev/web-ui

Build shared web screens with HeroUI, Tailwind and m5kdev’s React hooks.
Mount the app shell once, then add the route components for your features.

| Task | Guide |
| --- | --- |
| Connect the router and providers | [App shell](../../apps/docs/docs/modules/app/index.md) |
| Add sign-in and organization screens | [Auth routes](../../apps/docs/docs/modules/auth/index.md) |
| Keep table filters in the URL | [Tables](../../apps/docs/docs/modules/table/index.md) |
| Choose between a shared React hook and a browser component | [Package reference](../../apps/docs/docs/packages/index.md) |

Use the exported subpaths for feature components and hooks. Browser-specific
adapters such as `useNuqsTable` live in Web UI. Platform-neutral hooks used
by web and Expo live in `@m5kdev/frontend`.

From the framework root, run `pnpm --filter @m5kdev/web-ui check-types`
or `pnpm --filter @m5kdev/web-ui lint`.
