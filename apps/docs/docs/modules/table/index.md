---
sidebar_label: Tables
---

# Tables

Show a paginated collection on web or native. Web table controls can keep the current page, search and filters in the URL.

## Choose the state hook

| Client | Hook | State |
| --- | --- | --- |
| Browser with shareable filters | `useNuqsTable` from `@m5kdev/web-ui/modules/table/hooks/useNuqsTable` | URL parameters read through the app’s NuqsAdapter |
| Expo or a platform-neutral screen | `useTableQueryParams` from `@m5kdev/frontend/modules/table/hooks/useTableQueryParams` | React state |
| A screen that already supplies query parameters | `useQueryWithParams` from `@m5kdev/frontend/modules/table/hooks/useQueryWithParams` | The caller's query state and additional filters |

## Connect the endpoint

Return `{ rows, total }` from the backend list procedure. `rows` supplies
the current page. `total` lets the table compute pagination after filtering.
The hooks supply page, limit, sort, order and search text and merge any additional
filters before deriving a Match query. The procedure's Zod input selects the
predicate format it accepts. Keep browser filter state in the List query format.
[Wire a list procedure](../../guides/list-query-and-match-query.md)

## Render web controls

`NuqsTable` combines filtering, pagination, grouping and column visibility.
Use the web package’s date-range controls and `useDateRangeFilter` for dates.
Apps moving these controls out of the platform-neutral frontend package can
follow the [import migration](../../guides/frontend-web-ui-split.md).
