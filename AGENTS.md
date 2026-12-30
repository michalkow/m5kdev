# AGENTS.md

## Scope

These instructions are critical for work in:

- `packages/backend/**`
- `apps/*/server/**`
- `apps/*/webapp/**`
- `packages/frontend/**`
- `packages/web-ui/**`

They define the default backend and frontend stack conventions for this monorepo.

## Documentation-first development

Before specifying a framework feature, draft its developer-facing usage in
`apps/docs/docs/`. Include the caller's task, a minimal example and the expected
result. Use that example to shape the spec and public API.

For every code change, including direct implementation without a spec or skill,
read the affected docs and a comparable module before designing the change.
Use familiar domain terms, registration, method names, input shapes, defaults,
results and errors. If the behavior needs a different contract, explain why
in the usage example. Update or add the affected guides, reference and navigation
in the same change. For an internal-only change, check that existing examples
still hold. Verify public examples against exports and working callers, then
build the docs. Follow the [framework writing guide](apps/docs/docs/guides/module-documentation.md).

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

## Architecture Intent

- Treat `@m5kdev/backend` as a composable backend stack, not a closed framework.
- Keep modules extensible and class-based.
- Keep composition explicit in app roots (`repository.ts`, `service.ts`, `trpc.ts`, server bootstrap).
- **Kernel infrastructure** (`BaseModule`, Grants, Procedures, Actors, list/match helpers) lives in `packages/backend/src/base/` and is imported as `@m5kdev/backend/base/*`. `@m5kdev/backend/modules/base/*` is a compatibility re-export. Do not register Base with `createBackendApp`.
- **Core Modules** ship in the Kernel (`packages/backend/src/modules/<id>/`). Apps may omit them from the `createBackendApp` modules array. Module ids `connect` and `webhook` stay those strings; domain nouns are Connection and Inbound callback.
- **Optional Backend Modules** (Clay, Docx, Pdf, Social, Video) live in `packages/module-<name>/` as `@m5kdev/module-<name>`. Do not add them to the Kernel or to `create-m5kdev` prompts. Apps that need one add a Managed-catalog pin and register the class in `createBackendApp`.
- Do not import Clay/Docx/Pdf/Social/Video from `@m5kdev/backend/modules/...`. Do not reintroduce `AccessModule` or `CryptoModule`. Do not use `backendApp.use`.

## Module Structure

These filename rules cover Starter's `apps/starter/{server,shared}/src/modules/`.
They do not rename Kernel internals or app entry points.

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

Use the applicable skills by task before editing. For table changes use
`rule-module-db`, API validation `rule-module-dto`, shared contracts
`rule-module-schema`, queries `rule-module-repository`, business logic
`rule-module-service`, permissions `rule-module-grants`, transport
`rule-module-trpc`, and wiring `rule-module-module`.

## Layer Boundaries (Strict)

- Repository: persistence/query logic only.
- Service: business logic + orchestration only.
- Transport (`.trpc.ts`, `.router.ts`): input/auth/response wiring only; delegate to service.
- Jobs: worker glue that calls services.

Do not import services into repositories.

## Dependency Injection and Composition

- Services must declare explicit dependency maps:
  - `BaseService<{ ...repositories }, { ...services }>`
  - `BasePermissionService<{ ...repositories }, { ...services }>`
- Instantiate repositories in `apps/*/server/src/repository.ts`.
- Instantiate services in `apps/*/server/src/service.ts`.
- Prefer router factories or injected services over constructing repos/services inside router files.

## Avoid Trivial Service Delegation

- Do not add service methods whose only purpose is to call another service.
- Call the service that owns the operation directly when the wrapper adds no business rule, authorization, validation, orchestration, transaction boundary, or meaningful domain translation.
- Renaming a dependency method, repackaging its arguments, constructing a prompt, or forwarding actor/context data alone does not justify a wrapper.
- Delegate through another service only when that service genuinely owns the use case and adds behavior or protects a boundary callers must not bypass.
- Before adding a service-to-service wrapper, ask whether removing it would lose a business rule, security guarantee, domain boundary, or orchestration. If not, do not add it.

## Permissions and Grants

- Keep grants in `<module>.grants.ts`.
- Keep checks in services with `accessGuard` / `accessGuardAsync`.
- Guard action names must exactly match grant action names.
- Prefer canonical actions: `read`, `write`, `delete`, `publish`.
- If a service does not actually enforce permissions, use `BaseService` instead of `BasePermissionService`.
- Define role keys in `apps/*/shared/src/modules/app/app.constants.ts` and pass `roles` through `createBackendApp` metadata and `AppConfigProvider`. When adding custom roles, extend module grants so permission maps match role keys. See [Custom app roles migration](apps/docs/docs/guides/custom-app-roles-migration.md) in the docs site.

## Transactions and DB Discipline

- PostgreSQL is the only supported SQL dialect. Runtime uses `DATABASE_URL` through PgBouncer; migrations and administrative initialization require `DATABASE_DIRECT_URL` without runtime fallback.
- App migrations own framework/app tables in the app schema. Mastra owns its storage structures; keep Mastra and vectors in separately owned schemas and retain supported `mastra_` names.
- Use native JSONB/scalar arrays where the domain warrants them and native Drizzle operators; do not restore serialized-text JSON/array search helpers. See `docs/agents/postgresql-migration.md` for the consumer migration prompt and maintainer checkpoints.
- Repository methods may accept optional `tx`.
- Inside transaction callbacks, use `tx` consistently.
- Do not mix `this.orm` queries with `tx` in the same transaction flow.
- Create migrations only with the app's `drizzle:generate` command. Never hand-write or edit migration SQL, journal entries, or snapshots, and never use `drizzle-kit generate --custom`. Stop and ask the user if drizzle-kit prompts about a rename.
- Apply migrations with `drizzle:migrate` only to a local or Development database. Staging, Canary, and Production are migrated by the deploy workflow.
- Every migration must be backward-compatible with the code currently in Production; drops and renames ship in a later release through a `migration-contract` issue. See `.cursor/rules/database-migrations.mdc`.

