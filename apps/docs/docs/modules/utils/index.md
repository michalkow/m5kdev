---
sidebar_label: Query helpers
---

# Build a database query

Use the Kernel helpers when a repository needs to build its own Drizzle query. Standard lists can use the built-in repository methods directly.

## Query a table

Inside a repository, pass validated list input to `queryList` and name the
columns searched by `q`. For example, a Posts repository can return:

```ts
return this.queryList(input, { globalSearchColumns: ["title", "content"] });
```

The result contains `rows` for the requested page and the total matching count.
Use `matchList` for a column-keyed Match query. Keep ownership restrictions in the
service procedure and pass the scoped input to the repository.

## Helpers for custom queries

For a custom Posts query, select only the fields used by a search picker.
Inside a repository with an organization id supplied by the owning service,
combine that scope with the search condition before querying.

```ts
import { getGlobalSearchCondition } from "@m5kdev/backend/base/getGlobalSearchCondition";
import { and, eq, isNull } from "drizzle-orm";

const posts = this.table;
const search = getGlobalSearchCondition(input.q, [posts.title, posts.content]);
return this.throwableQuery(() =>
  this.orm.select({ id: posts.id, title: posts.title }).from(posts)
    .where(and(eq(posts.organizationId, organizationId), isNull(posts.deletedAt), search))
    .limit(10)
);
```

Blank search text still limits results to the organization’s undeleted posts. A search for
`50%` matches the literal percent sign. Add any other visibility conditions
your resource requires. [Query helper API reference](./api.md)
