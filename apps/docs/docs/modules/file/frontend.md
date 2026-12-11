# Upload from React or Expo

Use `useS3Upload` under the app configuration, session and tRPC providers. The hook returns a durable File id after it uploads and finalizes the bytes.

## Upload a browser file

```tsx
import { useS3Upload } from "@m5kdev/frontend/modules/file/hooks/useS3Upload";

export function ImageUploader() {
  const { upload, progress, status, error } = useS3Upload({ scope: "organization" });

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        const input = event.currentTarget.elements.namedItem("file");
        const file = input instanceof HTMLInputElement ? input.files?.[0] : undefined;
        if (!file) return;
        try {
          const fileId = await upload(file);
          console.log(fileId);
        } catch {
          // The hook exposes the upload error in the output below.
        }
      }}
    >
      <input name="file" type="file" />
      <button type="submit">Upload</button>
      <output>{status === "uploading" ? `${progress}%` : error}</output>
    </form>
  );
}
```

Use `status`, `progress` and `error` to show the current state. The promise
rejects on failure. Store the returned id on the record that owns the image.
Set `scope: "user"` for a personal avatar. The default organization scope uses
the active membership. The server checks its configured [file types](./shared.md).

## Upload a native asset

Inside a React Native component, pass the selected asset's URI, name, MIME type
and size to the same hook:

```ts
const { upload } = useS3Upload({ scope: "user" });
const uploadAvatar = () => upload({
  uri: asset.uri, name: "avatar.jpg", type: "image/jpeg", size: asset.fileSize,
});
```

## Download a file {#download}

```tsx
import { fileCookieDownloadUrl } from "@m5kdev/frontend/modules/file/hooks/useS3DownloadUrl";
import { useAppConfig } from "@m5kdev/frontend/modules/app/hooks/useAppConfig";

export function FileOpenLink({ fileId }: { fileId: string }) {
  const { serverUrl } = useAppConfig();
  return <a href={fileCookieDownloadUrl(serverUrl, fileId)}>Open</a>;
}
```

The browser link uses the session cookie. For clients without cookies,
`useFileDownloadUrl` calls the tRPC download procedure. Resolve a fresh URL
when displaying the file. `fileDisplayUrl` also accepts an HTTP(S) avatar URL
returned by an OAuth provider.
