---
sidebar_label: Word documents
---

# Convert Word to Markdown

Use the optional Docx package to read the text and formatting of a .docx upload.

## Register the converter

Add `@m5kdev/module-docx` to your server at the framework catalog version.
Include this instance in the app’s `createBackendApp` module array:

```ts
import { DocxModule } from "@m5kdev/module-docx";

const docx = new DocxModule();
```

## Convert the bytes

Inject the module’s `docx` service into the service that owns the import.
Pass a Node.js `Buffer` containing the Word document.

```ts
const result = await this.service.docx.convertToMarkdown(buffer);
if (result.isErr()) return result;
const markdown = result.value;
```

For an uploaded document, authorize the read and get the bytes from
[File](../file/backend.md) first.

## Service reference

| Method | Input | Success value |
| --- | --- | --- |
| `docx.convertToMarkdown(buffer)` | Node Buffer with .docx bytes. | Markdown text as a string inside a service Result. |
