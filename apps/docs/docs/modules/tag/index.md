---
sidebar_label: Tags
---

# Tags

Give records a shared vocabulary, then query which tags are attached to a particular record.

## Attach a tag

Add `new TagModule()` from `@m5kdev/backend/modules/tag/tag.module` to an app
with Auth, export the Tag tables in the app schema and migrate locally.
In the default namespace, call `tag.link` with the id of an existing tag and
the resource it describes. For example, the input for a post is:

```ts
const link = { tagId, resourceType: "post", resourceId: postId };
```

The link lives in `taggings`. The definition in `tags` can be reused across
many posts. Use `assignableTo` to restrict the kinds of resources a tag labels.

## Procedures

| Procedure | Description |
| --- | --- |
| `tag.list` | List tags (supports `assignableTo` filtering) |
| `tag.listTaggings` | List taggings for a `resourceType` and optional `resourceIds` |
| `tag.create` / `tag.update` / `tag.delete` | Tag CRUD |
| `tag.link` / `tag.unlink` | Attach or detach a tag from a resource |

Service-only helpers: `linkBulk(data[])` links many tags at once and `set(data[])`
replaces a resource's tags.

## Shared Support tags

Personal tags follow their owner’s grants. Support uses a separate
`scope: "support"` for its platform-wide taxonomy. Platform admins manage
these tags through [Support](../support/index.md). Ordinary Tag lists return
the personal scope. Set `namespace` or `grants` on the module instance when
your app uses another router name or permission map.
