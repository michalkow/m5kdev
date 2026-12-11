---
sidebar_label: List schemas
---

# List input and output schemas

Use the same collection contract from the tRPC boundary to the table that renders its rows.

```ts
import { querySchema } from "@m5kdev/commons/modules/schemas/query.schema";

const input = querySchema.parse({ page: 1, limit: 20, q: "release" });
```

| Input | Use for | Predicates |
| --- | --- | --- |
| `querySchema` / `QueryInput` | Table controls and URL state | `filters` with a column, type, method and value |
| `matchQuerySchema` / `MatchQueryInput` | Programmatic queries and nested groups | `match` with field operators and logical groups |

Both support pagination, sort and search. Use `queryListOutput(rowSchema)` for
a result containing `rows` and `total`. DTOs built with `createZodSchemas(table)`
expose the inputs as `input.list` and `input.matchList`.

Convert UI filters with `queryFiltersToMatch` from
`@m5kdev/commons/modules/schemas/queryMatch`. See [query operators and
examples](../../guides/list-query-and-match-query.md) and [table hooks](../table/index.md).
