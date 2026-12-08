# AI controls usage and allowances around native Mastra

The AI rework keeps a thin integration around native Mastra so apps retain its Agent, streaming, Thread history, and Memory capabilities while the framework controls usage attribution and retry policies. Semantic recall and observational Memory are first-release requirements, including attributable background model work; automatic titles are lower priority. OpenRouter is the initial provider.

The AI module records token consumption and provider spending in USD; there is no separate application-credit currency in this rework. AI Allowances use USD, with tokens retained as reporting metrics. A User's allowance is app-wide across Organizations. An organization-scoped call counts toward the applicable User and Organization limits while remaining one expense in the ledger; personal work counts toward the User limit. Allowances are separately configurable and independent of Subscription billing. Calendar-month admission and the Memory-maintenance exemption are defined in [ADR-0045](0045-ai-allowances-gate-foreground-work.md).

When Alice's activity triggers Memory observation/reflection for an Organization-shared Thread containing messages from several Users, attribute that work to Alice and the Organization. Preserve that triggering identity into the background task. Scheduled tasks retain an attributable creating User as well as their Organization when applicable, even if the User later leaves. Attribution is provenance and does not authorize execution; the owning app/service still enforces permissions. If the creating User is deleted, retain Organization-only attribution where applicable. When no User can be attributed but an Organization is known, record Organization-only usage; do not assign an arbitrary existing User.

Tasks attributable to neither a User nor an Organization are platform AI tasks. Record their usage explicitly and support a separate configurable platform allowance covering only platform-attributed tasks, not an app-wide spending ceiling. Apply the same monthly USD admission rules and Memory-maintenance exemption as User/Organization allowances.

BullMQ workflows are the recommended execution path for long-running AI processes, including work that uses Mastra. Keep the framework's existing worker infrastructure rather than introducing another scheduler. Native in-flight Memory work may be lost during server restart; restart durability is not a new guarantee of this rewrite. Observe and attribute native background work and handle shutdown within a bound.

Allowance enforcement is opt-in. Apps configure default User and Organization limits, with optional persisted per-entity overrides managed through permissioned service methods; absent overrides inherit defaults. Platform tasks have their separate app-configured allowance. Unlimited usage is an explicit supported value.

The rewrite delivers permissioned service and tRPC APIs for usage summaries, allowance status, and override management, plus clear allowance-exceeded errors in existing flows. Dedicated User/admin dashboards are outside this first implementation.

Users may read their own usage/status; Organization owners may read their Organization's totals/status; platform admins may inspect all usage and manage per-entity overrides. Organization ownership alone does not grant permission to raise or remove limits.

Use the framework entry points `agentGenerate`, `agentObject`, and `agentStream`, alongside the useful direct text/object generation methods. Preserve native Mastra options and results where practical. Apps may customize native behavior and declare prompt-owned retry policies, while attribution, allowance enforcement, accounting hooks, and single-owner retry execution remain protected. Intentional platform-funded work has an explicit accounting scope; an ordinary override cannot silently disable these guarantees.

`agentGenerate` exposes the full native generation result, `agentObject` exposes a schema-inferred object, and `agentStream` exposes the native stream result. Use the framework's `ServerResult` convention for acquisition/execution errors; errors after stream acquisition also need the stream's completion/error contract. Frontend stream integration and failure handling are defined in [ADR-0047](0047-ai-owns-retries-and-fails-streams-by-default.md).

Reject new foreground work before provider dispatch when accounting/allowance storage is unavailable. If generation already succeeded and its final usage write fails, preserve the result and retry only the accounting write. New admissions use the spending recorded at the time of the check. While a terminal write is pending, the amount remains unknown and another operation can be admitted. Once recorded, the charge counts toward its dispatch month.

All app-authored instructions use the complete prompt-factory convention, including any additions to Mastra's built-in observation/reflection instructions. Mastra retains its own internal templates. This preserves the thin integration rather than requiring replacement of native Memory's implementation.

Structured-output validation is defined in [ADR-0046](0046-ai-separates-safe-and-strict-output-validation.md); retry ownership and stream failure defaults are defined in [ADR-0047](0047-ai-owns-retries-and-fails-streams-by-default.md).

Breaking public API changes are authorized for the rewrite. Migrate consumers and remove framework chat/history APIs that duplicate native Mastra functionality, while preserving app-owned Mastra composition and Thread ownership from [ADR-0007](0007-mastra-thread-over-chats.md) and [ADR-0033](0033-postgresql-only-persistence.md). Retain generated, backward-compatible database rollout rather than treating API breakage as authorization for destructive schema changes.

## Considered Options

- **Defer semantic recall and observational Memory** — rejected: these are central to the apps using the framework and must participate in usage accounting and allowances from the first release.
- **Use the rewrite only for spending reports** — insufficient: developers also need monthly User and Organization caps to protect subscription margins, without coupling those caps to the Billing Module.
- **Preserve all old AI APIs** — rejected as a requirement: the rewrite should remove duplication and improve the public contract rather than accumulate compatibility wrappers.
- **A native-shaped managed Agent as the main entry point** — framework `agentGenerate` / `agentObject` / `agentStream` entry points were preferred while preserving native configuration flexibility.
- **Arbitrary native option overrides of accounting or retry controls** — rejected: extension points must remain within the framework's usage and execution guarantees.
