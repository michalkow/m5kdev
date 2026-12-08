# AI separates safe output structure from strict validation

Structured generation distinguishes a permissive, provider-compatible Safe Output Schema from optional Strict Output Schema validation performed after generation. Safe validation failures and strict validation failures are different outcomes: an output may satisfy the expected structure while failing a required application invariant. Apply this distinction consistently to direct generation and Mastra structured output.

Use strict constraints sparingly, only for properties the use case truly requires. For example, generation may accept a URL-shaped field as a plain string, then a strict application check verifies URL validity if downstream behavior depends on it. Constraints such as length limits or format checks must not be added indiscriminately to model-facing schemas; support differs between models/providers and a Zod-valid definition alone does not establish provider compatibility.

Prompt factories explicitly supply `safeSchema` and an optional `strictSchema`, deriving common structure where practical. Do not automatically simplify a strict schema by dropping constraints. Prompt factories own their schemas and generation instructions together; update agent-facing conventions, examples, and tests so LLM authors can audit failures by validation stage.

When safe output fails the Strict Output Schema and a repair budget remains, run a repair prompt. Include the safe output, the Zod validation issues, and instructions explaining the additional requirements: the strict schema was not the schema supplied to structured generation, but the result is validated against it. Ask the model to correct the output to satisfy those requirements, then validate the repaired result again. Budget exhaustion or an absent budget returns a distinct strict-validation failure rather than pretending the safe structure was invalid.

Repair is a dedicated generation with tools and Memory disabled, not a replay of the original Agent or an unconditional extraction pass after every call. Include original task context alongside the safe value and strict issues. Default its budget to zero and allow a separate repair-model list; every dispatched repair call, including retry/fallback, consumes the repair budget. Preserve the initiating operation and its attribution for all repair usage, with no second allowance-admission check.

## Considered Options

- **Send every application refinement directly to structured generation** — rejected: provider compatibility and application validation have different responsibilities, and overly strict definitions can reject useful responses.
- **Treat safe and strict validation failure identically** — rejected: the distinction is needed to diagnose whether the model produced usable structure before failing a necessary invariant.
- **Make strict validation mandatory for every field** — rejected: strict constraints are opt-in for real use-case requirements.
- **Automatically strip constraints to construct a safe schema** — rejected in favor of explicit safe/optional strict schemas whose differences a human can review.
