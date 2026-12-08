# AI Allowances gate foreground work without reserving spend

AI Allowances are monthly USD admission thresholds, using calendar months in UTC independently of Subscription dates. Check admission once for an AI operation producing new product work, including scheduled/background execution: an `agentGenerate`, `agentObject`, `agentStream`, or direct-generation operation, including its nested model work and declared retries. Admit it when all applicable User and Organization allowances, or its platform allowance for platform-attributed work, are below their thresholds and let the process finish even if it crosses a threshold; reject the next independent operation once the applicable threshold has been reached. Do not reserve a worst-case amount before generation or reject an otherwise eligible operation because its possible cost exceeds the remaining allowance.

Already-admitted concurrent operations may finish and collectively exceed the threshold. This rewrite adds no dedicated User or Organization concurrency control to police this overshoot.

Memory maintenance remains permitted even when an applicable User, Organization, or platform allowance has been reached. This exemption covers observation/reflection and embeddings that maintain stored Memory; new reports, document processing, and other background product work still require admission. The framework assigns maintenance classification internally; HTTP callers cannot claim it. Attributable maintenance tokens and provider-reported USD spending are still recorded and included in the applicable totals. Allowances therefore are not a guaranteed maximum on total monthly provider spend.

USD totals and admission checks use provider-reported costs only. When the provider does not return a cost, retain its unknown/null state and any reported token measurements, but exclude that missing amount from spending totals and allowance consumption. Do not substitute estimates, provisional amounts, or zero-valued cost records for missing provider cost.

Assign every underlying model call to the UTC calendar month in which that call starts. Delayed maintenance may fall into a different month from its initiating foreground operation. Late cost updates revise the original call's period rather than moving its usage into the reconciliation month.

Apps configure default limits and optional per-entity overrides as described in [ADR-0048](0048-ai-controls-usage-with-native-mastra.md). Reporting must distinguish known spending from attempts with missing cost so these intentionally incomplete totals are not presented as an exact provider invoice.

## Considered Options

- **Reserve a conservative maximum before each model dispatch** — rejected: eligible prompts should run even if they may exceed the remaining monthly allowance.
- **Stop Memory maintenance at the allowance threshold** — rejected: maintenance must remain available, with usage still attributed and recorded.
- **Token-count ceilings** — rejected for this release: a token has different costs across models, while USD spending directly reflects the cost being controlled.
- **Estimated spending for missing provider cost** — rejected: only costs returned by the provider count toward USD totals and allowances.
- **Additional concurrency controls to bound allowance overshoot** — not required: concurrent operations admitted below the threshold may complete.
