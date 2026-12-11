---
sidebar_label: API reference
---

# Table API reference

[Connect a table to a query](./index.md#keep-two-tables-independent).
Use the default export for `useNuqsTable`. The other hooks are named exports.

| Client | Hook | State |
| --- | --- | --- |
| Browser with shareable filters | `useNuqsTable` from `@m5kdev/web-ui/modules/table/hooks/useNuqsTable` | URL parameters read through the app’s NuqsAdapter |
| Expo or a platform-neutral screen | `useTableQueryParams` from `@m5kdev/frontend/modules/table/hooks/useTableQueryParams` | React state |
| A screen that already supplies query parameters | `useQueryWithParams` from `@m5kdev/frontend/modules/table/hooks/useQueryWithParams` | The caller's query state and additional filters |

## Options and return values

| Hook | Arguments | Return |
| --- | --- | --- |
| `useNuqsTable(options)` | Required `getQueryOptions(input)`. Optional `prefix`, `queryParams`, `additionalFilters` and `onAdditionalFiltersChange`. | `{ params, query }`. The params also hold `rowSelection` and `setRowSelection`. |
| `useTableQueryParams()` | None. | Local query state including `q`, `filters`, `sorting`, `pagination` and `grouping` with setters. |
| `useQueryWithParams(options)` | Required `getQueryOptions` and `queryState`. Optional `queryParams`, `grouping`, `additionalFilters` and `enabled` (default true). | React Query result for the combined input. |

An additional filter takes precedence over a user filter on the same column.
The hook trims the search text and derives a Match query from the merged filters.
Grouping requests page 1 with a limit of 99,999 for client-side grouping.

## Browser URL keys

| Key | Meaning |
| --- | --- |
| `p` / `l` | Page and page size, default 1 and 10. Table state uses a zero-based `pageIndex`. |
| `q` / `f` | Search text and serialized filter tuples. |
| `s` / `o` | Sort column and order, `asc` or `desc`. |
| `g` / `r` | Grouping columns and time granularity. Default granularity is `daily`. |

A prefix such as `orgs` changes `q` to `orgs_q` and applies to all these keys.
