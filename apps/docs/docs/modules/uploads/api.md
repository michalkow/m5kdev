---
sidebar_label: API reference
---

# Temporary storage API reference

[Save a converted clip](./index.md#save-a-converted-clip) by passing the
local output of Video to the inventory managed by File.

## Paths, bytes and ids

| Call | Input | Success value |
| --- | --- | --- |
| `video.cut(file, start, end)` | Local video and start and stop times in seconds. | Result with a local MP4 path. [Video conversions](../video/api.md) |
| `file.putObject(input)` | Node Buffer in `body`, `originalName`, `contentType` and owner ids. A personal file uses `userId`. For an organization supply `memberId` and `organizationId` together. | Result with the uploaded File row. Persist its `id`. |
| `file.getObject({ fileId })` | Server caller that has authorized the read. | Result with the Buffer in `body` and the File id. |
| `file.user.getDownloadUrl` / `file.getDownloadUrl` | Personal or organization query with a File locator. | `{ url, expiresAt }`. [File procedures and errors](../file/api.md) |

## Storage locations

| Content | Location and lifetime |
| --- | --- |
| Local File uploads | With `APP_ENV=local`, the File module writes objects under the OS temporary directory in `m5kdev-file-s3` and serves a local S3-compatible route. |
| Deployed File uploads | The [File module](../file/backend.md) writes to the configured S3-compatible bucket. |
| Converted media | The [Video module](../video/index.md) creates an `uploads` working directory for its ffmpeg output. Its service returns a local path. |
