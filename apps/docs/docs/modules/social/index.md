---
sidebar_label: Social publishing
---

# Publish to a connected account

Publish a LinkedIn post on behalf of a signed-in user who has linked their account through Connection.

## Register the providers

Add `@m5kdev/module-social` at the framework release. In the existing app
module array, register File and both LinkedIn adapters. File requires Auth,
which in turn requires Email.

```ts
import { createBackendApp } from "@m5kdev/backend/app";
import { ConnectModule } from "@m5kdev/backend/modules/connect/connect.module";
import { FileModule } from "@m5kdev/backend/modules/file/file.module";
import { createLinkedInProvider } from "@m5kdev/backend/modules/connect/connect.linkedin";
import { SocialModule } from "@m5kdev/module-social";
import { createLinkedInSocialProvider } from "@m5kdev/module-social/social.linkedin";

createBackendApp(config, [
  ...existingModules,
  new SocialModule([createLinkedInSocialProvider()]),
  new ConnectModule([createLinkedInProvider()]),
  new FileModule(),
]);
```

Here `existingModules` includes the configured Auth and Email modules.
Use the same LinkedIn credentials for linking and publishing.
[Connect LinkedIn](../connect/index.md#linkedin)

## Publish a post

```ts
const result = await this.service.social.postToProvider(
  "linkedin",
  { text: "Our release is live.", visibility: "PUBLIC" },
  { actor },
);
if (result.isErr()) return result;
const publishedId = result.value.shareUrn;
```

The service finds the user's latest matching connection and refreshes the
token if needed. An unknown adapter returns `BAD_REQUEST`. A user with no
linked account gets `NOT_FOUND` and needs to finish linking before retrying.
To support another network, implement `SocialProvider` and register its adapter.

## Attach a document

Use a storage path your service has authorized the actor to publish. The
LinkedIn adapter accepts one asset per post. To share a PDF, replace the
text-only input above with this object.

```ts
import { socialPostInputSchema } from "@m5kdev/module-social/social.dto";

const input = socialPostInputSchema.parse({
  text: "Read the release notes.",
  media: [{ s3Path: releaseNotesPath, mediaType: "document", title: "Release notes" }],
});
```

The schema supplies public visibility. Save the returned share id when
available so the app can associate the provider post with the release.

<span id="service-reference" />

[Social publishing API reference](./api.md)
