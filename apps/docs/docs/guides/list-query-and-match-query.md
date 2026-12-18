---
sidebar_label: Query a collection
---

# Query a collection

Use List query for table controls and Match query for column predicates and nested groups. Both contracts take page, limit, sort, order and search text and return a page of rows and a total count.

## Filter a table {#list-query}

To show published posts, send a filter clause as part of the list input:

```ts
import type { QueryInput } from "@m5kdev/commons/modules/schemas/query.schema";

const publishedPosts = {
  page: 1,
  limit: 20,
  filters: [{ columnId: "status", type: "enum", method: "equals", value: "published" }],
} satisfies QueryInput;
```

List procedures accept `createZodSchemas(table).input.list` and call
`queryList` or `queryFind`. Scope the request with `.addFilters` or
`.addContextFilter`. An unknown filter column is skipped.

If publication is recorded as a date, filter for a non-null timestamp. Only
published rows contribute to the page and total count.

```ts
import type { QueryInput } from "@m5kdev/commons/modules/schemas/query.schema";

const publishedByDate = {
  filters: [{ columnId: "publishedAt", type: "date", method: "is_not_null", value: true }],
} satisfies QueryInput;
```

Use `is_null` for unpublished rows. Both methods accept the same flag.
Date comparisons such as `before` still take an ISO date string.

## Match columns and groups {#match-query}

```ts
const input = {
  match: {
    status: "published",
    $or: [{ memberId: actor.memberId }, { featured: true }],
  },
};
```

This selects published rows that also satisfy at least one of the two branches.
Sibling keys combine with AND. Use `$and` or `$or` with a nonempty array.
Wrap a group or a field operator in `$not` to negate it. A missing or empty
`match` imposes no predicates. Unknown columns, operators and malformed
operands return `BAD_REQUEST`.

## Scope a Match procedure {#authoring-a-match-query-procedure}

```ts
list = this.procedure("list")
  .input(itemSchemas.input.matchList)
  .output(itemSchemas.output.list)
  .requireAuth("organization")
  .addMatch(({ match, ctx }) => ({
    ...match,
    memberId: ctx.actor.memberId,
  }))
  .handle(({ input }) =>
    this.repository.item.matchList(input, {
      globalSearchColumns: ["name"],
    })
  );
```

The resolver returns the complete next predicate. In the example the service
sets the member id after spreading the request, so the caller cannot override
ownership. Use `input.matchList` and `matchList` or `matchFind` for this path.
Both repository contracts support transactions, soft deletion and global search.

## Operator reference

| Need | Match operator and behavior |
| --- | --- |
| Equality or inequality | A scalar or `$eq`, or `$ne`. Null compares as SQL `IS NULL` or `IS NOT NULL`. |
| Ordered comparison | `$gt`, `$gte`, `$lt`, `$lte`. Dates are instants. Multiple operators on a field combine with AND. |
| Membership in a list of scalar values | `$in`, `$nin` use SQL IN and NOT IN. Empty `$in` matches no rows. |
| Presence | `$exists: true` selects non-null fields. |
| Pattern | `$like` accepts caller-supplied SQL wildcards. `$contains`, `$starts_with` and `$ends_with` express UI text filters. |
| UI number or date filters | `$greater_than` and `$less_than` include the boundary. `$on`, `$before`, `$after` and `$between` use UTC day bounds. |
| Array or JSONB membership | `$eq` with a string array requires all values. `$oneOf` matches any supplied string, using native array overlap or JSONB containment. |
| Range overlap | `$intersect: { endColumnId, from, to }` on the start column. |
| Empty or null fields | `$isEmpty`, `$isNotEmpty`, `$is_null`, `$is_not_null` use boolean flags. |

## Connect the table {#table-hooks}

The [table hooks](../modules/table/index.md) keep QueryFilters in URL state.
They merge additional filters and use `queryFiltersToMatch` to derive a
`match` object. The procedure's Zod schema strips the unused predicate field.
The converter preserves UI semantics. For example, `greater_than` becomes
`$greater_than`, which includes the boundary. There is no reverse conversion
for nested groups and strict comparisons.
