# Agent-driven support documentation retrieval

Implement the agreed support investigation follow-up in the shared framework.
Keep Docusaurus and its versioned public documentation manifest. Do not patch a
consumer app or create a second documentation authoring system.

- The model-backed Support assistant uses Mastra Agent with native
  searchDocumentation and readDocumentation tools. It can reformulate a query
  and search again before deciding that documentation is insufficient.
- Use multilingual embeddings with the existing PostgreSQL vector integration,
  supplemented by keyword matching. Index bounded sections, reuse unchanged
  content, and keep indexing limits explicit. Provision vector storage through
  an explicit administrative step, never request-time DDL.
- Support selects the authorized active release, experience, support locale and
  fallback locale. Tool arguments cannot override those filters. Fetches and
  citations must refer to documents returned from that approved context.
- No empty keyword search may prevent the agent from running. Preserve human
  takeover, stale-result suppression, public-only context, timeout, retry,
  concurrency and call allowances. Account for each model step in the allowance.
- Show a localized explanation when a Case is handed to human support. Later
  customer messages stay human-handled until explicitly re-enabled by staff.
- Cover Polish employee and cost-category questions, source isolation,
  invalid citations, corpus withdrawal, multi-step budgets and handoff UX with
  local deterministic tests. No hosted model calls are needed for verification.
- Update framework and Starter guides, include release metadata, review the
  complete change, and deliver a ready pull request. Consumer adoption follows
  a published framework upgrade; deployment is outside this change.

Review baseline: 86754262 (the clean framework HEAD before this task).
