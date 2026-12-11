---
sidebar_label: Embed a document
---

# Embed a document

Use `embedDocument` when you need both searchable text chunks and their vectors.
For a single search phrase, use `embed`. Both calls take trusted attribution
and return a Result. In this example, `articleText` is plain text your service
has already authorized the caller to read.

```ts
const document = await this.service.ai.embedDocument(articleText, {
  kind: "user", userId: actor.userId, organizationId: actor.organizationId,
});
if (document.isErr()) return document;
const { chunks, embeddings } = document.value;
const passages = chunks.map((chunk, index) => ({
  text: chunk.text,
  vector: embeddings[index],
}));
```

The default recursive splitter uses a maximum size of 512, an overlap of 50
and a newline separator. Pass chunking options as the third argument to change
that policy. Extract text from a [PDF](../pdf/index.md) or
[Word document](../docx/index.md) before calling the service.

## Write directly to an index

If the goal is to persist the document, call `upsertEmbedDocument` once. It
performs the chunking and embedding itself. In a service with the app's vector
store configured, `indexName` names the prepared index and `embeddingModel`
is the model used for that index.

```ts
const stored = await this.service.ai.upsertEmbedDocument({
  indexName, model: embeddingModel, value: articleText,
  metadata: { articleId },
  attribution: { kind: "organization", organizationId },
});
if (stored.isErr()) return stored;
const vectorIds = stored.value;
```

Keep the embedding model, dimensions and distance metric consistent between
indexing and search. Moving to a different vector space requires re-embedding.
[Embedding signatures](./api.md#embeddings-and-storage)
