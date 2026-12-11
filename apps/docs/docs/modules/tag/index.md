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

All calls require a signed-in actor. Pass a tag id to edit its definition.
Pass a tag id **and** a resource identity to edit an attachment.

| Procedure | Input | Success value |
| --- | --- | --- |
| `tag.list` | [List query](../../guides/list-query-and-match-query.md) and optional `assignableTo` resource type. | `{ rows, total }` of tag definitions. |
| `tag.listTaggings` | `{ resourceType }` to read the visible links for that type. | Array of taggings, each with a tag id and a resource id. |
| `tag.create` | Required `name` and `color`. Optional `assignableTo` array, `parentId`, `type`, scope ids or a resource to attach. | Created tag. |
| `tag.update` | `id` and the definition fields to change, such as `name`, `color` or `assignableTo`. | Updated tag. |
| `tag.link` / `tag.unlink` | `{ tagId, resourceType, resourceId }`. | Link returns the tagging. Unlink returns the tag. |
| `tag.delete` | `{ id }`. | `{ id }`. |

Service-only helpers: `linkBulk(data[])` links many tags at once and `set(data[])`
replaces a resource's tags.

## Shared Support tags

Personal tags follow their owner’s grants. Support uses a separate
`scope: "support"` for its platform-wide taxonomy. Platform admins manage
these tags through [Support](../support/index.md). Ordinary Tag lists return
the personal scope. Set `namespace` or `grants` on the module instance when
your app uses another router name or permission map.