## Result and Error Pattern

- Use `ServerResult` / `ServerResultAsync` and `neverthrow` (`ok`, `err`) consistently.
- Use `throwable` / `throwableAsync` in base classes.
- Prefer `this.error(...)` / `ServerError` for expected failures.
- In tRPC handlers, unwrap with `handleTRPCResult(...)`.

## Workflow/Jobs Rules

- Job payloads must be serializable and minimal (`userId`, ids, typed input).
- Avoid passing full request/session/context objects in queue payloads.
- Keep job modules thin; business rules belong in services.
- Avoid global singleton service imports inside jobs when an injected registry/factory is feasible.
- Server event: emit through Auth (`userEmit` / `organizationEmit` / `emitServerEvent`) when a Workflow job (or other background work) finishes a change the User did not wait on. See `.cursor/rules/server-event-emit.mdc`.

## Do Not

- Do not put business logic in `.trpc.ts` or `.router.ts`.
- Do not perform cross-layer shortcuts (e.g., repository calling service).
- Do not use action aliases not present in grants (example: checking `"update"` when grants define only `"write"`).
- Do not hide module wiring in import-time side effects.

## Frontend Stack (Strict)

Frontend code in this repo is standardized around:

- `@heroui/react` and `@heroui/styles` for UI primitives and Tailwind v4 styling.
- `react-router` v7 for routing.
- `nuqs` for URL query state.
- Tailwind CSS v4 for styling and design tokens.

Do not introduce alternate core libraries for these concerns without explicit request.

## Frontend Providers and App Shell

- Keep the app shell pattern: `NuqsAdapter` + `BrowserRouter` + `Providers`.
- HeroUI v3 does **not** use `HeroUIProvider`; compose other global providers in `Providers.tsx` only.
- Do not bypass `Providers` to mount feature-level global providers ad hoc.
- New global providers must be composed in `Providers.tsx`, not scattered across routes.

## Frontend Routing Rules

- Define route trees in app router files (example: `src/Router.tsx`) using `Routes`/`Route`.
- Keep protected-route logic centralized via route wrappers/components.
- Avoid adding alternate routing abstractions or a second router system.
- For reusable auth/billing route factories, keep integration at router composition level.

## URL State and Search Params

- Use `nuqs` parsers/hooks for query state (filters, sort, pagination, tabs, view mode).
- Do not manually parse/stringify query strings in components when `nuqs` can model it.
- Keep query key names stable and typed; avoid ad hoc one-off URL param contracts.

## HeroUI and Component Rules

- Prefer HeroUI components before raw HTML primitives when equivalent exists.
- Reuse shared components from `packages/web-ui` and `packages/frontend` before creating local duplicates.
- Keep app-level design tokens/theme changes in theme sources, not one-off per-component overrides.
- When extending component variants, use shared utility patterns (`cva`, `cn`) from repo utilities.

## Tailwind v4 and Theme Rules

- Use Tailwind utilities as the default styling approach.
- Keep Tailwind v4 setup centralized in app `index.css` (`@import`, `@source`, `@theme`, `@layer`).
- Wire HeroUI v3 with `@import "@heroui/styles"` and `@source` entries for `@heroui/react` / `@heroui/styles` so utilities are generated; keep app-specific tokens in `@theme`, not scattered overrides.
- Prefer token-based colors/spacing/radius over hardcoded values when a token exists.

## Frontend Data and UX Consistency

- Keep data fetching/mutations in existing query/trpc patterns used by the app.
- Keep loading/empty/error states explicit in route components.
- Invalidate/refetch queries intentionally after mutations; avoid broad cache resets by default.

## Frontend Do Not

- Do not use inline styles for routine styling when Tailwind utilities can express it.
- Do not introduce direct DOM manipulation for state that belongs in React/router/nuqs.
- Do not duplicate providers, auth guards, or routing logic inside feature components.

## Agent skills

### Issue tracker

Issues and specs live in this repository's GitHub Issues. Use the connected GitHub tools or authenticated `gh` CLI. See `docs/agents/issue-tracker.md` for publication, labels, and ticket dependencies.

### Domain docs

Single-context: one root `GLOSSARY.md` and `docs/adr/`. See `docs/agents/domain.md`.


## Product documentation

Organize frontend help around screens and user journeys, explaining how to
reach and interact with each screen. Maintain separate API and MCP usage
sections when the app exposes those interfaces; keep implementation details
in repository documentation.

Maintain guides and navigation in every configured app locale, including regional
variants, whenever user-facing behavior or supported locales change.

Before completing a Starter task that adds, changes, or removes user-facing
behavior, update its end-user guides in `apps/starter/docs/docs/` in the same
change. Read `docs/agents/product-documentation.md` for audience, content, and
verification rules. Keep the equivalent generated-app instructions in
`packages/cli/root-templates/AGENTS.md.tpl` aligned.

## Pull requests

Attach a Changeset to every PR. Write `.changeset/<id>.md` with the affected
versioned packages, bump, and a summary, then commit it with the code. Use the
`changeset-add` skill. Keep the equivalent generated-app instruction in
`packages/cli/root-templates/AGENTS.md.tpl` aligned.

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

## Workspace checks

For missing paths, runtime mismatches, fresh worktrees or failed provider calls,
read [workspace-check](.agents/skills/workspace-check/SKILL.md) before retrying.
