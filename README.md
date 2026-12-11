# m5kdev

A TypeScript framework for building web and Expo apps with a shared tRPC API,
PostgreSQL, authentication and organization-scoped data.

**[Create an app](apps/docs/docs/guides/getting-started.md)** to run the
starter locally. Browse the [module reference](apps/docs/docs/modules/index.md)
to add a capability, the [package reference](apps/docs/docs/packages/index.md)
to find an import, or the [upgrade guides](apps/docs/docs/upgrades.md) to
maintain an existing app.

## Work on the framework

Use Node.js 24 or newer and pnpm. From the repository root:

```sh
pnpm install
pnpm docs:dev
```

Read the framework docs at `http://localhost:3000`. Edit pages in
`apps/docs/docs/` and run `pnpm docs:build` to check the static site. Start
public API changes with a usage example. [Writing module docs](apps/docs/docs/guides/module-documentation.md)

| Directory | Contents |
| --- | --- |
| `packages/` | The Kernel, Core and Optional Backend Modules, shared contracts, client packages and project generator |
| `apps/starter/` | The reference app used to generate new projects |
| `apps/starter/docs/` | Public product help for people using the starter. Run `pnpm starter:docs:dev` to read it on port 3001. |
| `docs/adr/` | Architecture decisions and the reasons behind them |

Run `pnpm build`, `pnpm lint` and `pnpm check-types` from the root. To work
on one package, use a filter such as `pnpm exec turbo build --filter=@m5kdev/backend`.
See [AGENTS.md](AGENTS.md) for repository conventions.

[GPL-3.0-only](LICENSE)
