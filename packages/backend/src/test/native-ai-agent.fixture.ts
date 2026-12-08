import assert from "node:assert/strict";
import { Agent } from "@mastra/core/agent";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { z } from "zod";
import {
  createManagedAgent,
  managedAgentOptions,
  managedMemoryOptions,
} from "../modules/ai/ai.mastra";
import { AiUsageRepository } from "../modules/ai/ai.repository";
import { type AttemptStart, ManagedModels } from "../modules/ai/ai.runtime";
import { AIService } from "../modules/ai/ai.service";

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
async function verifyArrayOutput() {
  const values = ["one", "two"];
  const journal = Object.assign(Object.create(AiUsageRepository.prototype), {
    async start() {},
    async finish() {},
  });
  const ai = new AIService(
    { aiUsage: journal },
    {},
    {
      openrouter: createOpenRouter({
        apiKey: "fixture",
        fetch: async (_url, init) => {
          const { model, response_format } = JSON.parse(String(init?.body));
          assert.equal(response_format.json_schema.schema.properties.value.type, "array");
          return Response.json({
            id: "g",
            model,
            choices: [
              {
                index: 0,
                message: { role: "assistant", content: JSON.stringify({ value: values }) },
                finish_reason: "stop",
              },
            ],
          });
        },
      }),
    }
  );
  const listAgent = createManagedAgent(
    ai.models,
    { id: "list", name: "List" },
    {
      task: "structured",
      models: ["fixture"],
      instructions: "Return the list.",
    }
  );
  const result = await ai.agentObject(
    listAgent,
    "List",
    { kind: "platform" },
    { safeSchema: z.array(z.string()) }
  );
  assert.deepEqual(result._unsafeUnwrap(), values);
}
void verify()
  .then(verifyArrayOutput)
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
