---
sidebar_label: API reference
---

# Word document API reference

## `docx.convertToMarkdown(buffer)`

Import `DocxModule` from `@m5kdev/module-docx` and inject its `docx` service
into the importer. [Convert a private upload](./index.md#import-a-private-upload)

| Contract | Details |
| --- | --- |
| Input | A Node.js `Buffer` containing the original `.docx` bytes. For a File object pass `value.body`. |
| Return | `ServerResultAsync<string>` with the converted Markdown. |
| Conversion | The service converts Word content to HTML and then to Markdown. Page layout and visual styling can change. |
| Failure | The Result carries the error from either conversion step. Inspect it before writing to the destination record. |
