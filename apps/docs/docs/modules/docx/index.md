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

## Import a private upload

For an app that stores documents with File, add the Word MIME type to the
[accepted types](../file/shared.md#allow-another-type). In the service that
owns the import, authorize access to the uploaded File before reading its bytes.

```ts
const source = await this.service.file.getObject({ fileId });
if (source.isErr()) return source;
const converted = await this.service.docx.convertToMarkdown(source.value.body);
if (converted.isErr()) return converted;
const preview = converted.value.slice(0, 500);
```

Display the preview before replacing the editor contents. A heading or
list in the document becomes Markdown that the editor can render.

<span id="service-reference" />

[Word document API reference](./api.md)
