import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { generateText } from "ai";
import { type AttemptJournal, ManagedModels } from "../ai.runtime";

it("meters each dispatched request and preserves a paid answer when finalization retries", async () => {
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
          ? { error: { message: "busy", code: 429 } }
          : {
              id: "generation-2",
              model: "reported",
              choices: [
                { message: { role: "assistant", content: "answer" }, finish_reason: "stop" },
              ],
              usage: { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3, cost: 0.03 },
            },
        { status: model === "primary" ? 429 : 200 }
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
  expect(calls).toEqual(["primary", "primary", "fallback"]);
  expect(new Set(starts.map((row) => row.id)).size).toBe(3);
  expect(new Set(starts.map((row) => row.operationId)).size).toBe(1);
  expect(ends.map((row) => row.status)).toEqual(["failed", "failed", "succeeded"]);
  expect(ends[2]).toMatchObject({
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
  expect(ends.at(-1)?.cost).toBeUndefined();
  expect(ends.at(-1)?.totalTokens).toBeUndefined();
});
