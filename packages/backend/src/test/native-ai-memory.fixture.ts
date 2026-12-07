import assert from "node:assert/strict";
import { Mastra } from "@mastra/core";
import { InMemoryStore } from "@mastra/core/storage";
import { Memory } from "@mastra/memory";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import {
  createManagedAgent,
  managedAgentOptions,
  managedMemoryOptions,
} from "../modules/ai/ai.mastra";
import { type AttemptStart, ManagedModels } from "../modules/ai/ai.runtime";

async function verify() {
  const starts: AttemptStart[] = [];
  const users = ["alice", "bob"];
  const provider = createOpenRouter({
    apiKey: "synthetic",
    fetch: async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      const response = { id: "synthetic", model: body.model };
      const usage = { prompt_tokens: 2, completion_tokens: 1, total_tokens: 3, cost: 0.02 };
      if (!body.stream)
        return Response.json({
          ...response,
          choices: [
            { index: 0, message: { role: "assistant", content: "answer" }, finish_reason: "stop" },
          ],
          usage,
        });
      const chunks = [
        {
          ...response,
          choices: [
            {
              index: 0,
              delta: {
                content:
                  "<observations>Date: 2026-01-01\n- 🔴 User requested details about the shared document.</observations>",
              },
              finish_reason: null,
            },
          ],
        },
        { ...response, choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage },
      ];
      return new Response(
        chunks.map((part) => "data: " + JSON.stringify(part) + "\n\n").join("") +
          "data: [DONE]\n\n",
        { headers: { "content-type": "text/event-stream" } }
      );
    },
  });
  const models = new ManagedModels(provider, {
    async start(row) {
      starts.push(row);
    },
    async finish() {},
  });
  const storage = new InMemoryStore({ id: "memory-fixture" });
  const memory = new Memory(
    managedMemoryOptions(models, {
      embeddingModel: "embedding",
      memory: { storage },
      observation: { task: "chat", models: ["observer"], messageTokens: 20, bufferTokens: 1 },
      reflection: {
        task: "chat",
        models: ["reflector"],
        observationTokens: 8,
        bufferActivation: 0.2,
      },
    })
  );
  const agent = createManagedAgent(
    models,
    { id: "test", name: "Test", memory },
    {
      task: "chat",
      models: ["main"],
      instructions: "Answer the question.",
    }
  );
  new Mastra({ agents: { test: agent }, storage, logger: false });
  await Promise.all(
    users.map(async (userId) => {
      const attribution = { kind: "user" as const, userId, organizationId: "org-" + userId };
      for (let turn = 0; turn < 6; turn++) {
        const reply = await models.operation(attribution, "test", () =>
          agent.generate(
            "Remember the requested document details from our conversation " + turn,
            managedAgentOptions(models, agent, {
              memory: { thread: "thread-" + userId, resource: userId },
            })
          )
        );
        assert.equal(reply.text, "answer");
        if (
          starts.some(
            (row) =>
              row.feature === "memory.reflect" &&
              row.attribution.kind === "user" &&
              row.attribution.userId === userId
          )
        )
          break;
      }
    })
  );
  for (const userId of users) {
    for (const feature of ["memory.observe", "memory.reflect"]) {
      const maintenance = starts.filter(
        (row) =>
          row.feature === feature &&
          row.attribution.kind === "user" &&
          row.attribution.userId === userId
      );
      assert.ok(maintenance.length, userId + ": " + feature);
      for (const row of maintenance) {
        const primary = starts.find(
          (entry) => entry.feature === "test" && entry.operationId === row.operationId
        );
        assert.deepEqual(primary?.attribution, {
          kind: "user",
          userId,
          organizationId: "org-" + userId,
        });
        assert.deepEqual(row.attribution, primary.attribution);
      }
    }
  }
}
void verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
