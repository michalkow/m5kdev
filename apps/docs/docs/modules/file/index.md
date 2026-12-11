---
sidebar_label: Files
---

# Files

Upload bytes, save a File id on your record and open the file again after the upload URL expires.

A File consists of an inventory row and an object in storage. The row carries
ownership, metadata and status. Access to the parent record alone does not grant
access to the File.

| Task | Use |
| --- | --- |
| [Upload and open a file](./flow.md) | The three steps every client follows |
| [Upload from React or Expo](./frontend.md) | `useS3Upload`, progress and download links |
| [Configure storage and permissions](./backend.md) | Buckets, allowed types, personal and organization procedures, deletion |
| [Choose accepted file types](./shared.md) | MIME types and extensions for input controls |

Use `file.user.*` for personal files such as avatars. Use `file.*` for files
belonging to the active organization. Keep the File id across requests and
resolve a fresh URL when a reader opens it.

[File API reference](./api.md) lists the inputs and results for each procedure,
the service methods for working with bytes and the authenticated download route.
