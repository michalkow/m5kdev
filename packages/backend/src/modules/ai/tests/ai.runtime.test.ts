import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { generateText } from "ai";
import { z } from "zod";
import { type AttemptJournal, ManagedModels } from "../ai.runtime";

it.each([
  { status: 409, expectedCalls: ["primary", "primary", "fallback"] },
  { status: 429, expectedCalls: ["primary", "primary", "fallback"] },
  { status: 404, expectedCalls: ["primary", "fallback"] },
])("meters each dispatch and falls back after HTTP $status", async ({ status, expectedCalls }) => {
  const calls: string[] = [];
  const starts: Parameters<AttemptJournal["start"]>[0][] = [];
  const ends: Parameters<AttemptJournal["finish"]>[1][] = [];
  const provider = createOpenRouter({
    apiKey: "synthetic",
    fetch: async (_url, init) => {
      const model = JSON.parse(String(init?.body)).model;
      calls.push(model);
      return Response.json(
        model === "primary"
          ? { error: { message: "unavailable", code: status } }
          : {
              id: "generation-2",
              model: "reported",
              choices: [
                { message: { role: "assistant", content: "answer" }, finish_reason: "stop" },
              ],
              usage: { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3, cost: 0.03 },
            },
        { status: model === "primary" ? status : 200 }
      );
    },
  });
  let failWrite = true;
  const models = new ManagedModels(provider, {
    async start(row) {
      starts.push(row);
    },
    async finish(_id, row) {
      if (row.status === "succeeded" && failWrite) {
        failWrite = false;
        throw Error("offline");
      }
      ends.push(row);
    },
  });
  const result = await models.operation(
    { kind: "user", userId: "alice", organizationId: "acme" },
    "summary",
    () =>
      generateText({
        model: models.language({ task: "chat", models: ["primary", "fallback"] }),
        prompt: "hello",
        maxRetries: 0,
      })
  );
  expect(result.text).toBe("answer");
  expect(calls).toEqual(expectedCalls);
  expect(new Set(starts.map((row) => row.id)).size).toBe(expectedCalls.length);
  expect(new Set(starts.map((row) => row.operationId)).size).toBe(1);
  expect(ends.map((row) => row.status)).toEqual(
    expectedCalls.map((model) => (model === "primary" ? "failed" : "succeeded"))
  );
  expect(ends.at(-1)).toMatchObject({
    reportedModel: "reported",
    generationId: "generation-2",
    totalTokens: 3,
    cost: 0.03,
  });
});

it("demotes an explicit model for five fresh calls, then probes it in declared position", async () => {
  const calls: string[] = [];
  let failures = 2;
  const provider = createOpenRouter({
    apiKey: "test",
    fetch: async (_url, init) => {
      const model = JSON.parse(String(init?.body)).model;
      calls.push(model);
      if (model === "primary" && failures-- > 0)
        return Response.json({ error: { code: 503, message: "offline" } }, { status: 503 });
      return Response.json({
        id: "g",
        model,
        choices: [{ message: { role: "assistant", content: "ok" }, finish_reason: "stop" }],
      });
    },
  });
  const ends: Parameters<AttemptJournal["finish"]>[1][] = [];
  const models = new ManagedModels(provider, {
    async start() {},
    async finish(_id, row) {
      ends.push(row);
    },
  });
  for (let n = 0; n < 9; n++)
    await models.operation({ kind: "platform" }, "test", () =>
      generateText({
        model: models.language({
          task: "chat",
          models: ["primary", "fallback"],
          primaryRetries: 0,
        }),
        prompt: "hi",
        maxRetries: 0,
      })
    );
  expect(calls).toEqual([
    "primary",
    "fallback",
    "primary",
    "fallback",
    ...Array(5).fill("fallback"),
    "primary",
    "primary",
  ]);
  expect(ends).toHaveLength(calls.length);
  expect(ends.at(-1)).toMatchObject({ status: "succeeded" });
  expect(ends.at(-1)?.cost).toBeUndefined();
  expect(ends.at(-1)?.totalTokens).toBeUndefined();
});

