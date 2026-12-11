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

| Helper | Description |
| --- | --- |
| `applyPagination(query, limit?, page?)` | Apply `LIMIT`/`OFFSET` to a Drizzle query |
| `applySorting(query, table, sort?, order?)` | Apply `ORDER BY` from `sort`/`order` params against table columns |
| `getConditionsFromFilters(conditions, filters, table)` | List query: QueryFilter[] → `where` (unknown columns skipped) |
| `getConditionsFromMatch(conditions, match, table)` | Match query: QueryMatch → `where` (`Result`; unknown column / `$op` errors) |
| `getGlobalSearchCondition(...)` | Build the `q` substring-search condition across searchable columns |
| `escapeLikeUserInput(value)` | Escape `%`/`_` in user input before `LIKE` queries |

See [query contracts and operators](../../guides/list-query-and-match-query.md)
for grouping, null handling and array comparisons.
