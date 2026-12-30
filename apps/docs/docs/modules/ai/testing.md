---
sidebar_label: Test AI calls
---

# Test AI calls without provider traffic

Replace the OpenRouter client in your test app's AIModule with a replay client.
Supply sanitized HTTP response bodies in dispatch order. This example verifies
that an unavailable model falls back before parsing the answer.

```ts
import { replayAI } from "@m5kdev/backend/modules/ai/ai.testing";

const replay = replayAI([
  { status: 404, body: { error: { code: 404, message: "Unavailable" } } },
  { body: { model: "backup", choices: [
    { finish_reason: "stop", message: { role: "assistant", content: "Done" } },
  ] } },
]);
// Inject replay.openrouter, run the app with primary and backup, then check
replay.verify(["primary", "backup"]);
```

For a live smoke test, call `liveAI()` from the same module and inject
`live.openrouter`. Inspect `live.report()` after the test.

Each entry can be a JSON envelope with optional HTTP status, a raw Response
or a thrown Error. Inspect `replay.requests` in memory to assert messages,
tool use and repair isolation. Use synthetic inputs and sanitized fixtures.
Cover truncated JSON, long answers, legitimate empty findings and invalid
empty findings. Assert what is saved after recovery. Keep tests offline in CI.

## Run a small live check

Use a dedicated OpenRouter test key with its own spend limit. Set
`M5K_AI_TEST_KEY` and `M5K_AI_TEST_TASK` outside the test process. Keep that
same task ID and home directory across all workers and repeated commands.
Use synthetic inputs and an isolated local usage repository.

```ts
import { liveAI, liveTestModel } from "@m5kdev/backend/modules/ai/ai.testing";

const live = liveAI();
// Register live.openrouter in the test app, then use its injected AIService.
const result = await ai.generateText({
  task: "chat", models: [liveTestModel], prompt: "Say hello",
}, { kind: "platform" });
console.log(live.report());
```

The test route accepts text chat and structured responses on DeepSeek V3.2.
Use the pinned model for every stage including repairs. Tools, streaming and
other models are unsupported. The harness limits test completions to 4,096
tokens and asks OpenRouter for [price ceilings](https://openrouter.ai/docs/guides/routing/provider-selection).
It reserves USD 0.069632 per dispatch using the full
[163,840 token window](https://openrouter.ai/deepseek/deepseek-v3.2) at
USD 0.40 per million input tokens plus USD 1 per million output tokens.

One request at a time may reserve funds under `~/.m5kdev/ai-tests`.
A competing worker fails before dispatch. The report lists each settled
attempt, model, token counts, spent and remaining USD. A pending reservation
blocks further work even if reported spending is low. After a lost or unpriced
response, stop this task's live tests permanently and check provider records
for accounting. Never remove the marker or switch task IDs to resume spending. The task stops at 100 calls or when the
next reservation exceeds the remaining budget. Ask the user before passing
a higher `approvedBudgetUsd` than the default USD 0.10. This local guard
depends on one trusted configuration and shared filesystem. It cannot
enforce account spending across machines or other clients.

## Check application calls

Run `pnpm check:ai` from the generated app root. An AI-enabled app checks
server source imports for unmanaged Vercel AI SDK or provider generation.
It also checks low-level model calls and Agent calls made directly through
`getAgent` or a local variable holding its result.
Replace a flagged call with the injected AIService. Type imports and provider
setup remain available. This static check cannot establish what dynamic
dispatch or an arbitrary HTTP call does.
