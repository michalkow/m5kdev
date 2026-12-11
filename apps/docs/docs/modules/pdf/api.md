---
sidebar_label: API reference
---

# PDF API reference

## `pdf.convertToText(url)`

Import `PdfModule` from `@m5kdev/module-pdf` and inject its `pdf` service.
[Read a private File](./index.md#read-a-private-file)

| Contract | Details |
| --- | --- |
| Input | A string URL reachable by the server. Use a trusted source or an authorized File download URL. |
| Return | `ServerResultAsync<string>` with the parser's combined text. Page objects and metadata stay inside the parser. |
| Failure | Check `isErr()` for retrieval or parsing failures. If a signed URL expired, request a fresh URL before retrying. |
| Storage | The caller decides where to store the text and how to associate it with the original File. |
