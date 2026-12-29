# Server Module Structure Guide

Use this for modules in `apps/server/src/modules/**`.

## Example module layout

Follow the root `AGENTS.md` for the complete role list, skill selection and
AI rules. Keep the module prefix when splitting a layer by subject. Run
`pnpm check:modules` at the workspace root after adding or moving files.

Shared contracts:

```
apps/shared/src/modules/<module>/
├── <module>.constants.ts
└── <module>.schema.ts
```

Server module:

```
apps/server/src/modules/<module>/
├── <module>.db.ts
├── <module>.repository.ts
├── <module>.service.ts
├── <module>.trpc.ts
└── <module>.module.ts
```

## Layer Boundaries

- Repositories own persistence and query construction.
- Services own business rules, orchestration, and context-aware defaults.
- tRPC files own transport only and must delegate to services.
// m5k:mcp:start
- Opt a tRPC procedure into the MCP catalog with `.meta({ mcp: { name, description } })`. The MCP tool is the procedure; Grant checks always run. Write instruction-style descriptions for MCP clients.
// m5k:mcp:end
- Register Core Modules and app modules in `apps/server/src/app.ts` via `createBackendApp(config, [modules])`. Do not use `backendApp.use`. Optional Backend Modules (`@m5kdev/module-*`) are not scaffolded; add them only when the product needs Clay, Docx, Pdf, Social, or Video.
// m5k:ai:start
- Compose the OpenRouter provider, PostgreSQL persistence and `AIModule` in `src/app.ts`. Add app-owned Agents with `createManagedAgent`, and bind native memory through `managedMemoryOptions`. Conversation streams through the framework's authenticated `/ai` route.
- Put Agent instructions, model settings and Memory additions in `conversation/prompts/conversation.prompt.ts`. For direct generation, follow `conversation/prompts/conversation.extract-links.prompt.ts`: its model-facing schema accepts strings and its local schema checks URLs used as links. Call `AIService` with trusted attribution, separate from the prompt.
- Use `agentGenerate`, `agentObject` or `agentStream` for Agent calls. The `ai:extract-links` command demonstrates an explicit platform task; derive User and Organization IDs from the trusted actor for interactive work.
- Use `generateText` for prose and `generateObject` for fields already in the input. When typed results require research, prefer `generateExtractedObject` with one `createExtractedObjectPromptParams` factory. Keep the capable `main` model and cheaper `extractor` instructions together. Follow the root rules for schemas, timeouts and output limits.
// m5k:ai:end
- Database commands live in server `db.ts` and call Kernel `runDb` through `DATABASE_DIRECT_URL`, without importing `app.ts`. Runtime uses `DATABASE_URL` through PgBouncer. Reset requires a disposable environment and preserves Mastra/vector data.

## Avoid Trivial Service Delegation

- Do not add service methods that merely call another service.
- Call the owning service directly unless the method adds a business rule, authorization, validation, orchestration, a transaction boundary, or meaningful domain translation.
- Renaming a dependency method, repackaging arguments, constructing a prompt, or forwarding actor/context data alone does not justify a wrapper.
- If removing the method and calling the dependency directly would lose no behavior or boundary, do not add it.

## Runtime notes

// m5k:workflows:start
- `WorkflowModule` is registered in `app.ts`. Start **Redis** locally (`REDIS_URL`) before `pnpm dev` on the server, or background jobs will not run.
- Server event: emit through Auth from a job `.handle` when the UI must refresh a change the trigger mutation did not return. See `.cursor/rules/server-event-emit.mdc`.
// m5k:workflows:end
- `index.ts` calls `builtBackendApp.start()`, which listens and handles SIGINT/SIGTERM. Extra shutdown work (telemetry) is `onShutdown` on `createBackendApp`.
- After changing Drizzle tables, run `pnpm --filter ./apps/server drizzle:generate`, then `drizzle:migrate` against the local or Development database only. Never hand-write or edit migration SQL; keep every migration backward-compatible with Production (see `.cursor/rules/database-migrations.mdc`).

// m5k:mcp:start
- `McpModule` is registered in `app.ts`. MCP clients authenticate with Better Auth MCP OAuth (not API keys). Compose `auth.oauth.db` plus `mcpAllowlistEntries`. Posts exposes `list-posts` / `create-post` through `meta.mcp` on its tRPC procedures. Omit the module to disable MCP.
// m5k:mcp:end

// m5k:notifications:start
- `NotificationModule` is registered in `app.ts` when this feature is selected. Push-related server env vars are documented in `apps/shared/.env.example`.
// m5k:notifications:end
