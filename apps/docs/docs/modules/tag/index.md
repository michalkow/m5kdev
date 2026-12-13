---
sidebar_label: Tags
---

# Tags

Give records a shared vocabulary, then query which tags are attached to a particular record.

## Attach a tag

Add `new TagModule()` from `@m5kdev/backend/modules/tag/tag.module` to an app
with Auth, export the Tag tables in the app schema and migrate locally.

With a signed-in tRPC client and an existing `postId`, create the label once
and attach it to the post. Reuse its id to label another post.

```ts
const review = await client.tag.create.mutate({
  name: "Needs review",
  color: "#b45309",
  assignableTo: ["post"],
});
const link = { tagId: review.id, resourceType: "post", resourceId: postId };
const tagging = await client.tag.link.mutate(link);
```

`review.id` identifies the reusable label. `tagging.id` identifies this one
attachment. A picker can request `client.tag.list.query({ assignableTo: "post" })`
to show labels intended for posts.

## Show and remove a label {#procedures}

```ts
const links = await client.tag.listTaggings.query({ resourceType: "post" });
const postTagIds = links.filter((item) => item.resourceId === postId).map((item) => item.tagId);
```

Use those ids to select labels from the picker. When the reader removes the
label, call `client.tag.unlink.mutate(link)` and refresh the links. The label
remains available to other posts. [Tag API reference](./api.md)

## Shared Support tags

Personal tags follow their owner’s grants. Support uses a separate
`scope: "support"` for its platform-wide taxonomy. Platform admins manage
these tags through [Support](../support/index.md). Ordinary Tag lists return
the personal scope. Set `namespace` or `grants` on the module instance when
your app uses another router name or permission map.
