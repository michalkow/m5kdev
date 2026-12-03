# Support agent search verification

## Scope and environment

Framework-only implementation against baseline `86754262`. Consumer app sources,
dependencies, live settings and databases were not changed. PostgreSQL 17 with
pgvector and Redis ran on disposable loopback ports 56439 and 56389. Hosted
telemetry was disabled. Synthetic embeddings and provider responses made zero
paid model calls; no hosted database, storage or PostHog queries were needed.

## Evidence

- `pnpm --filter './packages/**' --if-present test --runInBand`: backend 1,307,
  frontend 44, web-ui 116 and CLI 188 tests passed. Two existing CLI tests were
  skipped. Local PostgreSQL/Redis URLs were supplied explicitly.
- `pnpm build:packages`: all 12 package build tasks passed.
- Backend and web-ui `check-types` passed after building framework declarations.
- `pnpm --filter @starter-app/docs build`: English and en-GB guides built.
- `pnpm --filter m5kdev-docs build`: framework module documentation built.
- Focused Support suites passed all 63 tests after the final retrieval changes.
- `node scripts/verify-support-agent.mjs` exercises the **built** Support provider
  through the installed Mastra Agent and OpenRouter SDK. It verifies native
  search/read calls, a final cited reply, three synthetic provider requests and
  two additional reservations. A denied reservation prevents the next request.
  The same check is part of PostgreSQL CI; the remote CI run is separate evidence.

The focused tests cover the original Polish employee and variable-cost-category
questions, empty-first-search reformulation, unknown-source citation rejection,
call allowance exhaustion, persistent human handling, scoped document reads,
forged search results, withdrawn context, input allowance enforcement and
content-addressed embedding reuse against actual pgvector storage. Existing
Support tests retain takeover, redaction and authorization race coverage.

The tool-output allowance test was observed failing with an incorrectly
authorized citation (`sources.size` was 1 instead of 0), then passing after
evidence was recorded only after successful output accounting.

## Limits and adoption

These are deterministic integration and built-provider checks, not a quality
evaluation of a hosted embedding or answer model. Select a multilingual embedding
model and evaluate representative questions under an explicit hosted usage
budget before enabling it. Full application startup, a browser journey and remote
deployment were not exercised in this task.

Existing model-backed consumers must configure `assistant.search`, enable the
AI vector store and provision its index with their direct database connection.
Custom providers use the new scoped documentation tools and reserve additional
model steps. The module guide includes the exact setup and consumer changes.
No framework app-table migration was introduced. The Changeset is minor because
these provider/configuration contracts change.

Indexing allowances, model-call allowances, tool counts and timeouts are
application controls; they are not provider-enforced billing caps. This task's
hosted usage was zero, so it did not consume provider allowance or require a
remaining-quota measurement. Package installation and GitHub PR operations are
outside those application-service allowances.
