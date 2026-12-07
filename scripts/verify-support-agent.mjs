import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { ManagedModels } from "../packages/backend/dist/src/modules/ai/ai.runtime.mjs";
import { createSupportProviders } from "../packages/backend/dist/src/modules/support/support.providers.mjs";

const require = createRequire(new URL("../packages/backend/package.json", import.meta.url));
const { createOpenRouter } = await import(require.resolve("@openrouter/ai-sdk-provider"));
const { PgVector } = await import(require.resolve("@mastra/pg"));
let requests = 0;
let reservations = 0;
const tools = [];
const provider = createOpenRouter({
  apiKey: "synthetic",
  fetch: async (_url, init) => {
    const request = JSON.parse(String(init?.body));
    const instructions = request.messages
      .filter((message) => message.role === "system")
      .map((message) => JSON.stringify(message.content))
      .join("\n");
    assert.match(instructions, /Markdown/);
    assert.match(instructions, /\[label\]\(url\)/);
    const step = requests++;
    const delta =
      step === 0
        ? {
            tool_calls: [
              {
                index: 0,
                id: "search",
                type: "function",
                function: {
                  name: "searchDocumentation",
                  arguments: JSON.stringify({ query: "zaproszenie pracownika" }),
                },
              },
            ],
          }
        : step === 1
          ? {
              tool_calls: [
                {
                  index: 0,
                  id: "read",
                  type: "function",
                  function: {
                    name: "readDocumentation",
                    arguments: JSON.stringify({ documentId: "employee" }),
                  },
                },
              ],
            }
          : {
              content: JSON.stringify({
                supported: true,
                text: "Wybierz **Dodaj pracownika**. [Zespół](https://help.local/team)",
                citations: ["https://help.local/team"],
              }),
            };
    const chunk = {
      id: "synthetic",
      object: "chat.completion.chunk",
      created: 0,
      model: "synthetic",
      choices: [{ index: 0, delta, finish_reason: step < 2 ? "tool_calls" : "stop" }],
    };
    if (request.stream)
      return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {
        headers: { "content-type": "text/event-stream" },
      });
    return Response.json({
      id: "synthetic",
      object: "chat.completion",
      created: 0,
      model: "synthetic",
      choices: [
        {
          index: 0,
          message: { role: "assistant", ...delta },
          finish_reason: step < 2 ? "tool_calls" : "stop",
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
    });
  },
});
// No vector operation is needed for this provider-loop check. Every model request
// is intercepted above; the database host is a deliberately unused loopback port.
const vectors = new PgVector({
  id: "unused",
  connectionString: "postgresql://fixture@127.0.0.1:1/unused",
  disableInit: true,
});
try {
  const attempts = [];
  const ai = {
    models: new ManagedModels(provider, {
      async start(attempt) {
        attempts.push(attempt);
      },
      async finish() {},
    }),
    generateObject: () => {
      throw new Error("Support answers must use Mastra Agent");
    },
  };
  const { assistant } = createSupportProviders({
    ai,
    vectors,
    models: {
      assistant: {
        model: "synthetic/test",
        search: { embeddingModel: "synthetic", indexName: "mastra_support_docs", maxNewChunks: 10 },
      },
    },
  });
  const input = {
    userId: "alice",
    organizationId: "acme",
    question: "Jak dodać pracowników?",
    history: [],
    locale: "pl",
    signal: AbortSignal.timeout(10000),
    maxOutputCharacters: 10000,
    reserveStep: async () => {
      reservations++;
    },
    documentation: {
      search: async (query) => {
        tools.push(["search", query]);
        return [
          {
            documentId: "employee",
            title: "Zespół",
            url: "https://help.local/team",
            excerpt: "Dodaj pracownika.",
          },
        ];
      },
      read: async (id) => {
        tools.push(["read", id]);
        return {
          id: "employee",
          url: "https://help.local/team",
          title: "Zespół",
          text: "Dodaj pracownika.",
          sha256: "synthetic",
          locale: "pl",
          nextOffset: null,
        };
      },
    },
  };
  const answer = await assistant.answer(input);
  assert.deepEqual(answer, {
    supported: true,
    text: "Wybierz **Dodaj pracownika**. [Zespół](https://help.local/team)",
    citations: ["https://help.local/team"],
  });
  assert.deepEqual(tools, [
    ["search", "zaproszenie pracownika"],
    ["read", "employee"],
  ]);
  assert.equal(requests, 3);
  assert.equal(attempts.length, requests);
  assert.equal(new Set(attempts.map((row) => row.operationId)).size, 1);
  for (const row of attempts)
    assert.deepEqual(row.attribution, { kind: "user", userId: "alice", organizationId: "acme" });
  assert.equal(reservations, 2);
  requests = 0;
  await assert.rejects(
    assistant.answer({
      ...input,
      reserveStep: async () => {
        throw new Error("synthetic-allowance-exhausted");
      },
    }),
    /synthetic-allowance-exhausted/
  );
  assert.equal(requests, 1, "A denied reservation must prevent the next provider request");
  console.log(
    "PASS built Mastra Support agent: search → read → cited reply; 3 synthetic model steps, 2 additional reservations; no hosted calls"
  );
} finally {
  await vectors.disconnect();
}
