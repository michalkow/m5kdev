---
sidebar_label: PDF
---

# Extract text from a PDF

Give the optional PDF module a readable PDF URL and use the extracted text in an import or search index.

## Register the parser

Pin `@m5kdev/module-pdf` in the workspace catalog and add it to the server.
Include its module in the existing `createBackendApp` array:

```ts
import { PdfModule } from "@m5kdev/module-pdf";

const pdf = new PdfModule();
```

## Read the text

Inside an app service with the module’s `pdf` service injected:

```ts
const result = await this.service.pdf.convertToText(url);
if (result.isErr()) return result;
const text = result.value;
```

## Read a private File

Enable PDFs in the [File allowlist](../file/shared.md#allow-another-type).
From the owning service, use its authenticated procedure context to request
a fresh URL immediately before parsing.

```ts
const download = await this.service.file.getDownloadUrl({ fileId }, ctx);
if (download.isErr()) return download;
const parsed = await this.service.pdf.convertToText(download.value.url);
if (parsed.isErr()) return parsed;
const preview = parsed.value.trim().slice(0, 500);
```

Show the preview before importing. If a scanned document has no usable text
layer, the app may need an OCR step. To index the extracted text, pass the
full string to [Embed a document](../ai/embeddings.md).

<span id="service-reference" />

[PDF API reference](./api.md)
