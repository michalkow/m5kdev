# Upload and open a file

All clients follow the same three steps. Authorize the upload, send the bytes to the returned URL, then confirm the object exists. The React and Expo hook performs all three for you.

## Upload from a typed client

This example uses a signed-in tRPC client named `client` and a browser `File`
named `image`. It uploads to the active organization. For a personal upload,
use `client.file.user` for both procedure calls.

```ts
const { fileId, url } = await client.file.initiate.mutate({
  originalName: image.name,
  contentType: image.type,
  sizeBytes: image.size,
});
const uploaded = await fetch(url, {
  method: "PUT",
  headers: { "Content-Type": image.type },
  body: image,
});
if (!uploaded.ok) throw new Error(`Upload failed (${uploaded.status})`);
await client.file.finalize.mutate({ fileId });
```

`initiate` creates a pending row. Send exactly the content type you declared
and allow the browser origin to PUT to storage. After `finalize` succeeds the
row is uploaded and ready to read. Save `fileId` on your domain record.

## Open the file

For a browser with a session cookie, link to `/files/{fileId}` on the API
origin. File checks read access and redirects to a short-lived URL.
For an API-key client, call `file.getDownloadUrl` with `{ fileId }` and use
the returned `url` before `expiresAt`.

## Recover an interrupted upload

If the PUT succeeded but the finalize response was lost, retry finalize with
the same id. An already uploaded file succeeds again. If storage confirms the
object is missing, finalize marks the row failed. Start a new upload.
[Configure storage, retention and deletion](./backend.md)
