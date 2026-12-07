# AI model selection uses reviewed lists

Replace scored model recommendations and weighted category ranking with small, explicit model lists for each task. The model landscape changes too frequently for the existing scoring data to remain useful; a developer should be able to review the lists monthly and update them directly.

The framework ships three default ordered task model lists: chat, structured output, and research. Apps may replace the lists centrally; each prompt factory explicitly selects its task list and owns any use-case-specific override. This balances easy monthly updates with visible model selection in each prompt file.

Embeddings use their own explicit model configuration, usually one model, rather than a task-list category. Observation/reflection do not receive separate public task categories; their prompt factories still own their model choices. The rewrite removes the obsolete scoring/selection machinery and migrates its callers.

Preserve model-health cooldown separately from scored recommendations and the reviewed baseline lists. Defaults remain two failures followed by five fresh generation calls before probing, increasing to 10/20/40 skipped calls on failed probes. Keep these values configurable and invocation-based rather than wall-clock-based. A fresh managed generation advances its text/structured counter; provider retries and repair within that generation do not advance it.

Deprioritize cooling models rather than excluding them: healthy candidates run first, cooling candidates remain last-resort choices, and an eligible probe restores the model's declared position. A successful usable response clears health state. Apply adjustment to both task defaults and explicit ordered model lists across managed direct, Mastra, and Memory generation. A prompt may explicitly opt out for deliberately pinned selection.

Count exhausted provider failures and unusable safe structure after that model's configured transport retries are exhausted. Exclude application-specific Strict Output Schema failures, cancellation, allowance rejection, accounting failures, and invalid configuration. Keep state in memory per shared model-runtime instance, shared across its Users and execution paths, with independent text/structured-output histories. Different server/worker instances learn independently and restart clears their state; no shared Redis health store is added.

## Existing behavior to preserve or adapt

Inspection of [AIService](https://github.com/michalkow/m5kdev/blob/867542625ce9ebd86bf3127bb51c4e2aafc70026/packages/backend/src/modules/ai/ai.service.ts) and its [tests](https://github.com/michalkow/m5kdev/blob/867542625ce9ebd86bf3127bb51c4e2aafc70026/packages/backend/src/modules/ai/tests/ai.service.test.ts) establishes invocation-count cooldown, not wall-clock cooldown: defaults are two failures followed by five fresh text/object generation calls before probing, increasing to 10/20/40 skipped calls on failed probes. Retries/repairs keep the current run counter, and usable output clears failure state. State is local to each service instance, with separate text/object maps.

[Selection](https://github.com/michalkow/m5kdev/blob/867542625ce9ebd86bf3127bb51c4e2aafc70026/packages/backend/src/modules/ai/ai.utils.ts) currently demotes affected candidates rather than removing them. Explicit `models`/`model` selections bypass that adjustment, and the existing direct-generation path counts some application-specific strict failures. The new contract above deliberately removes those bypass/classification limitations and extends health policy to native-backed execution.

## Considered Options

- **Maintain scored category recommendations** — rejected: the scoring structure is harder to inspect and keep current than the small set of models the apps actually use.
- **Explicit task model lists** — selected: direct review and updates are more valuable than an elaborate recommendation system.
- **Repeat complete lists in every prompt** — shared defaults and central app replacements were preferred so monthly updates do not require editing every use case; exceptional overrides remain prompt-owned.
- **Remove model-health cooldown with scored ranking** — rejected: temporary failure demotion is useful operational behavior independent of model-quality scores.
- **Use wall-clock cooldown or shared distributed health state** — invocation-based, per-runtime state was preferred to preserve the useful existing mechanism without adding shared infrastructure.
