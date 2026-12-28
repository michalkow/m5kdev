import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setImmediate } from "node:timers/promises";
import { toAISdkStream } from "@mastra/ai-sdk";
import { Mastra } from "@mastra/core";
import { InMemoryStore } from "@mastra/core/storage";
import { Memory } from "@mastra/memory";
import { PgVector } from "@mastra/pg";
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
  const dispatched = new Map<string, string[]>();
  const completed = new Map<string, string>();
  const provider = createOpenRouter({
    apiKey: "synthetic",
    fetch: async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      const response = { id: randomUUID(), model: body.model };
      dispatched.set(response.id, body.input ?? []);
      if (body.input) {
        return Response.json({
          ...response,
          object: "list",
          data: body.input.map((_: string, index: number) => ({
            object: "embedding",
            embedding: [1, 0, 0],
            index,
          })),
          usage: { prompt_tokens: 2, total_tokens: 2, cost: 0.01 },
        });
      }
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
                  body.model === "main"
                    ? "Streamed answer for " + body.messages.at(-1).content
                    : "<observations>Date: 2026-01-01\n- 🔴 User requested details about the shared document.</observations>",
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
    async finish(id, row) {
      if (row.generationId) completed.set(id, row.generationId);
    },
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
  // The consumer gets the native stream after leaving operation(). Exercise semantic recall and
  // native persistence of both sides of each turn, including overlapping users' delayed saves.
  const connectionString = process.env.TEST_DATABASE_DIRECT_URL;
  if (!connectionString)
    throw Error("TEST_DATABASE_DIRECT_URL is required for the native recall test");
  const namespace = "test_recall_" + randomUUID().replaceAll("-", "");
  const vectors = new PgVector({ id: "stream-fixture", schemaName: namespace, connectionString });
  try {
    const memory = new Memory(
      managedMemoryOptions(models, {
        embeddingModel: "embed",
        observation: { task: "chat", models: ["observer"] },
        reflection: { task: "chat", models: ["reflector"] },
        memory: { storage, vector: vectors, options: { semanticRecall: true } },
      })
    );
    const agent = createManagedAgent(
      models,
      { id: "streamed", name: "Streamed", memory },
      { task: "chat", models: ["main"], instructions: "Answer the question." }
    );
    new Mastra({ agents: { streamed: agent }, storage, logger: false });
    for (const turn of [1, 2]) {
      const streams = await Promise.all(
        users.map((userId) =>
          models.operation(
            { kind: "user", userId, organizationId: "org-" + userId },
            "streamed",
            () =>
              agent.stream(
                "remember marker-" + userId + " turn-" + turn,
                managedAgentOptions(models, agent, {
                  memory: { thread: namespace + userId, resource: userId },
                })
              )
          )
        )
      );
      await setImmediate();
      await Promise.all(
        streams.map(async (stream) => {
          for await (const part of toAISdkStream(stream, { from: "agent", version: "v7" }))
            assert.notEqual(part.type, "error");
        })
      );
    }
    const result = await vectors.pool.query<{
      metadata: { role: string; resource_id: string; content: string };
    }>(`SELECT metadata FROM "${namespace}".memory_messages_3`);
    for (const userId of users) {
      const saved = result.rows.filter((row) => row.metadata.resource_id === userId);
      assert.deepEqual(saved.map((row) => row.metadata.role).sort(), [
        "assistant",
        "assistant",
        "user",
        "user",
      ]);
      const turns = starts.filter(
        (row) =>
          row.feature === "streamed" &&
          row.attribution.kind === "user" &&
          row.attribution.userId === userId
      );
      assert.equal(turns.length, 2);
      for (const row of turns) {
        const embedded = starts.filter(
          (other) => other.feature === "memory.embedding" && other.operationId === row.operationId
        );
        assert.ok(embedded.length);
        let sawUserMarker = false;
        for (const leaf of embedded) {
          assert.deepEqual(leaf.attribution, row.attribution);
          const input = dispatched.get(completed.get(leaf.id) ?? "");
          assert.ok(input?.length, "Expected nonempty embedding input");
          for (const text of input) {
            if (text === "a") continue;
            assert.ok(text.includes("marker-" + userId));
            sawUserMarker = true;
          }
        }
        assert.ok(sawUserMarker, "Expected an embedding for " + userId + " in " + row.operationId);
      }
    }
    assert.equal(completed.size, dispatched.size);
    assert.equal(starts.length, dispatched.size);
  } finally {
    try {
      await vectors.pool.query(`DROP SCHEMA IF EXISTS "${namespace}" CASCADE`);
    } finally {
      await vectors.disconnect();
    }
  }
}
void verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
