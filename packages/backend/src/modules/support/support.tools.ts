import type {
  SupportDocumentationSearch,
  SupportDocumentationSource,
  SupportDocumentationTools,
  SupportUsageOwner,
} from "./support.types";

export class SupportExecutionLimitError extends Error {
  constructor(readonly reason: "usage-limit" | "ai-input-too-large") {
    super(reason);
  }
}

/** Tools can see only the server-selected release, experience and locales. */
export function createSupportDocumentationTools(input: {
  owner: SupportUsageOwner;
  documents: readonly SupportDocumentationSource[];
  search?: SupportDocumentationSearch;
  signal: AbortSignal;
  maxCharacters: number;
  validateContext(): Promise<boolean>;
}): {
  tools: SupportDocumentationTools;
  sources: Map<string, SupportDocumentationSource>;
  readonly failure: "ai-input-too-large" | null;
} {
  const sources = new Map<string, SupportDocumentationSource>();
  const found = new Set<string>();
  let searches = 0;
  let reads = 0;
  let characters = 0;
  let failure: "ai-input-too-large" | null = null;
  async function check(): Promise<void> {
    input.signal.throwIfAborted();
    if (failure) throw new SupportExecutionLimitError(failure);
    if (!(await input.validateContext())) throw new Error("Support documentation context changed");
  }
  function record<T>(value: T): T {
    characters += JSON.stringify(value).length;
    if (characters > input.maxCharacters) {
      failure = "ai-input-too-large";
      throw new SupportExecutionLimitError(failure);
    }
    return value;
  }
  return {
    sources,
    get failure() {
      return failure;
    },
    tools: {
      async search(query) {
        await check();
        if (++searches > 3 || !query.trim() || query.length > 1000)
          throw new Error("Invalid Support documentation search");
        const matches = input.search
          ? await input.search.search({
              owner: input.owner,
              query,
              documents: input.documents,
              signal: input.signal,
            })
          : input.documents.map((document) => ({
              documentId: document.id,
              excerpt: document.text.slice(0, 1000),
            }));
        await check();
        const result = [];
        const returned = new Map<string, SupportDocumentationSource>();
        for (const match of matches.slice(0, 5)) {
          const document = input.documents.find((document) => document.id === match.documentId);
          if (!document) continue;
          const start = document.text.indexOf(match.excerpt);
          if (start < 0) continue;
          returned.set(document.url, document);
          result.push({
            documentId: document.id,
            title: document.title,
            url: document.url,
            excerpt: document.text.slice(start, start + 500),
          });
        }
        record(result);
        for (const match of result) {
          found.add(match.documentId);
        }
        for (const [url, document] of returned) sources.set(url, document);
        return result;
      },
      async read(documentId, offset = 0) {
        await check();
        if (++reads > 6 || !Number.isInteger(offset) || offset < 0)
          throw new Error("Invalid Support documentation read");
        const document = found.has(documentId)
          ? input.documents.find((document) => document.id === documentId)
          : undefined;
        if (!document || offset >= document.text.length) return null;
        const end = Math.min(offset + 3000, document.text.length);
        const result = record({
          ...document,
          text: document.text.slice(offset, end),
          nextOffset: end < document.text.length ? end : null,
        });
        sources.set(document.url, document);
        return result;
      },
    },
  };
}
