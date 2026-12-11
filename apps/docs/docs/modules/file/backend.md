# Configure file storage

Register File in an app with Auth and Email. Use the local object store for development and an S3-compatible bucket in deployed environments.

## Register the module

```ts
import { FileModule } from "@m5kdev/backend/modules/file/file.module";

const files = new FileModule({
  buckets: [bucketName],
  deleteAfterDays: 30,
});
```

Include `files` in the existing module array, export the File tables in the
app schema and migrate locally. Register Workflow when you want delayed purge.
With `APP_ENV=local`, the server mounts `/file-s3-mock` and stores objects on
local disk. Deployed environments use S3.

## Configure the bucket {#environment}

Configure `AWS_REGION`, `AWS_S3_BUCKET` and AWS credentials for the server.
Set `AWS_S3_ENDPOINT` for an S3-compatible provider. Allow the web origin to
PUT with the `Content-Type` header in the bucket's CORS settings. For the
local mock, allow PUT on the app API. Customize accepted content types using
the [shared allowlist](./shared.md).

## Choose an operation {#http}

For a personal upload, use `file.user`. For an organization upload, use
`file` with the workspace selected. Both follow the same
[initiate, upload and finalize steps](./flow.md). Save the returned id on
your record and request a download URL when someone opens it.

To change the display name or metadata, update the inventory record. To
replace the bytes, upload a new File. See the [File API reference](./api.md)
for client inputs, the browser download route and server methods.

## Write bytes inside a service

```ts
const put = await services.file.putObject({
  body,
  contentType: "image/png",
  originalName: "shot.png",
  userId,
  memberId,
  organizationId,
});
```

A personal write needs a user id. An organization write needs both membership
and organization ids. The successful result contains the inventory row.
File grants are independent of the referencing record's grants. The owning
service must arrange deletion when a parent is removed. Support uses a sealed
file for shared attachments and owns their redaction and deletion.

## Delete and purge

Deletion hides the row immediately and cannot be undone. Without Workflow,
File also removes the object during the request. With Workflow, the daily
`file.purge` job removes objects after `deleteAfterDays` (default 30, minimum
1) and fails pending uploads older than one day. Purge runs without emitting
a server event.
