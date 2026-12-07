import { createHash } from "node:crypto";
import { PgVector } from "@mastra/pg";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { createTestPool } from "../../../test/postgresql";
import { type AttemptStart, ManagedModels } from "../../ai/ai.runtime";
import { createSupportProviders } from "../support.providers";
import { PgSupportDocumentationSearch } from "../support.search";

it("finds the employee guide for Polish paraphrases and reuses indexed content", async () => {
  const pool = createTestPool();
  const namespace = `${process.env.DATABASE_SCHEMA}_vectors`;
  const connectionString = process.env.TEST_DATABASE_DIRECT_URL;
  if (!connectionString) throw new Error("TEST_DATABASE_DIRECT_URL is required");
  const vectors = new PgVector({
    id: "support-search-test",
    connectionString,
    schemaName: namespace,
  });
  const embed = jest.fn(async ({ texts }: { texts: readonly string[] }) =>
    texts.map((text) => (text.includes("Kontakt") ? [0, 1, 0] : [1, 0, 0]))
  );
  const documents = [
    {
      id: "employee",
      title: "Zespół",
      text: "Otwórz Pracownicy i wybierz Dodaj pracownika.",
      url: "https://help.local/team",
      locale: "pl",
    },
    {
      id: "support",
      title: "Kontakt z pomocą",
      text: "Zapytaj jak dodać pracowników.",
      url: "https://help.local/support",
      locale: "pl",
    },
  ].map((doc) => ({ ...doc, sha256: createHash("sha256").update(doc.text).digest("hex") }));
  try {
    await vectors.createIndex({
      indexName: "mastra_support_docs",
      dimension: 3,
      metric: "cosine",
      buildIndex: false,
    });
    const search = new PgSupportDocumentationSearch({
      vectors,
      embed,
      embeddingModel: "synthetic",
      indexName: "mastra_support_docs",
      maxNewChunks: 10,
    });
    const signal = AbortSignal.timeout(5000);
    await search.index({ documents, signal });
    await search.index({ documents, signal });
    expect(embed).toHaveBeenCalledTimes(1);
    const owner = { userId: "alice", organizationId: "acme" };
    const results = await search.search({
      owner,
      query: "Jak dodać pracowników?",
      documents,
      signal,
    });
    expect(results[0].documentId).toBe("employee");
    expect(results[0].excerpt).toContain("Dodaj pracownika");
    expect(embed).toHaveBeenLastCalledWith(expect.objectContaining({ purpose: "query", owner }));
    const starts: AttemptStart[] = [];
    const admit = jest.fn(async () => {});
    const runtime = new ManagedModels(
      createOpenRouter({
        apiKey: "synthetic",
        fetch: async () =>
          Response.json({
            object: "list",
            model: "synthetic",
            data: [{ object: "embedding", embedding: [1, 0, 0], index: 0 }],
            usage: { prompt_tokens: 2, total_tokens: 2 },
          }),
      }),
      {
        async start(row) {
          starts.push(row);
        },
        async finish() {},
      },
      {},
      admit
    );
    const { search: managedSearch } = createSupportProviders({
      ai: {
        models: runtime,
        agentObject: async () => {
          throw Error("Unexpected agent generation");
        },
        generateObject: async () => {
          throw Error("Unexpected text generation");
        },
      },
      vectors,
      models: {
        assistant: {
          model: "fixture",
          search: {
            embeddingModel: "synthetic",
            indexName: "mastra_support_docs",
            maxNewChunks: 10,
          },
        },
      },
    });
    if (!managedSearch) throw new Error("Missing documentation search provider");
    const standalone = await managedSearch.search({
      owner,
      query: "pracownik",
      documents,
      signal,
    });
    expect(standalone[0].documentId).toBe("employee");
    const attribution = { kind: "user" as const, ...owner };
    expect(starts[0]).toMatchObject({ feature: "support.documentation.query", attribution });
    await runtime.operation(attribution, "support.answer", async () => {
      const expected = runtime.current().id;
      await managedSearch.search({ owner, query: "pracownik", documents, signal });
      expect(starts[1].operationId).toBe(expected);
    });
    expect(admit).toHaveBeenCalledTimes(2);
    const filtered = await search.search({
      owner,
      query: "Zaproszenie do zespołu",
      documents: [documents[1]],
      signal,
    });
    expect(filtered.map((result) => result.documentId)).toEqual(["support"]);
    // Interrupt after a persisted batch, then resume only the missing section.
    const text = "Guide section ".repeat(3800);
    const large = {
      ...documents[0],
      text,
      sha256: createHash("sha256").update(text).digest("hex"),
    };
    let batches = 0;
    const resumedEmbed = jest.fn(async ({ texts }: { texts: readonly string[] }) => {
      if (++batches === 2) throw new Error("Synthetic second-batch interruption");
      return texts.map(() => [1, 0, 0]);
    });
    const resumable = new PgSupportDocumentationSearch({
      vectors,
      embed: resumedEmbed,
      embeddingModel: "resumable",
      indexName: "mastra_support_docs",
      maxNewChunks: 40,
    });
    await expect(resumable.index({ documents: [large], signal })).rejects.toThrow("second-batch");
    await resumable.index({ documents: [large], signal });
    expect(resumedEmbed.mock.calls.map(([input]) => input.texts.length)).toEqual([32, 2, 2]);
  } finally {
    await vectors.disconnect();
    await pool.query(`DROP SCHEMA IF EXISTS "${namespace}" CASCADE`);
    await pool.end();
  }
});
