import { createSupportDocumentationTools } from "../support.tools";

const document = {
  id: "employee",
  title: "Zespół",
  url: "https://help.local/team",
  text: "Dodaj pracownika.",
  sha256: "synthetic",
  locale: "pl",
};

it("keeps forged results and unsearched documents outside the agent's evidence", async () => {
  let active = true;
  const { tools, sources } = createSupportDocumentationTools({
    documents: [document],
    owner: { userId: "alice", organizationId: "acme" },
    signal: AbortSignal.timeout(1000),
    maxCharacters: 10000,
    validateContext: async () => active,
    search: {
      index: async () => {},
      search: async () => [
        { documentId: "foreign", excerpt: "Private staff note" },
        { documentId: "employee", excerpt: "Forged text" },
        { documentId: "employee", excerpt: document.text },
      ],
    },
  });
  expect(await tools.read("employee")).toBeNull();
  expect(await tools.search("pracownik")).toEqual([
    {
      documentId: "employee",
      title: "Zespół",
      url: "https://help.local/team",
      excerpt: document.text,
    },
  ]);
  expect(await tools.read("employee")).toMatchObject(document);
  expect([...sources.keys()]).toEqual([document.url]);
  expect(await tools.read("foreign")).toBeNull();
  active = false;
  await expect(tools.read("employee")).rejects.toThrow("context changed");
});

it("does not authorize a citation when its tool output exceeds the input allowance", async () => {
  const execution = createSupportDocumentationTools({
    documents: [document],
    owner: { userId: "alice", organizationId: "acme" },
    signal: AbortSignal.timeout(1000),
    maxCharacters: 1,
    validateContext: async () => true,
  });
  await expect(execution.tools.search("pracownik")).rejects.toThrow("ai-input-too-large");
  expect(execution.failure).toBe("ai-input-too-large");
  expect(execution.sources.size).toBe(0);
  await expect(execution.tools.read("employee")).rejects.toThrow("ai-input-too-large");
});
