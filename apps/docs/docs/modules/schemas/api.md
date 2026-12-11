---
sidebar_label: API reference
---

# List schema API reference

[Convert a filter](./index.md#convert-a-filter-to-a-match-query) to use
the same search controls with either input shape.

| Input | Use for | Predicates |
| --- | --- | --- |
| `querySchema` / `QueryInput` | Table controls and URL state | `filters` with a column, type, method and value |
| `matchQuerySchema` / `MatchQueryInput` | Programmatic queries and nested groups | `match` with field operators and logical groups |

## List input and output

Import these symbols from `@m5kdev/commons/modules/schemas/query.schema`.

| Export | Accepted value or result |
| --- | --- |
| `querySchema` | Object with optional `page`, `limit`, `sort`, `order`, `q` and `filters`. The schema supplies no pagination defaults. |
| `filterSchema` | `{ columnId, type, method, value, valueTo?, endColumnId? }`. Value may be a string, number, boolean or string array. |
| `filtersSchema` | Array of filters. The corresponding types are `QueryFilter` and `QueryFilters`. |
| `queryListOutput(rowSchema)` | Zod schema for `{ rows: Row[], total: number }`. The total counts matching rows across pages. |

## Match input

`@m5kdev/commons/modules/schemas/queryMatch` exports `matchQuerySchema`,
`queryMatchSchema` for the predicate alone, and `queryFiltersToMatch(filters)`.
The converter returns `{}` for absent or empty filters, one field predicate
for a single filter, or an `$and` group for multiple filters. Parsing a Match
document checks its shape. The repository checks the actual columns and
operators. [Supported operators](../../guides/list-query-and-match-query.md)
