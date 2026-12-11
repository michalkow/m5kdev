# AGENTS.md

## About the Project

**{{APP_NAME}}** is an app scaffolded for the m5kdev stack.

{{APP_DESCRIPTION}}

## Project North Star

Before planning a user-facing change, read root `PROJECT.md` when it exists
and identify the outcome the change serves. It owns the product's goals,
intended function and experience, and functional priorities; it describes why
the project exists rather than its architecture or implementation.

Prefer the simplest interaction that achieves the outcome. Justify additional
controls, screens, and steps through a concrete user need. Flag conflicts with
the project's goals or trade-offs before making changes.

Verify the complete user journey reaches its intended outcome. When
responsiveness matters, measure the path the user waits for, including the
work that contributes to that wait. Report any journey or timing checks that
could not be executed rather than assuming they passed.

The North Star provides context, not authorization for unrelated work or
Production operations. If it is absent, continue with the task's stated goals;
do not invent a North Star or require a new file.

## Repository Structure

- `apps/landing` holds the public one-page site and its Fly adapter.
- `apps/docs` holds public product help; hosting is configured when scaffolding.
// m5k:server:start
- `apps/shared` holds shared Zod schemas, constants, and the product Deploy home.
- `apps/server` holds the backend composition root, modules, auth wiring, and database scripts.
- `apps/email` holds email templates used by auth flows and local email delivery.
// m5k:server:end
// m5k:webapp:start
- `apps/webapp` holds the React app shell, routes, providers, and the `posts` feature.
// m5k:webapp:end
// m5k:expo:start
- `apps/expo` holds the Expo (React Native) client.
// m5k:expo:end
// m5k:test-harness:start
- `apps/e2e` holds Playwright end-to-end tests.
// m5k:test-harness:end

## Working with m5kdev

When stack behavior is unclear or a problem appears to come from m5kdev,
inspect its source for this app's installed version. Prefer an accessible local
checkout (for example, `/Users/michalkow/Projects/m5kdev` on the maintainer's
machine); that example path is optional, not a required location. Otherwise use
https://github.com/michalkow/m5kdev, selecting the corresponding release rather
than assuming the default branch matches this app.

If the task needs an upstream fix and access permits, work in that checkout
and submit an upstream PR, following its own instructions and checks. Keep the
app's integration compatible with its installed release until the fix is available.

## Framework upgrades

Before upgrading m5kdev, run the exact target release's `doctor` and read
`docs/agents/upgrades.md`. Update runs automatic preflight; applying template
changes alone does not establish a working upgrade. Complete the applicable
guide steps, then run `doctor --full` and verify the affected paths explicitly.
Report **Verified**, **Configured but untested**, or **Blocked** with scoped
evidence and next steps; distinguish configured files from actual execution.

## Hosted service usage

Preserve shared service allowances and live application availability when using
Neon, Backblaze B2, PostHog, model APIs or other metered services, including through
tests, scripts, CI and background workers.

- Before hosted work, identify the actual account, project, environment, tier,
  remaining quota and reset period. Check which operations consume compute,
  transfer, storage, API calls, events or executions, and whether exhaustion causes
  suspension, throttling, lost ingestion or extra charges. Read-only requests and
  server-side copies can consume quota; billing alerts are not enforced caps.
- Estimate the whole run, including verification, retries and parallel workers,
  against one shared task budget. Leave headroom for live traffic, other work and
  delayed usage reporting. Record the target, expected units and stop condition.
  Use lightweight usage metadata when headroom is unknown. Routine small bounded
  operations can proceed; obtain an explicit usage budget before a run that could
  materially deplete the allowance or disrupt service.
- Run iterative tests locally with synthetic data and verify connection
  destinations before opening them, including options that can override a local
  host. Keep production telemetry, session recordings and other metered
  integrations off during tests unless explicitly under test on a bounded target.
- Pass local checks before the smallest necessary hosted verification. Preserve
  manifests, versions, checksums and successful stages; resume missing or changed
  work. Repeat a full download, upload, export or scan only when changed inputs or
  an unresolved verification requirement justify it and the budget covers it.
