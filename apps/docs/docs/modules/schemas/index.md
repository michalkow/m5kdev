---
sidebar_label: List schemas
---

# List input and output schemas

Use the same collection contract from the tRPC boundary to the table that renders its rows.

```ts
import { querySchema } from "@m5kdev/commons/modules/schemas/query.schema";

const input = querySchema.parse({ page: 1, limit: 20, q: "release" });
```

## Convert a filter to a Match query

Use List input for a table and Match input for a programmatic query. This
example takes the search controls from the first example and adds a title
filter. Import both helpers from the shared package.

```ts
import { matchQuerySchema, queryFiltersToMatch } from "@m5kdev/commons/modules/schemas/queryMatch";

const match = queryFiltersToMatch([
  { columnId: "title", type: "string", method: "contains", value: "draft" },
]);
const request = matchQuerySchema.parse({ ...input, match });
```

`request.match` is `{ title: { $contains: "draft" } }`. The search string
`release` still applies across the repository's configured search columns.
[Schema API reference](./api.md)

Both support pagination, sort and search. Use `queryListOutput(rowSchema)` for
a result containing `rows` and `total`. DTOs built with `createZodSchemas(table)`
expose the inputs as `input.list` and `input.matchList`.

See [query operators and examples](../../guides/list-query-and-match-query.md)
and [table hooks](../table/index.md).