it("admits different subjects independently inside one tool and scopes standalone maintenance", async () => {
  const admissions: unknown[] = [];
  const provider = createOpenRouter({ apiKey: "fixture" });
  const models = new ManagedModels(
    provider,
    { async start() {}, async finish() {} },
    {},
    async (who) => {
      admissions.push(who);
    }
  );
  const alice = { kind: "user" as const, userId: "alice", organizationId: "one" };
  const bob = { kind: "user" as const, userId: "bob", organizationId: "one" };
  await models.operation(alice, "outer", async () => {
    const outer = models.current();
    await models.operation({ ...alice }, "tool", async () => {
      expect(models.current()).toBe(outer);
    });
    await models.operation(bob, "queued", async () => {
      expect(models.current().id).not.toBe(outer.id);
      expect(models.current().attribution).toEqual(bob);
    });
    const saves: unknown[] = [];
    const memory = Object.assign(Object.create(null), {
      async saveMessages() {
        saves.push(models.current().attribution);
      },
    });
    await models.saveMemoryMessages(bob, memory, []);
    expect(saves).toEqual([bob]);
    expect(models.current()).toBe(outer);
  });
  expect(admissions).toEqual([alice, bob]);
});

it("demotes after exhausted post-output provider failures without replaying either stream", async () => {
  const calls: string[] = [];
  const statuses: string[] = [];
  const provider = createOpenRouter({
    apiKey: "fixture",
    fetch: async (_url, init) => {
      const model = JSON.parse(String(init?.body)).model;
      calls.push(model);
      const base = { id: "g", model };
      const parts = [
        { ...base, choices: [{ index: 0, delta: { content: "started" }, finish_reason: null }] },
        model === "primary"
          ? { error: { code: 502, message: "fixture" } }
          : {
              ...base,
              choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
              usage: { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3, cost: 0.01 },
            },
      ];
      return new Response(
        parts.map((part) => "data: " + JSON.stringify(part) + "\n\n").join("") + "data: [DONE]\n\n",
        { headers: { "content-type": "text/event-stream" } }
      );
    },
  });
  const models = new ManagedModels(provider, {
    async start() {},
    async finish(_id, row) {
      statuses.push(row.status);
    },
  });
  const model = models.language({ task: "chat", models: ["primary", "fallback"] });
  for (let n = 0; n < 3; n++) {
    await models.operation({ kind: "platform" }, "generate", async () => {
      const result = await model.doStream({
        prompt: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
      });
      const parts: string[] = [];
      const reader = result.stream.getReader();
      const consume = async () => {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) return;
          parts.push(value.type);
        }
      };
      if (n < 2) await expect(consume()).rejects.toBeDefined();
      else await consume();
      expect(parts).toContain("text-delta");
    });
  }
  expect(calls).toEqual(["primary", "primary", "fallback"]);
  expect(statuses).toEqual(["failed", "failed", "succeeded"]);
});

it("keeps the selected model, reviewed prompt and usage request when passing native provider options", async () => {
  const calls: Record<string, unknown>[] = [];
  const runtime = new ManagedModels(
    createOpenRouter({
      apiKey: "fixture",
      fetch: async (_url, init) => {
        calls.push(JSON.parse(String(init?.body)));
        return Response.json({
          id: "result",
          model: "primary",
          choices: [{ message: { role: "assistant", content: "done" }, finish_reason: "stop" }],
        });
      },
    }),
    { async start() {}, async finish() {} }
  );
  await runtime.operation({ kind: "platform" }, "protected", () =>
    generateText({
      model: runtime.language({ task: "chat", models: ["primary"] }),
      prompt: "Reviewed instructions",
      maxRetries: 0,
      providerOptions: {
        openrouter: {
          model: "different",
          models: ["another"],
          messages: [],
          usage: { include: false },
          provider: { sort: "latency" },
        },
      },
    })
  );
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({
    model: "primary",
    messages: [{ role: "user", content: "Reviewed instructions" }],
    usage: { include: true },
    provider: { sort: "latency" },
  });
  expect(calls[0]).not.toHaveProperty("models");
});

