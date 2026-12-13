---
sidebar_label: Tables
---

# Tables

Show a paginated collection on web or native. Web table controls can keep the current page, search and filters in the URL.

## Choose the state hook

Use `useNuqsTable` for a browser table people can bookmark. On Expo,
`useTableQueryParams` holds the same controls in React state. Either option
can feed the same typed list endpoint. [Table API reference](./api.md)

## Connect the endpoint

Return `{ rows, total }` from the backend list procedure. `rows` supplies
the current page. `total` lets the table compute pagination after filtering.
The hooks supply page, limit, sort, order and search text and merge any additional
filters before deriving a Match query. The procedure's Zod input selects the
predicate format it accepts. Keep browser filter state in the List query format.
[Wire a list procedure](../../guides/list-query-and-match-query.md)

## Keep two tables independent

In a web screen with an app-owned `trpc` client, supply a stable URL prefix.
Here the input type comes from the shared list schema. The admin procedure
returns a page of organizations.

```ts
import type { QueryInput } from "@m5kdev/commons/modules/schemas/query.schema";
import useNuqsTable from "@m5kdev/web-ui/modules/table/hooks/useNuqsTable";

const { params, query } = useNuqsTable({
  prefix: "orgs",
  getQueryOptions: (input: QueryInput) => trpc.auth.listAdminOrganizations.queryOptions(input),
});
```

After checking `query.isPending` and `query.isError`, render `query.data.rows`
and use `query.data.total` for pagination. Show the empty state when the
result has zero rows. Calling `params.setQ("studio")` writes `orgs_q=studio`.
A second table with `prefix: "members"` keeps its own search.

## Render web controls

`NuqsTable` combines filtering, pagination, grouping and column visibility.
Use the web package’s date-range controls and `useDateRangeFilter` for dates.
Apps moving these controls out of the platform-neutral frontend package can
follow the [import migration](../../guides/frontend-web-ui-split.md).
