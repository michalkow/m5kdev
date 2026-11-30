---
sidebar_position: 10
---

# Tag module

The tag module provides generic, polymorphic tagging: named tags plus a
`taggings` join table that can link a tag to any resource type in your app.

## Package map

| Package | What it owns |
| --- | --- |
| `@m5kdev/commons` | Tag schemas (create, update, link, delete, list). |
| `@m5kdev/backend` | `TagModule`: `tags` and `taggings` tables, DTOs, repository, permissioned service, tRPC router. |

## Registration

```ts
import { createBackendApp } from "@m5kdev/backend/app";
import { TagModule } from "@m5kdev/backend/modules/tag/tag.module";

createBackendApp(config, [new TagModule({ namespace: "tag" })]);
```

Options: `namespace` (default `tag`) and `grants` (default `defaultTagGrants`).

## Data model

- `tags` — tag definitions, optionally scoped by what they are `assignableTo`.
- `taggings` — links `(tagId, resourceType, resourceId)`, so one tag vocabulary
  serves every taggable entity.

## Service and tRPC surface

| Procedure | Description |
| --- | --- |
| `tag.list` | List tags (supports `assignableTo` filtering) |
| `tag.listTaggings` | List taggings for a `resourceType` and optional `resourceIds` |
| `tag.create` / `tag.update` / `tag.delete` | Tag CRUD |
| `tag.link` / `tag.unlink` | Attach or detach a tag from a resource |

Service-only helpers: `linkBulk(data[])` links many tags at once and `set(data[])`
replaces a resource's tags.

## Platform Support taxonomy

Tags default to `scope: "personal"` for existing User/Member/Organization consumers.
Support creates `scope: "support"` Tags without a personal or Organization owner,
then validates that scope when assigning them to `support.case`. Only platform
admins manage this shared taxonomy through the Support service/API. Ordinary
owner-filtered Tag lists and links do not expose it. Include the additive
`tags.scope` column (`text NOT NULL DEFAULT 'personal'`) when upgrading an
existing consumer. See
[Auth lifecycle, File seal columns, and Tag scope in 0.46.0](/guides/v0.46.0-lifecycle-columns-migration).
