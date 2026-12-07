# AI module rework: agreed design and implementation plan

Status: implementation tracked in [spec #153](https://github.com/michalkow/m5kdev/issues/153).

This plan indexes the decisions made during the grill-with-docs interview and orders their implementation. The ADRs linked below own the detailed policy; the earlier research council report is historical context, not a substitute for these subsequent decisions.

## Decision map

| Area | Agreed direction | Authoritative decision |
| --- | --- | --- |
| Integration | Thin native-Mastra integration, with protected metering, allowances, and one retry owner; OpenRouter first | [ADR-0043](adr/0043-ai-controls-usage-with-native-mastra.md) |
| Public execution | `agentGenerate` returns the full native result; `agentObject` returns an inferred object; `agentStream` returns the native stream result; framework `ServerResult` acquisition/execution convention | [ADR-0043](adr/0043-ai-controls-usage-with-native-mastra.md) |
| Memory and jobs | Semantic recall and observational Memory included; attribute native background work; use existing BullMQ workflows for long-running processes; accept some native in-flight loss on restart | [ADR-0043](adr/0043-ai-controls-usage-with-native-mastra.md) |
| Model selection | Three reviewed default lists: chat, structured output, research; centrally replaceable by apps, with prompt-owned overrides; embedding model configured separately | [ADR-0044](adr/0044-ai-model-selection-uses-reviewed-lists.md) |
| Health | Preserve local, invocation-count demotion/probing; extend to explicit lists and native-backed paths; exclude strict business validation from health failures | [ADR-0044](adr/0044-ai-model-selection-uses-reviewed-lists.md) |
| Allowances | USD calendar-month admission thresholds for global Users, Organizations, and platform-attributed tasks; admitted work may overshoot; maintenance exempt; reported costs only | [ADR-0045](adr/0045-ai-allowances-gate-foreground-work.md) |
| Validation | Explicit provider-compatible `safeSchema`, optional sparse `strictSchema`; separate failure stages; budgeted repair prompt using safe output and strict Zod issues | [ADR-0046](adr/0046-ai-separates-safe-and-strict-output-validation.md) |
| Streams | Live tentative display; discard failed draft by default; explicit incomplete-partial preservation; native history/tool effects remain intact; Conversation and reusable frontend hook | [ADR-0047](adr/0047-ai-owns-retries-and-fails-streams-by-default.md) |

## Implementation units

### 1. Public contracts and pinned integration proofs

Define the pure prompt-option contract, trusted attribution scopes, validation-stage errors, provider-attempt identity, native result types, and stream terminal outcomes. Keep app-authored instructions and model settings in synchronous use-case factories, including observer/reflector additions and explicit repair configuration.

Prove the installed Mastra/AI SDK integration using synthetic language and embedding models before selecting a compatibility adapter or version change. In particular, verify Memory embedding interface dispatch and the native v7 stream adapter's completion/error/cancellation behavior. These are engineering verification gates, not unresolved product choices.

Completion evidence: compile-time inference without consumer casts; controlled native generate/stream/Memory fixtures exercising the actual pinned interfaces rather than only mocked service callbacks.

### 2. Shared model execution and usage journal

Implement the injected model runtime below direct generation and native Mastra execution. Keep native Agent planning, tool execution, Thread persistence, and native workflow machinery intact. Record leaf provider attempts once, including fallback, retries, repair, embeddings, and background Memory calls. Preserve actual requested/reported model identity, token measurements, nullable reported USD cost, and immutable attribution.

Add durable attempt lifecycle and idempotent terminal writes through repositories. Apply the accepted failure contract: new foreground work fails before dispatch when accounting/allowance storage is unavailable; a successful model result survives a failed terminal accounting write. Retry accounting only. Aggregates and trace/callback rollups are diagnostics, not additional usage entries.

Move direct generation onto the shared runtime. Implement bounded retry/fallback and the preserved model-health policy there so the next native integrations reuse it.

Completion evidence: exact dispatch and ledger counts for success, transient retries, fallback, missing cost, duplicate delivery, terminal-write failure, recovery probes, and per-instance isolation. No estimated spend or pre-dispatch spend reservation is introduced.

### 3. Native Mastra and Memory integration

Bind app-owned native Agents and their dynamic models/instructions to the managed runtime through explicit composition after repositories exist. Use fresh trusted context for every execution, and capture attribution before scheduling asynchronous work. Cover both semantic-recall embeddings and observation/reflection model calls, including native algorithmic repetitions.

Implement User/Organization/creator/platform attribution according to ADR-0043; attribution never substitutes for the owning service's authorization. Keep platform scope explicit. Document BullMQ workflow integration with minimal job payloads and idempotent business/tool effects, reusing existing infrastructure.

Extract reusable PostgreSQL runtime constructors, explicit direct-connection initialization, readiness checks, and owned-resource shutdown from the Starter recipe. Retain separately owned app/Mastra/vector schemas, native supported table names, existing pgvector installation, and no startup DDL. Embedding model/dimension/metric compatibility must be explicit.

Completion evidence: parallel-tenant attribution, delayed observer/reflector calls, stored-message embedding calls, direct native embedding probes, scheduled creator provenance, platform work, runtime no-DDL behavior, and bounded shutdown. Do not promise restart durability for native in-flight Memory work.

### 4. Safe/strict generation and corrective repair

Use the Safe Output Schema for generation and local safe validation, then the optional Strict Output Schema. Preserve the stage distinction in normal and recovery paths. Use native structured Agent output rather than unconditional Agent text followed by a second extraction generation.

When enabled, run the dedicated repair prompt with original task context, safe output, strict Zod issues, and the explanation of the additional requirements. Keep tools/Memory disabled for repair, consume its explicit budget for every dispatch, and revalidate both stages. Its usage belongs to the existing admitted operation.

Completion evidence: no strict schema, safe-structure failure, safe success/strict failure, repair success/exhaustion, model fallback within the repair budget, private schema inference, and no replayed Agent tools. Add authoring examples showing when a plain generation string and a stricter URL check are appropriate; avoid blanket claims that a Zod feature is unsupported by every model.

### 5. Allowances and reporting APIs

Implement once-per-operation admission using recorded provider-reported USD spending for the applicable UTC month. Support optional app defaults, per-User/per-Organization overrides, explicit unlimited values, and a separate platform-task allowance. Do not add spend reservations, token ceilings, dedicated concurrency policing, or allowance blocking of Memory Maintenance.

Provide permissioned service and tRPC APIs for usage summaries, allowance status, and override management. Users read their own status, Organization owners read Organization totals/status, and platform admins manage overrides and platform usage. Report missing-cost completeness separately from known totals.

Completion evidence: global User plus active Organization admission, Organization-only and platform scopes, overshoot with subsequent rejection, admitted concurrent completion, maintenance exemption, missing cost excluded, UTC boundaries/late updates, override inheritance, and authorization.

### 6. Server and frontend streams

Adapt `agentStream` through native transport adapters. Preserve the native stream result for server consumers and the existing Conversation integration. Add a reusable headless frontend hook for custom text/object/progress screens. Use terminal stream outcomes for post-acquisition failures.

Show tentative output live, discard the failed draft by default, and support explicit preservation as incomplete output. Preserve native Thread/history and tool-effect semantics; no UI behavior should imply rollback. Validate disconnect cancellation and the lifecycle of already-scheduled maintenance.

Completion evidence: pre-acquisition failure, late provider error, disconnect/cancel, tentative-draft removal, partial-preservation opt-in, hydration using native history, and no duplicate completion/accounting callbacks.

### 7. Consumer migration, deletion, and release material

Migrate Starter, Support integrations, tests, docs, and generated app templates. Preserve Conversation authorization and history projection even when removing duplicated chat/history execution helpers. Keep Support's separate business budgets distinct from generic provider-spend accounting.

Delete obsolete scored ranking/weighted categories and duplicate AI execution APIs once their callers are migrated. Preserve useful public direct-generation methods and the agreed model-health mechanism. Do not retain aliases or a second active metering/retry implementation as an indefinite compatibility layer.

Update prompt-authoring guidance and agent rules with the safe/strict contract, examples of sparse strict validation, complete prompt factories, and native Memory configuration. Update framework migration guides and Starter user guides/locales for changed user-facing behavior. Include the release changeset and follow the repository's lockstep release policy.

Completion evidence: obsolete symbol/import search, fresh CLI scaffold verification, relevant type/lint/build checks, focused backend/frontend integration tests, and current end-user navigation/help. Generate database migrations only through the app command; keep them backward-compatible and leave destructive contractions for a separately planned later release.

## Verification and implementation boundaries

Default verification uses synthetic model responses and local disposable PostgreSQL. No live quality benchmark, hosted database migration, provider reconciliation scan, deployment, or release publication is authorized by this design interview.

The provider/model compatibility checks and exact catalog IDs are implementation work: verify supported interfaces and provider metadata, keep lists reviewable, and do not claim model quality based on this interview. If an implementation gate reveals a genuinely different product contract is required, bring back that concrete incompatibility rather than silently changing the agreed behavior.
