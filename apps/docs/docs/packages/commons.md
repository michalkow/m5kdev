# @m5kdev/commons

Import a shared schema or constant when the server and a client need to agree on the same value.

```ts
import { fileTypes } from "@m5kdev/commons/modules/file/file.constants";

const acceptedImages = fileTypes.image.mimetypes.join(",");
```

A browser can pass `acceptedImages` to a file input. The File module uses the
same MIME types by default when validating an upload. If the app customizes
that list, use its configured types in both places. [File contracts](../modules/file/shared.md)

| Contract | Where to use it |
| --- | --- |
| [List and Match schemas](../modules/schemas/index.md) | Validate pagination, sorting and filters |
| [Notification kinds](../modules/notification/index.md) | Give senders and preference screens the same channel choices |
| [Experience](../modules/app/index.md#experiences) | Share the public product identity and canonical origins |
