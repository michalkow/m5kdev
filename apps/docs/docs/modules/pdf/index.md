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

For private uploads, obtain an authorized,
short-lived URL through [File](../file/backend.md) just before parsing.

## Service reference

| Method | Input | Success value |
| --- | --- | --- |
| `pdf.convertToText(url)` | URL the server can fetch. | Extracted text as a string inside a service Result. |
