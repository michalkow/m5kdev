import assert from "node:assert/strict";
import { Agent } from "@mastra/core/agent";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import {
  createManagedAgent,
  managedAgentOptions,
  managedMemoryOptions,
} from "../modules/ai/ai.mastra";
import { type AttemptStart, ManagedModels } from "../modules/ai/ai.runtime";

async function verify() {
  const starts: AttemptStart[] = [];
  const provider = createOpenRouter({
    apiKey: "test",
    fetch: async () =>
      Response.json({
        id: "native-generation",
        model: "returned",
        choices: [
          { index: 0, message: { role: "assistant", content: "hello" }, finish_reason: "stop" },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
  });
  const models = new ManagedModels(provider, {
    async start(row) {
      starts.push(row);
    },
    async finish() {},
  });
  assert.throws(
    () =>
      managedMemoryOptions(models, {
        embeddingModel: "embed",
        // @ts-expect-error Untyped callers cannot supply an unmanaged title generator.
        memory: { options: { generateTitle: { model: "raw/model" } } },
      }),
    /Managed Memory titles/
  );
  const agent = createManagedAgent(
    models,
    { id: "assistant", name: "Assistant" },
    { task: "chat", instructions: "Help." }
  );
  assert.ok(agent instanceof Agent);
  const output = await models.operation({ kind: "user", userId: "alice" }, "assistant", () =>
    agent.generate("hi", managedAgentOptions(models, agent, {}))
  );
  assert.equal(output.text, "hello");
  assert.deepEqual(
    starts.map((row) => row.attribution),
    [{ kind: "user", userId: "alice" }]
  );
}
void verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