it.each([
  { failures: 1, expected: ["primary", "primary"] },
  { failures: 2, expected: ["primary", "primary", "fallback"] },
])(
  "recovers from $failures reset(s) while reading HTTP 200 responses",
  async ({ failures, expected }) => {
    const calls: string[] = [];
    const statuses: string[] = [];
    const provider = createOpenRouter({
      apiKey: "fixture",
      fetch: async (_url, init) => {
        const model = JSON.parse(String(init?.body)).model;
        calls.push(model);
        if (calls.length <= failures) {
          const cause = Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
          return new Response(
            new ReadableStream({
              pull(controller) {
                controller.error(new TypeError("terminated", { cause }));
              },
            })
          );
        }
        return Response.json({
          id: "g",
          model,
          choices: [{ message: { role: "assistant", content: "done" }, finish_reason: "stop" }],
        });
      },
    });
    const runtime = new ManagedModels(provider, {
      async start() {},
      async finish(_id, row) {
        statuses.push(row.status);
      },
    });
    const result = await runtime.operation({ kind: "platform" }, "summary", () =>
      generateText({
        model: runtime.language({ task: "chat", models: ["primary", "fallback"] }),
        prompt: "Summarize",
        maxRetries: 0,
      })
    );
    expect(result.text).toBe("done");
    expect(calls).toEqual(expected);
    expect(statuses).toEqual([...Array(failures).fill("failed"), "succeeded"]);
  }
);

it.each(["authentication", "abort", "cycle"])(
  "stops on %s when inspecting causes",
  async (kind) => {
    const reset = Object.assign(new Error("reset"), { code: "ECONNRESET" });
    const failure = new Error("request failed", { cause: reset });
    if (kind === "authentication") Object.assign(failure, { statusCode: 401 });
    if (kind === "abort") failure.name = "AbortError";
    if (kind === "cycle") failure.cause = failure;
    const fetch = jest.fn(async () => {
      throw failure;
    });
    const runtime = new ManagedModels(createOpenRouter({ apiKey: "fixture", fetch }), {
      async start() {},
      async finish() {},
    });
    const result = runtime.operation({ kind: "platform" }, "summary", () =>
      generateText({
        model: runtime.language({ task: "chat", models: ["primary", "fallback"] }),
        prompt: "Summarize",
        maxRetries: 0,
      })
    );
    await expect(result).rejects.toThrow("request failed");
    expect(fetch).toHaveBeenCalledTimes(1);
  }
);

it("retains safe-schema fallback for malformed length-limited objects", async () => {
  const calls: string[] = [];
  const provider = createOpenRouter({
    apiKey: "test",
    fetch: async (_url, init) => {
      const { model } = JSON.parse(String(init?.body));
      calls.push(model);
      return Response.json({
        model,
        choices: [
          {
            message: {
              role: "assistant",
              content: model === "primary" ? '{"partial":' : '{"answer":"ok"}',
            },
            finish_reason: model === "primary" ? "length" : "stop",
          },
        ],
      });
    },
  });
  const runtime = new ManagedModels(provider, { async start() {}, async finish() {} });
  const result = await runtime.operation({ kind: "platform" }, "generateObject", () =>
    generateText({
      model: runtime.language(
        { task: "structured", models: ["primary", "backup"] },
        { safeSchema: z.object({ answer: z.string() }) }
      ),
      prompt: "answer",
      maxRetries: 0,
    })
  );
  expect(result.text).toBe('{"answer":"ok"}');
  expect(calls).toEqual(["primary", "backup"]);
});
