---
sidebar_label: Temporary storage
---

# Temporary upload storage

Use a File id for content your app needs after the current process or deployment ends.

## Save a converted clip

A Video conversion returns a path on the worker that ran ffmpeg. In the
same worker, read the finished clip and save it through File. Here
`inputPath` is a local video the user is authorized to process and `userId`
comes from the trusted job context. The app has registered Video and File.

```ts
import { readFile } from "node:fs/promises";

const clip = await this.service.video.cut(inputPath, 5, 15);
if (clip.isErr()) return clip;

const saved = await this.service.file.putObject({
  userId,
  originalName: "preview.mp4",
  contentType: "video/mp4",
  body: await readFile(clip.value),
});
if (saved.isErr()) return saved;
const previewFileId = saved.value.id;
```

Save `previewFileId` with the report. Release the worker's temporary file
once the upload and record update succeed. If a separate worker needs the
clip, send the id in its payload and have it authorize the read.

## Offer a download

For a personal clip, call
`client.file.user.getDownloadUrl.query({ fileId: previewFileId })` when the
viewer opens it. Use the returned URL before `expiresAt`. Request a fresh URL
the next time the viewer opens the report.

[Temporary storage API reference](./api.md)