- Bound query time ranges and scanned data as well as returned rows; LIMIT alone
  may not bound consumption. Give polling and workers explicit lifetimes, close
  pools and stop owned workers after verification so they do not keep compute awake.
- Stop hosted attempts on quota or billing errors, record the blocker once and
  continue independent local work. Retry transient failures only with a small
  bounded policy; diagnose repeated failures before another attempt.
- Preserve existing caps. Raising limits, upgrading tiers or switching accounts
  or projects to bypass exhaustion requires explicit user instruction. A new cap
  that could suspend Production is an availability change requiring authorization.
- Report measured or estimated usage, reused work and remaining headroom, with
  metering delays stated. Distinguish provider-enforced protections from agent
  instructions.

## Production operations

Deploying the Production app requires explicit user instruction for that
operation. A request to implement a feature, fix a bug,
or open a PR does not grant that authority.
// m5k:server:start
Migrating the Production database also requires explicit user instruction.
// m5k:env-canary:start
This also applies to Canary operations that migrate or otherwise change the
Production database.
// m5k:env-canary:end
// m5k:server:end

// m5k:server:start
## Modules and layers

`posts` is the reference module. Mirror its layout when adding a feature:

- `apps/shared/src/modules/posts/`
- `apps/server/src/modules/posts/`
// m5k:webapp:start
- `apps/webapp/src/modules/posts/`
// m5k:webapp:end

- The Drizzle table is the source of truth; DTO Zod schemas derive from it. Repositories own persistence; services own business rules and orchestration; transports attach input/auth/response wiring and delegate to services; jobs call services.
- Compose modules explicitly with `createBackendApp(config, [modules])` in `apps/server/src/app.ts`. Import Kernel infrastructure from `@m5kdev/backend/base/*`; Base is not a module to register. Optional Backend Modules (`@m5kdev/module-*`) are added only when needed.
- Services declare explicit repository/service dependency maps with `BaseService` or `BasePermissionService`. Keep Grant checks in services; action names match grants (`read`, `write`, `delete`, `publish`).
- Use `ServerResult` / `ServerResultAsync` and neverthrow consistently; unwrap transport results with `handleTRPCResult`.
- Clients infer server types from `AppRouter` (`inferRouterOutputs`); shared contracts do not mirror server row/output types.
- Roles live in `apps/shared/src/modules/app/` and pass through `createBackendApp` metadata and the frontend config provider. Extend module grants when adding roles.

## Database migrations

Generate migrations with `drizzle:generate` and apply them to the local or
Development database with `drizzle:migrate` without asking for confirmation.
Use the app's scripts, for example `pnpm --filter ./apps/server drizzle:generate`.
Never hand-write or edit migration SQL, journal entries, or snapshots; never use
`generate --custom`. Stop and ask if drizzle-kit prompts about a rename.
Read `docs/agents/database-migrations.md` before changing a table or migration
history: it covers frozen migrations, Production compatibility, and expand/contract.

Runtime uses PostgreSQL through PgBouncer (`DATABASE_URL`); migrations and
initialization require `DATABASE_DIRECT_URL`. Keep app, Mastra, and vector
schemas separately owned. Database commands live in server `db.ts`, without
booting the HTTP app. First-time setup: install dependencies, start the local
PostgreSQL/PgBouncer stack and provision pgvector, then migrate, seed, and run
`pnpm dev`. Local auth emails appear in `apps/server/.emails`; demo login is
`admin@{{APP_SLUG}}.local` / `password1234`.

A disposable Development database that drifted may be rebuilt with
`drizzle:rebuild` followed by `drizzle:seed`, after declaring it disposable with
`DATABASE_DISPOSABLE=true`. Permission to generate/apply migrations does not
authorize destructive resets of data that has not been declared disposable.

## Deployment environments

Development (`main`) and Production (`production`) deploy from GitHub Actions
on merge. Feature PRs target `main` only; read `APP_ENV`, never `NODE_ENV`, to
decide environment-specific behavior. Production migrations run through the
deploy workflow, with the explicit user instruction required above.
Read `docs/agents/environments.md` before changing configuration, jobs, or
deploy files; human setup is in `docs/deployment.md`.
// m5k:server:end

