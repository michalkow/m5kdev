---
sidebar_label: API reference
---

# Query helper API reference

[Build a custom query](./index.md#helpers-for-custom-queries). Import helpers
from `@m5kdev/backend/base/<helperName>`. The search helpers share the
`getGlobalSearchCondition` entry point.

## Repository methods

`queryList(input?, options?, tx?)` and `matchList(input?, options?, tx?)`
return a Result with `{ rows, total }`. Use `globalSearchColumns` to choose
the columns searched by `q` and `columns` to project the returned rows.
Soft-deleted rows are excluded by default when the table has `deletedAt`.
Pass the current transaction as the third argument inside a transaction.

## Drizzle helpers

| Helper | Result and defaults |
| --- | --- |
| `applyPagination(query, limit?, page?)` | Applies a limit and one-based page offset to the builder and returns it. Without a limit, page has no effect. |
| `applySorting(query, table, sort?, order?)` | Returns the ordered builder. Defaults to descending `createdAt`, falling back to `id`. An unknown sort column throws. |
| `getConditionsFromFilters(builder, filters, table)` | Adds List conditions and returns the builder. Unknown columns are skipped. The [null checks](../../guides/list-query-and-match-query.md#list-query) use the method alone for every column type. |
| `getConditionsFromMatch(builder, match, table)` | Adds the predicate on success. Returns a Result with a string error for invalid columns or operators. |
| `getGlobalSearchCondition(q, columns)` | Drizzle SQL combining case-insensitive substring matches with OR. Returns `undefined` for blank text or no columns. |
| `pushGlobalSearch(builder, q, columns)` | Adds the search condition when present. Returns void. |
| `escapeLikeUserInput(value)` | Escapes backslashes, percent signs and underscores for literal pattern matching. |

`ConditionBuilder` from `@m5kdev/backend/base/base.repository` accepts
conditions with `push` and combines them with `join()` (AND) or `join("or")`.
An empty builder yields `undefined`. [Query contracts](../../guides/list-query-and-match-query.md)
