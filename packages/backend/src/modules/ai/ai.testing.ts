import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { z } from "zod";

type Fixture = { status?: number; body: unknown } | Error | Response;

export function replayAI(fixtures: readonly Fixture[]) {
  const requests: Record<string, unknown>[] = [];
  const openrouter = createOpenRouter({
    apiKey: "offline",
    fetch: async (_url, init) => {
      const fixture = fixtures[requests.length];
      requests.push(JSON.parse(String(init?.body)));
      if (!fixture) throw new Error("Unexpected AI dispatch");
      if (fixture instanceof Error) throw fixture;
      if (fixture instanceof Response) return fixture.clone();
      return Response.json(fixture.body, { status: fixture.status });
    },
  });
  return {
    openrouter,
    requests,
    verify(models: readonly string[]) {
      const actual = requests.map((r) => r.model);
      if (
        actual.length !== fixtures.length ||
        actual.length !== models.length ||
        models.some((m, i) => actual[i] !== m)
      )
        throw new Error(
          `Expected ${fixtures.length} fixtures for ${models.join(", ")}. Dispatched ${actual.join(", ")}`
        );
    },
  };
}

// Test sandbox only. Reserve the entire context at the routing price ceilings
// plus a bounded completion. Recheck both before changing this pinned route.
export const liveTestModel = "deepseek/deepseek-v3.2";
const maxPrice = { prompt: 0.4, completion: 1, request: 0 };
const completionTokens = 4096;
const reservation = Math.ceil(163840 * maxPrice.prompt + completionTokens * maxPrice.completion);
const charge = z.object({
  model: z.string(),
  inputTokens: z.number().optional(),
  outputTokens: z.number().optional(),
  costUsd: z.number().nonnegative(),
});
const ledger = z.array(charge);
const responseSchema = z.object({
  model: z.string(),
  usage: z.object({
    cost: z.number().nonnegative(),
    prompt_tokens: z.number().optional(),
    completion_tokens: z.number().optional(),
  }),
});
const requestSchema = z.object({
  model: z.literal(liveTestModel),
  stream: z.literal(false).optional(),
  messages: z.array(
    z.object({
      role: z.enum(["system", "user", "assistant"]),
      content: z.union([
        z.string(),
        z.array(z.object({ type: z.literal("text"), text: z.string() })),
      ]),
    })
  ),
  response_format: z.unknown().optional(),
  temperature: z.number().optional(),
  max_tokens: z.number().int().positive().optional(),
  tools: z.never().optional(),
  plugins: z.never().optional(),
  models: z.never().optional(),
});

export function liveAI({
  taskId = process.env.M5K_AI_TEST_TASK,
  apiKey = process.env.M5K_AI_TEST_KEY,
  directory = join(homedir(), ".m5kdev", "ai-tests"),
  approvedBudgetUsd = 0.1,
}: {
  taskId?: string;
  apiKey?: string;
  directory?: string;
  approvedBudgetUsd?: number;
} = {}) {
  if (!taskId?.trim() || !apiKey?.trim())
    throw Error("Live AI testing requires an explicit task ID and test key");
  const limit = Math.floor(approvedBudgetUsd * 1e6);
  if (!Number.isSafeInteger(limit) || limit <= 0) throw Error("Invalid live AI test budget");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, `${createHash("sha256").update(taskId).digest("hex")}.json`);
  const pending = `${path}.pending`;
  function report() {
    let attempts: z.infer<typeof ledger>;
    try {
      attempts = ledger.parse(JSON.parse(readFileSync(path, "utf8")));
    } catch (error) {
      if (
        !(typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT")
      )
        throw error;
      attempts = [];
    }
    const spent = attempts.reduce((sum, a) => sum + Math.ceil(a.costUsd * 1e6), 0);
    return {
      pending: existsSync(pending),
      attempts,
      spentUsd: spent / 1e6,
      remainingUsd: (limit - spent) / 1e6,
    };
  }
  const openrouter = createOpenRouter({
    apiKey,
    fetch: async (url, init) => {
      if (String(url) !== "https://openrouter.ai/api/v1/chat/completions")
        throw Error("Only OpenRouter chat is supported");
      const request = requestSchema.parse(JSON.parse(String(init?.body)));
      // Exclusive across processes. A lost response or crash leaves the task blocked
      // until the operator reconciles the charge. Never remove this marker on error.
      try {
        writeFileSync(pending, String(reservation), { flag: "wx", mode: 0o600 });
      } catch (cause) {
        throw Error("Live AI test budget has an unresolved reservation", { cause });
      }
      const before = report();
      if (Math.floor(before.remainingUsd * 1e6) < reservation || before.attempts.length >= 100) {
        unlinkSync(pending);
        throw Error("Live AI test budget exhausted. Ask for approval before increasing it.");
      }
      // Review successful production traces before reducing this timeout.
      const timeout = AbortSignal.timeout(600_000);
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
        redirect: "error",
        signal: init?.signal ? AbortSignal.any([timeout, init.signal]) : timeout,
        body: JSON.stringify({
          ...request,
          max_tokens: Math.min(request.max_tokens ?? completionTokens, completionTokens),
          provider: { allow_fallbacks: false, max_price: maxPrice },
          usage: { include: true },
        }),
      });
      const { model, usage } = responseSchema.parse(await response.clone().json());
      if (model !== liveTestModel || Math.ceil(usage.cost * 1e6) > reservation)
        throw Error("Unexpected route or cost. Reconcile live test budget.");
      const attempts = [
        ...before.attempts,
        {
          model,
          inputTokens: usage.prompt_tokens,
          outputTokens: usage.completion_tokens,
          costUsd: usage.cost,
        },
      ];
      writeFileSync(`${path}.tmp`, JSON.stringify(attempts), { mode: 0o600, flush: true });
      renameSync(`${path}.tmp`, path);
      unlinkSync(pending);
      return response;
    },
  });
  return { openrouter, report };
}
