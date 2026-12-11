# Choose accepted file types

Use the same MIME type list in the file picker and the server. With the default File configuration, import the list from Commons.

```tsx
import { fileTypes } from "@m5kdev/commons/modules/file/file.constants";

const imageAccept = fileTypes.image.mimetypes.join(",");

export function ImageInput() {
  return <input type="file" accept={imageAccept} />;
}
```

## Defaults

| Type | MIME types | Extensions |
| --- | --- | --- |
| `image` | `image/jpeg`, `image/png`, `image/jpg`, `image/webp` | `jpg`, `jpeg`, `png`, `webp` |
| `video` | `video/mp4`, `video/mov`, `video/avi`, `video/mkv`, `video/webm` | `mp4`, `mov`, `avi`, `mkv` |
| `audio` | `audio/mp3`, `audio/wav`, `audio/m4a`, `audio/webm` | `mp3`, `wav`, `m4a`, `webm` |


## Allow another type

To allow PDF documents in addition to the defaults, pass a shared map to the
File module and use it to configure the picker:

```ts
const acceptedTypes = {
  ...fileTypes,
  document: { mimetypes: ["application/pdf"], extensions: ["pdf"] },
};
```

`new FileModule({ fileTypes: acceptedTypes })` replaces the default map.
The server checks MIME types on initiate and on in-process writes. [Configure File](./backend.md)
