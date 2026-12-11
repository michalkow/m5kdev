---
sidebar_label: Temporary storage
---

# Temporary upload storage

Use a File id for content your app needs after the current process or deployment ends.

| Content | Location and lifetime |
| --- | --- |
| Local File uploads | With `APP_ENV=local`, the File module writes objects under the OS temporary directory in `m5kdev-file-s3` and serves a local S3-compatible route. |
| Deployed File uploads | The [File module](../file/backend.md) writes to the configured S3-compatible bucket. |
| Converted media | The [Video module](../video/index.md) creates an `uploads` working directory for its ffmpeg output. Its service returns a local path. |

For a media export that users can download later, read the converted bytes
and persist them with File before handing the result to the user.
