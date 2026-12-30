import { generateText } from "ai";
import { ManagedModels } from "../ai.runtime";
import { replayAI } from "../ai.testing";

it("replays real adapter responses in order, including fallback and wrong dispatch", async () => {
  const replay = replayAI([
    { status: 404, body: { error: { code: 404, message: "unavailable" } } },
    {
      body: {
        model: "reported",
        choices: [{ finish_reason: "stop", message: { role: "assistant", content: "answer" } }],
      },
    },
  ]);
  const runtime = new ManagedModels(replay.openrouter, { async start() {}, async finish() {} });
  const result = await runtime.operation({ kind: "platform" }, "test", () =>
    generateText({
      model: runtime.language({ task: "research", models: ["primary", "backup"] }),
      maxRetries: 0,
      prompt: "notes",
    })
  );
  expect(result.text).toBe("answer");
  replay.verify(["primary", "backup"]);
  expect(() => replay.verify(["primary"])).toThrow();
  expect(replay.requests[1]?.tools).toBeUndefined();
});

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { liveAI, liveTestModel } from "../ai.testing";

it("reserves across parallel clients, reconciles and refuses another unaffordable dispatch", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ai-budget-"));
  const fake = jest.spyOn(globalThis, "fetch").mockImplementation(async () =>
    Response.json({
      model: liveTestModel,
      usage: { cost: 0.04, prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
      choices: [{ finish_reason: "stop", message: { role: "assistant", content: "done" } }],
    })
  );
  try {
    const options = { taskId: "one", directory: dir, apiKey: "test" };
    const run = () =>
      generateText({
        model: liveAI(options).openrouter.chat(liveTestModel),
        prompt: "check",
        maxRetries: 0,
      });
    const results = await Promise.allSettled([run(), run()]);
    if (results[0].status === "rejected") throw results[0].reason;
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(run()).rejects.toThrow(/budget/i);
    expect(fake).toHaveBeenCalledTimes(1);
    expect(liveAI(options).report()).toMatchObject({
      spentUsd: 0.04,
      attempts: [{ model: liveTestModel, inputTokens: 3 }],
    });
  } finally {
    fake.mockRestore();
    rmSync(dir, { recursive: true, force: true });
  }
});

it("blocks further paid work after unpriced output and refuses other models", async () => {
  const directory = mkdtempSync(join(tmpdir(), "ai-budget-"));
  const fake = jest
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => Response.json({ model: liveTestModel, usage: {} }));
  try {
    const options = { taskId: "unpriced", directory, apiKey: "test" };
    const run = (model: string) =>
      generateText({
        model: liveAI(options).openrouter.chat(model),
        prompt: "check",
        maxRetries: 0,
      });
    await expect(run("other")).rejects.toThrow();
    expect(fake).not.toHaveBeenCalled();
    await expect(run(liveTestModel)).rejects.toThrow();
    await expect(run(liveTestModel)).rejects.toThrow(/unresolved/);
    expect(fake).toHaveBeenCalledTimes(1);
    expect(liveAI(options).report().pending).toBe(true);
  } finally {
    fake.mockRestore();
    rmSync(directory, { recursive: true, force: true });
  }
});
