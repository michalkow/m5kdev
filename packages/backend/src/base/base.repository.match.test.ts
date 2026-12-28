import type { QueryFilter } from "@m5kdev/commons/modules/schemas/query.schema";
import { queryFiltersToMatch } from "@m5kdev/commons/modules/schemas/queryMatch";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzle } from "drizzle-orm/node-postgres";
import { boolean, integer, jsonb, pgSchema, text, timestamp } from "drizzle-orm/pg-core";
import { createTestPool } from "../test/postgresql";
import { BaseTableRepository } from "./base.repository";

const testSchema = `match_test_${process.pid}`;
const matchItems = pgSchema(testSchema).table("match_items", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  status: text("status").notNull(),
  age: integer("age").notNull(),
  featured: boolean("featured").notNull(),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  tags: text("tags").array().notNull(),
  labels: jsonb("labels").$type<string[]>().notNull(),
  memberId: text("member_id").notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

const schema = { matchItems };
type Schema = typeof schema;
type Orm = NodePgDatabase<Schema>;

class MatchItemRepository extends BaseTableRepository<
  Orm,
  Schema,
  Record<string, never>,
  typeof matchItems
> {}

const PUBLISHED_EQUALS: QueryFilter = {
  columnId: "status",
  type: "enum",
  method: "equals",
  value: "published",
};
const NAME_CONTAINS: QueryFilter = {
  columnId: "name",
  type: "string",
  method: "contains",
  value: "Widget",
};
const AGE_GREATER_THAN: QueryFilter = {
  columnId: "age",
  type: "number",
  method: "greater_than",
  value: 18,
};
const AFTER_JAN_15: QueryFilter = {
  columnId: "publishedAt",
  type: "date",
  method: "after",
  value: "2026-01-15",
};
const TAGS_EQUALS: QueryFilter = {
  columnId: "tags",
  type: "jsonArray",
  method: "equals",
  value: ["red"],
};
const INTERVAL_INTERSECT: QueryFilter = {
  columnId: "startsAt",
  type: "date",
  method: "intersect",
  value: "2026-01-10",
  valueTo: "2026-01-20",
  endColumnId: "endsAt",
};
const NAME_EMPTY: QueryFilter = {
  columnId: "name",
  type: "string",
  method: "isEmpty",
  value: true,
};
const STATUS_ONE_OF: QueryFilter = {
  columnId: "status",
  type: "enum",
  method: "oneOf",
  value: ["published", "draft"],
};
const TAGS_ONE_OF: QueryFilter = {
  columnId: "tags",
  type: "jsonArray",
  method: "oneOf",
  value: ["blue", "green"],
};

function rowIds(result: { rows: { id: string }[] }): string[] {
  return result.rows.map((row) => row.id).toSorted();
}

describe("BaseTableRepository matchList / matchFind", () => {
  const client = createTestPool();
  const orm = drizzle(client, { schema }) as Orm;
  const repo = new MatchItemRepository({ orm, schema, table: matchItems });

  beforeAll(async () => {
    await client.query(`CREATE SCHEMA "${testSchema}"`);
    await client.query(`
      CREATE TABLE "${testSchema}".match_items (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        status TEXT NOT NULL,
        age INTEGER NOT NULL,
        featured BOOLEAN NOT NULL,
        published_at TIMESTAMPTZ NOT NULL,
        starts_at TIMESTAMPTZ NOT NULL,
        ends_at TIMESTAMPTZ,
        tags TEXT[] NOT NULL,
        labels JSONB NOT NULL,
        member_id TEXT NOT NULL,
        deleted_at TIMESTAMPTZ
      );
    `);

    await orm.insert(matchItems).values([
      {
        id: "a",
        name: "Alpha Widget",
        status: "published",
        age: 21,
        featured: true,
        publishedAt: new Date("2026-01-15T12:00:00.000Z"),
        startsAt: new Date("2026-01-01T00:00:00.000Z"),
        endsAt: new Date("2026-01-31T00:00:00.000Z"),
        tags: ["red", "blue"],
        labels: ["red", "blue", "extra"],
        memberId: "m1",
      },
      {
        id: "b",
        name: "Beta Draft",
        status: "draft",
        age: 18,
        featured: false,
        publishedAt: new Date("2026-01-15T00:00:00.000Z"),
        startsAt: new Date("2026-02-01T00:00:00.000Z"),
        endsAt: new Date("2026-02-28T00:00:00.000Z"),
        tags: ["red"],
        labels: ["red"],
        memberId: "m2",
      },
      {
        id: "c",
        name: "Gamma Mine",
        status: "published",
        age: 17,
        featured: true,
        publishedAt: new Date("2025-12-31T23:00:00.000Z"),
        startsAt: new Date("2026-01-20T00:00:00.000Z"),
        endsAt: null,
        tags: [],
        labels: ["blue"],
        memberId: "m1",
      },
      {
        id: "d",
        name: "Deleted Row",
        status: "published",
        age: 30,
        featured: false,
        publishedAt: new Date("2026-03-01T00:00:00.000Z"),
        startsAt: new Date("2026-03-01T00:00:00.000Z"),
        endsAt: new Date("2026-03-10T00:00:00.000Z"),
        tags: ["green"],
        labels: ["red", "blue"],
        memberId: "m1",
        deletedAt: new Date("2026-04-01T00:00:00.000Z"),
      },
      {
        id: "e",
        name: "",
        status: "draft",
        age: 0,
        featured: false,
        publishedAt: new Date("2026-06-01T00:00:00.000Z"),
        startsAt: new Date("2026-06-01T00:00:00.000Z"),
        endsAt: new Date("2026-06-02T00:00:00.000Z"),
        tags: ["solo"],
        labels: [],
        memberId: "m3",
      },
    ]);
  });

  afterAll(async () => {
    await client.query(`DROP SCHEMA "${testSchema}" CASCADE`);
    await client.end();
  });

  it("returns matching rows for a shorthand equality match", async () => {
    const result = await repo.matchList({ match: { status: "published" } });
    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(rowIds(result.value)).toEqual(["a", "c"]);
      expect(result.value.total).toBe(2);
    }
  });

  it("treats empty match as a no-op and hides soft-deleted rows", async () => {
    const result = await repo.matchList({ match: {} });
    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(rowIds(result.value)).toEqual(["a", "b", "c", "e"]);
    }
  });

  it("keeps queryList rows unchanged for representative QueryFilters", async () => {
    const result = await repo.queryList({ filters: [PUBLISHED_EQUALS] });
    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(rowIds(result.value)).toEqual(["a", "c"]);
    }
  });

  it.each([
    { method: "is_null", expected: ["c"] },
    { method: "is_not_null", expected: ["a", "b", "e"] },
  ] as const)(
    "applies $method to dates with a boolean flag before pagination",
    async ({ method, expected }) => {
      const result = await repo.queryList({
        filters: [{ columnId: "endsAt", type: "date", method, value: true }],
        sort: "id",
        order: "asc",
        limit: 1,
        page: 1,
      });
      expect(result._unsafeUnwrap()).toMatchObject({
        rows: [{ id: expected[0] }],
        total: expected.length,
      });
    }
  );

  it("returns the same rows as queryList after converting QueryFilters", async () => {
    const filters = [
      PUBLISHED_EQUALS,
      NAME_CONTAINS,
      AGE_GREATER_THAN,
      AFTER_JAN_15,
      TAGS_EQUALS,
      INTERVAL_INTERSECT,
      NAME_EMPTY,
      STATUS_ONE_OF,
      TAGS_ONE_OF,
    ];

    for (const filter of filters) {
      const list = await repo.queryList({ filters: [filter] });
      const match = await repo.matchList({ match: queryFiltersToMatch([filter]) });
      expect(list.isOk()).toBe(true);
      expect(match.isOk()).toBe(true);
      if (list.isOk() && match.isOk()) {
        expect(rowIds(match.value)).toEqual(rowIds(list.value));
      }
    }
  });

  it("treats $gt as strict and $greater_than as gte", async () => {
    const strict = await repo.matchList({ match: { age: { $gt: 18 } } });
    const ui = await repo.matchList({ match: { age: { $greater_than: 18 } } });
    expect(strict.isOk()).toBe(true);
    expect(ui.isOk()).toBe(true);
    if (strict.isOk() && ui.isOk()) {
      expect(rowIds(strict.value)).toEqual(["a"]);
      expect(rowIds(ui.value)).toEqual(["a", "b"]);
    }
  });

  it("ANDs field keys with a sibling $or group", async () => {
    const result = await repo.matchList({
      match: {
        memberId: { $ne: "m3" },
        $or: [{ status: "draft" }, { age: { $gt: 18 } }],
      },
    });
    expect(rowIds(result._unsafeUnwrap())).toEqual(["a", "b"]);
  });

  it("negates a field operator map and a whole QueryMatch", async () => {
    const fieldNot = await repo.matchList({ match: { age: { $not: { $gt: 18 } } } });
    const groupNot = await repo.matchList({ match: { $not: { status: "draft" } } });
    expect(fieldNot.isOk()).toBe(true);
    expect(groupNot.isOk()).toBe(true);
    if (fieldNot.isOk() && groupNot.isOk()) {
      expect(rowIds(fieldNot.value)).toEqual(["b", "c", "e"]);
      expect(rowIds(groupNot.value)).toEqual(["a", "c"]);
    }
  });

  it("errors on unknown column, unknown operator, and malformed payload", async () => {
    const unknownColumn = await repo.matchList({ match: { missing: "x" } });
    const unknownOp = await repo.matchList({ match: { age: { $regex: "18" } } as never });
    const unknownBoolean = await repo.matchList({
      match: { $nor: [{ status: "draft" }] } as never,
    });
    const malformed = await repo.matchList({ match: { age: { $in: 18 } } as never });

    for (const result of [unknownColumn, unknownOp, unknownBoolean, malformed]) {
      expect(result._unsafeUnwrapErr().code).toBe("BAD_REQUEST");
    }
  });

  it("returns one row or none from matchFind", async () => {
    const found = await repo.matchFind({ match: { id: "a" } });
    const missing = await repo.matchFind({ match: { status: "archived" } });
    expect(found.isOk()).toBe(true);
    expect(missing.isOk()).toBe(true);
    if (found.isOk()) {
      expect(found.value?.id).toBe("a");
    }
    if (missing.isOk()) {
      expect(missing.value).toBeUndefined();
    }
  });

  it("applies sort, pagination, and global search on matchList", async () => {
    const paged = await repo.matchList({
      match: { status: "published" },
      sort: "name",
      order: "asc",
      page: 1,
      limit: 1,
    });
    const searched = await repo.matchList({ q: "Widget" }, { globalSearchColumns: ["name"] });

    expect(paged.isOk()).toBe(true);
    expect(searched.isOk()).toBe(true);
    if (paged.isOk()) {
      expect(paged.value.rows.map((row) => row.id)).toEqual(["a"]);
      expect(paged.value.total).toBe(2);
    }
    if (searched.isOk()) {
      expect(rowIds(searched.value)).toEqual(["a"]);
    }
  });

  it("matches no rows for empty $in and keeps native array $in distinct from $oneOf", async () => {
    const emptyIn = await repo.matchList({ match: { age: { $in: [] } } });
    const arrayIn = await repo.matchList({ match: { tags: { $in: ["red"] } } });
    const overlap = await repo.matchList({ match: { tags: { $oneOf: ["red"] } } });

    expect(rowIds(emptyIn._unsafeUnwrap())).toEqual([]);
    expect(rowIds(arrayIn._unsafeUnwrap())).toEqual([]);
    expect(rowIds(overlap._unsafeUnwrap())).toEqual(["a", "b"]);
  });

  it("distinguishes scalar $in, any label and all labels for JSONB arrays", async () => {
    const scalar = await repo.matchList({ match: { labels: { $in: ["red"] } } });
    const anyLabel = await repo.matchList({ match: { labels: { $oneOf: ["red", "blue"] } } });
    const allLabels = await repo.matchList({ match: { labels: { $eq: ["red", "blue"] } } });

    expect(rowIds(scalar._unsafeUnwrap())).toEqual([]);
    expect(rowIds(anyLabel._unsafeUnwrap())).toEqual(["a", "b", "c"]);
    expect(rowIds(allLabels._unsafeUnwrap())).toEqual(["a"]);
  });

  it("applies caller conditions and projections to pages, counts and first rows", async () => {
    const options = () => {
      const conditions = repo.getConditionBuilder(matchItems);
      conditions.applyFilters({ filters: [PUBLISHED_EQUALS] });
      return { conditions, columns: ["id"] as const };
    };
    const list = { filters: [AGE_GREATER_THAN] };
    const match = { match: { age: { $greater_than: 18 } } };
    const page = { rows: [{ id: "a" }], total: 1 };

    expect((await repo.queryList(list, options()))._unsafeUnwrap()).toEqual(page);
    expect((await repo.matchList(match, options()))._unsafeUnwrap()).toEqual(page);
    expect((await repo.queryFind(list, options()))._unsafeUnwrap()).toEqual({ id: "a" });
    expect((await repo.matchFind(match, options()))._unsafeUnwrap()).toEqual({ id: "a" });
    expect((await repo.findById("a", undefined, ["id"]))._unsafeUnwrap()).toEqual({ id: "a" });
  });

  it("reports missing single updates and skips missing rows in sequential batch updates", async () => {
    await orm.transaction(async (tx) => {
      const missing = { id: "missing", age: 0 };
      expect((await repo.update(missing, tx))._unsafeUnwrapErr().code).toBe("NOT_FOUND");
      expect((await repo.updateMany([], tx))._unsafeUnwrap()).toEqual([]);

      const source = (await repo.findById("a", tx))._unsafeUnwrap();
      if (!source) throw new Error("Missing fixture row");
      const id = "temporary";
      (await repo.create({ ...source, id }, tx))._unsafeUnwrap();
      const batch = await repo.updateMany([{ id, age: 20 }, missing, { id, age: 22 }], tx);
      expect(batch._unsafeUnwrap()).toMatchObject([
        { id, age: 20 },
        { id, age: 22 },
      ]);
      expect((await repo.update({ id, age: 23 }, tx))._unsafeUnwrap()).toMatchObject({
        id,
        age: 23,
      });
      (await repo.deleteById(id, tx))._unsafeUnwrap();
    });
  });

  it("includes soft-deleted rows only when showDeleted is set", async () => {
    const hidden = await repo.matchList({ match: { status: "published" } });
    const shown = await repo.matchList({ match: { status: "published" } }, { showDeleted: true });
    expect(hidden.isOk()).toBe(true);
    expect(shown.isOk()).toBe(true);
    if (hidden.isOk() && shown.isOk()) {
      expect(rowIds(hidden.value)).toEqual(["a", "c"]);
      expect(rowIds(shown.value)).toEqual(["a", "c", "d"]);
    }
  });
});