// m5k:webapp:start
## Frontend

Use React 19, HeroUI v3, Tailwind CSS v4, react-router v7, `nuqs`, TanStack Query
over tRPC, and i18next. Keep `NuqsAdapter` + `BrowserRouter` + `Providers` as the
app shell; compose global providers only in `Providers.tsx` (HeroUI v3 has no
`HeroUIProvider`). Keep routing in `Router.tsx` and logic in feature hooks.
Use `useTRPC()` + `queryOptions`/`mutationOptions`, with targeted `queryFilter()`
invalidation. Use uncontrolled HeroUI forms, native validation, and `FormData`.
Put all user-facing copy through i18next; reuse framework UI and translations.
// m5k:webapp:end

## Documentation-first development

Start a feature spec with the reader's task, a usage example and the expected
outcome. For every code change, including direct implementation without a spec
or skill, read the affected guides and the closest documented feature first.
Match the framework version used by this app when comparing public module APIs.
Use familiar names, inputs, defaults, results and errors. Explain differences
that callers need to understand. Update the affected guides, reference and
navigation in the same change and check examples against the finished behavior.
For an internal-only change, verify that existing examples still hold.

## Product documentation

Organize frontend help around screens and user journeys, explaining how to
reach and interact with each screen. Maintain separate API and MCP usage
sections when the app exposes those interfaces; keep implementation details
in repository documentation.

Maintain guides and navigation in every configured app locale, including regional
variants, whenever user-facing behavior or supported locales change.

Before completing a task that adds, changes, or removes user-facing behavior,
update the affected end-user guides in `apps/docs/docs/` in the same change.
Read `docs/agents/product-documentation.md` for audience, content, and verification rules.

## Pull requests

Attach a Changeset to every PR. Run `pnpm cs:add` from the workspace root and
commit the generated `.changeset/*.md` file with the code.

## Agent skills

Assume the required skills from https://github.com/michalkow/skills are globally
installed. Use the applicable skill before editing; the scaffold supplies
repository context rather than installing local copies of skills or editor rules.
// m5k:server:start

| Skill | Use when editing |
| --- | --- |
| `rule-module-db` | Drizzle tables (`*.db.ts`) |
| `rule-module-dto` | DTO schemas (`*.dto.ts`) |
| `rule-module-repository` | Persistence/query logic (`*.repository.ts`) |
| `rule-module-service` | Business logic (`*.service.ts`) |
| `rule-module-prompt` | AI prompt factories (`*.prompt.ts`) |
| `rule-module-trpc` | tRPC transports (`*.trpc.ts`) |
| `rule-module-grants` | Permission grants and checks (`*.grants.ts`) |
| `rule-module-module` | Module composition (`*.module.ts`) |
| `rule-module-schema` | Shared Zod contracts (`*.schema.ts`) |
| `rule-server-event-emit` | Background completions and Server event subscriptions |
// m5k:server:end
// m5k:webapp:start
| `rule-frontend-component` | React components (`*.tsx`) |
| `rule-frontend-hook` | Feature hooks, queries, mutations, URL state, or effects |
| `rule-frontend-data` | tRPC/TanStack Query data fetching and mutations |
| `rule-frontend-form` | Forms |
| `rule-frontend-i18n` | User-facing text and translations |
// m5k:webapp:end

### Issue tracker

Issues live in GitHub Issues. Use the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default role labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one root `GLOSSARY.md` and `docs/adr/`. See `docs/agents/domain.md`.


## AI prompts and operations

Put each use case in a synchronous `create<UseCase>Prompt` factory in a `.prompt.ts` file. Keep app-authored instructions, task or ordered models, generation settings and repair budget together. Use `createGeneratePromptParams` for direct generation and `defineAgentPrompt` for native Agent instructions, including any observer/reflector additions. Supply trusted attribution separately at execution.

For structured output, pass an explicit permissive `safeSchema` to generation. Add a local `strictSchema` only for an essential downstream invariant. A required URL can be generated with `z.string()` and checked locally with `z.url()`. Provider support for length and format constraints varies. Keep repairs opt-in and distinguish safe structure errors from strict validation failures.
