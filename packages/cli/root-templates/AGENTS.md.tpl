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

## Design recoverable workflows

Before building a long or paid workflow, read [Resume paid work](https://github.com/michalkow/m5kdev/blob/main/apps/docs/docs/modules/workflow/recovery.md).
Map the stages through persisted output. Save paid results atomically before
dependent work, reuse compatible checkpoints on resume and handle uncertain
dispatches explicitly. Trace each stage with a stable run ID and metadata-only
OpenTelemetry spans. Test interruption after each paid stage and assert dispatch
counts. Keep technical failures separate from negative business outcomes.

## Timeouts for long-running operations

Start with a generous finite timeout in testing and on first release. Budget
for the whole operation, including slow inputs, retries, fallbacks and any
model extraction or repair steps. Respect existing hard deadlines and cancellation.
Comment the provisional value where defined, for example
`// Review successful production traces before reducing this timeout.`

Tighten only after reviewing representative successful production traces for
that operation. Leave headroom for slow valid runs. Never size a production
timeout from local tests, CI timings or a single fast response.

// m5k:ai:start
Run `pnpm check:ai` after server changes. Keep generation behind the injected AIService.
// m5k:ai:end

## Testing AI integrations

Use [offline provider replay](https://github.com/michalkow/m5kdev/blob/main/apps/docs/docs/modules/ai/testing.md)
in CI. For a live test use the dedicated test key and one stable task ID
across commands, retries and workers. Share a maximum of USD 0.10 per agent
task. Ask the user before raising it. Never reset the ID or budget directory
to bypass the limit. Stop and reconcile unknown charges before more calls.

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

### Server and shared filenames

Choose the responsibility before creating a file. Keep each module together
under `src/modules/<module>/`. Use `<module>.<role>.ts` or
`<module>.<subject>.<role>.ts`. Match the folder name exactly, including in
subfolders. Split a large layer by subject, e.g. `posts.publishing.service.ts`.
Use only the roles below. If none fits, explain the missing responsibility
before proposing a new role. Existing exceptions are not precedents.

- Shared and server allow `constants` (fixed values), `schema` (runtime contracts),
  `types` (interfaces and types) and `utils`. Share contracts only when both sides
  need them. Server schemas cover private records, receipts and job payloads.
- Server also allows `module` (composition), `db` (tables and views), `dto`
  (API validation), `repository`, `service`, `grants`, `trpc`, `router` (HTTP),
  `middleware`, `jobs`, `tools` (Agent tools), `providers` (external adapters),
  `config` (configuration), `mastra` (Agent and persistence setup) and `prompt`.
  Expose MCP calls through tRPC metadata.
- Keep one-use helpers private. Extract reused computations on supplied inputs
  into `.utils.ts`. Keep SQL and locks in repositories, authorization and
  orchestration in services, and external calls in their adapters.
- Put tests beside their source (including prompts) or under `tests/` with the same prefix and
  `.test.ts` ending. Run `pnpm check:modules` from the root. For existing apps
  adopting the rules, use `pnpm check:modules --base origin/main` for new paths.

### Route AI work before choosing files

Use `rule-module-prompt` before editing a service, job, tool or Agent for any
LLM task, including extraction, classification, summaries and streaming. Also
use the owning layer's skill. Follow these rules even if skills are missing
or their examples target an older API.

- Register `AIModule` in the app root. Execute through the injected `AIService`
  (`generateText`, `generateObject`, `generateExtractedObject`, `agentGenerate`,
  `agentObject`, `agentStream`).
  Never embed prompt text in a service or call a provider SDK to bypass AIService.
  Supply trusted attribution separately at execution.
- Put one synchronous `create<UseCase>Prompt` factory per file in the module's
  `prompts/` folder, e.g. `posts/prompts/posts.summary.prompt.ts`. Use
  `createGeneratePromptParams` for single-stage generation and `defineAgentPrompt`
  for Agent instructions. Keep wording, Memory additions, task or ordered models,
  settings, schemas and repair budget together. Only prompt factories import
  shared wording from `prompts/<module>.prompt.utils.ts`.

Choose the generation method before writing the prompt.

- **Research or reasoning followed by typed output** — prefer
  `generateExtractedObject`. Use `createExtractedObjectPromptParams` to keep
  both stages in one prompt file. Give `main` a capable model with
  `task: "research"`, instructions and the input. Give `extractor` a smaller,
  cheaper model with `task: "structured"`, its own `system` instructions and
  the schemas. Tell it to treat the main answer as data and extract only
  supported facts. AIService passes the answer and admits both stages once.
- **Prose is the result** — use `generateText` for summaries, drafts or explanations.
- **The input already contains the facts** — use `generateObject` directly for
  classification or field extraction. Avoid asking for JSON in prose and parsing it.

For `generateObject`, `agentObject` and the `generateExtractedObject` extractor,
supply an explicit `safeSchema` with the provider-facing shape and permissive
types. Keep format, length and custom refinements out of it. Add a local
`strictSchema` only for an essential downstream invariant, e.g. `z.string()`
on the wire and `z.url()` before using a link. Omit it when the safe shape
suffices. Keep repairs opt-in (`repairBudget` defaults to zero).

Leave `maxOutputTokens` unset for new prompts, including extraction. If user
input could trigger extreme output, comment on the risk in the prompt factory.
Only if a safeguard is necessary, set a provisional ceiling far above any
normal complete answer and comment that it needs production review.
Set or lower a normal cap only after reviewing complete,
successful production traces for that prompt and model. Allow headroom above
long normal answers. Never infer a cap from tests or truncated output. Preserve
existing provider limits and spending controls.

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

// m5k:github-actions:start
Development (`main`) and Production (`production`) deploy from GitHub Actions
on merge. Feature PRs target `main` only; read `APP_ENV`, never `NODE_ENV`, to
decide environment-specific behavior. Production migrations run through the
deploy workflow, with the explicit user instruction required above.
// m5k:github-actions:end
// m5k:local-deploy:start
Before a requested local release run `pnpm app:release:doctor` and the read-only
`pnpm app:release:migrations`. Resolve pending migrations separately.
Use `pnpm app:release` for Development,
`pnpm app:release <environment>` for one target or `pnpm app:release:full`
for promotion through Production. Inspect `pnpm app:release:status` on
failure. Diagnose and fix recoverable errors within the requested scope,
verify the fix and resume with `pnpm app:release:resume`. After a source
fix lands on main start a fresh release. Preserve required reviews and
deployment holds. Local releases never migrate databases.
// m5k:local-deploy:end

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

Choose all applicable skills by task before deciding which files to edit.
Use globally installed skills from https://github.com/michalkow/skills when
available. If a skill is missing, follow the local rules and examples.
// m5k:server:start

| Skill | Task |
| --- | --- |
| `rule-module-db` | Drizzle tables (`*.db.ts`) |
| `rule-module-dto` | DTO schemas (`*.dto.ts`) |
| `rule-module-repository` | Persistence/query logic (`*.repository.ts`) |
| `rule-module-service` | Business logic and orchestration (`*.service.ts`). For LLM work also use `rule-module-prompt` |
| `rule-module-prompt` | Any LLM operation, including work starting in services and jobs |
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
