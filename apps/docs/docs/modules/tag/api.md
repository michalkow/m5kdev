---
sidebar_label: API reference
---

# Tag API reference

All calls require a signed-in actor. Pass a tag id to edit its definition.
Pass a tag id **and** a resource identity to edit an attachment.

| Procedure | Input | Success value |
| --- | --- | --- |
| `tag.list` | [List query](../../guides/list-query-and-match-query.md) and optional `assignableTo` resource type. | `{ rows, total }` of tag definitions. |
| `tag.listTaggings` | `{ resourceType }` to read the visible links for that type. | Array of taggings, each with a tag id and a resource id. |
| `tag.create` | Required `name` and `color`. Optional `assignableTo` array, `parentId`, `type`, or scope ids. The service derives ownership from the actor. | Created tag. |
| `tag.update` | `id` and the definition fields to change, such as `name`, `color` or `assignableTo`. | Updated tag. |
| `tag.link` / `tag.unlink` | `{ tagId, resourceType, resourceId }`. | Link returns the tagging. Unlink returns the tag. |
| `tag.delete` | `{ id }`. | `{ id }`. |

## Service methods

`linkBulk(data)` accepts an array of `{ tagId, resourceType, resourceId }`
links and returns the associated tag definitions in a Result. `set(data)`
replaces links for the first resource id in the array. Supply one resource
per call. An empty array leaves the existing links in place. Authorize the
resources in the calling service before either operation.

For a single attachment, the signed-in `link` and `unlink` procedures check
the tag owner and return `FORBIDDEN` if the tag is unavailable to that actor.
[Attach and remove a tag](./index.md#attach-a-tag)
