import type {
  QueryFilter,
  QueryFilters,
  QueryInput,
} from "@m5kdev/commons/modules/schemas/query.schema";
import type { MatchQueryInput } from "@m5kdev/commons/modules/schemas/queryMatch";
import {
  and,
  count,
  eq,
  type InferInsertModel,
  type InferSelectModel,
  inArray,
  isNull,
  or,
  type SelectedFields,
  type SQL,
} from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { PgColumn, PgTableWithColumns } from "drizzle-orm/pg-core";
import { err, ok } from "neverthrow";
import { ServerError } from "../utils/errors";
import { applyPagination } from "./applyPagination";
import { applySorting } from "./applySorting";
import { Base } from "./base.abstract";
import { pickColumns, pickTableColumns, type ServerResultAsync } from "./base.dto";
import { createRepositoryQueryBuilder, type RepositoryQueryBuilder } from "./base.query";
import { getConditionsFromFilters } from "./getConditionsFromFilters";
import { getConditionsFromMatch } from "./getConditionsFromMatch";
import { pushGlobalSearch } from "./getGlobalSearchCondition";

export type QueryFindInput = Omit<QueryInput, "page" | "limit">;
export type MatchQueryFindInput = Omit<MatchQueryInput, "page" | "limit">;

/** Payload for update/updateMany: id key required (string), other table fields optional. */
export type TableUpdatePayload<
  TTable extends PgTableWithColumns<any>,
  TIdKey extends Extract<keyof InferSelectModel<TTable>, string> = "id",
> = Record<TIdKey, string> & Partial<Omit<InferSelectModel<TTable>, TIdKey>>;

export class ConditionBuilder {
  constructor(private conditions: SQL[] = []) {}

  push(condition?: SQL) {
    if (condition) this.conditions.push(condition);
  }

  join(type: "and" | "or" = "and") {
    if (this.conditions.length === 0) return undefined;
    if (this.conditions.length === 1) return this.conditions[0];
    return type === "and" ? and(...this.conditions) : or(...this.conditions);
  }

  [Symbol.iterator]() {
    return this.conditions[Symbol.iterator]();
  }
}

export class TableConditionBuilder<
  TTable extends PgTableWithColumns<any>,
> extends ConditionBuilder {
  private table: TTable;

  constructor(table: TTable) {
    super();
    this.table = table;
  }

  applyFilters({ filters }: { filters?: QueryFilters } = {}) {
    getConditionsFromFilters(this, filters, this.table);
  }

  applyMatch({ match }: Pick<MatchQueryInput, "match"> = {}) {
    return getConditionsFromMatch(this, match, this.table);
  }

  applyGlobalSearch(q: string | undefined, columns: readonly PgColumn[]) {
    pushGlobalSearch(this, q, columns);
  }
}

export class BaseRepository<
  O extends NodePgDatabase<any>,
  S extends Record<string, PgTableWithColumns<any>>,
  R extends Record<string, BaseRepository<any, any, any> | BaseExternaRepository>,
> extends Base {
  protected orm: O;
  protected schema: S;
  public repository?: R;

  constructor(options: { orm: O; schema: S }, repository?: R) {
    super("repository");
    this.orm = options.orm;
    this.schema = options.schema;
    this.repository = repository;
  }
  getOrm(): O {
    return this.orm;
  }
  getSchema(): S {
    return this.schema;
  }
  getConditionBuilder(): ConditionBuilder;
  getConditionBuilder(table: undefined): ConditionBuilder;
  getConditionBuilder<TTable extends PgTableWithColumns<any>>(
    table: TTable
  ): TableConditionBuilder<TTable>;
  getConditionBuilder<TTable extends PgTableWithColumns<any>>(
    table?: TTable
  ): ConditionBuilder | TableConditionBuilder<TTable> {
    if (table === undefined) {
      return new ConditionBuilder();
    }
    return new TableConditionBuilder(table);
  }
  throwableQuery<T>(fn: () => Promise<T>): ServerResultAsync<T> {
    return this.throwablePromise(
      fn,
      (error) =>
        new ServerError({
          code: "INTERNAL_SERVER_ERROR",
          layer: "repository",
          layerName: this.constructor.name,
          message: "Database query failed",
          cause: error,
        })
    );
  }

  withPagination<TQuery>(
    query: TQuery,
    { page, limit }: Pick<QueryInput, "page" | "limit">
  ): TQuery {
    return applyPagination(query, limit, page);
  }

  withSorting<TTable extends PgTableWithColumns<any>, TQuery>(
    query: TQuery,
    { sort, order }: Pick<QueryInput, "sort" | "order">,
    table?: TTable
  ): TQuery {
    if (!table) throw new Error("No table provided");
    return applySorting(query, table, sort, order);
  }

  withSortingAndPagination<TTable extends PgTableWithColumns<any>, TQuery>(
    query: TQuery,
    { sort, order, page, limit }: Pick<QueryInput, "sort" | "order" | "page" | "limit">,
    table?: TTable
  ): TQuery {
    if (!table) throw new Error("No table provided");
    return this.withSorting(this.withPagination(query, { page, limit }), { sort, order }, table);
  }

  addUserIdFilter(userId: string, query?: QueryInput): QueryInput {
    const userIdFilter: QueryFilter = {
      columnId: "userId",
      type: "string",
      method: "equals",
      value: userId,
    };
    return query
      ? { ...query, filters: [...(query?.filters ?? []), userIdFilter] }
      : { filters: [userIdFilter] };
  }

  protected query<TInput>(name: string): RepositoryQueryBuilder<TInput> {
    return createRepositoryQueryBuilder(this, { name });
  }

  helpers = {
    pickColumns,
    ConditionBuilder,
  };
}

type ReadOptions<
  TTable extends PgTableWithColumns<any>,
  K extends keyof InferSelectModel<TTable> & string,
> = {
  conditions?: TableConditionBuilder<TTable>;
  select?: SelectedFields<PgColumn, TTable>;
  columns?: readonly K[];
  globalSearchColumns?: string[];
  showDeleted?: boolean;
};

/**
 * Table CRUD methods use throwableQuery to return database failures as ServerResult errors.
 *
 * @example
 * class UserRepository extends BaseTableRepository<
 *   typeof orm, typeof schema, Record<string, never>, typeof schema.users
 * > {}
 * const users = new UserRepository({ orm, schema, table: schema.users });
 */
export class BaseTableRepository<
  O extends NodePgDatabase<any>,
  S extends Record<string, PgTableWithColumns<any>>,
  R extends Record<string, BaseRepository<any, any, any> | BaseExternaRepository>,
  TTable extends PgTableWithColumns<any>,
  TIdKey extends Extract<keyof InferSelectModel<TTable>, string> = "id",
> extends BaseRepository<O, S, R> {
  protected readonly table: TTable;
  protected readonly idKey: TIdKey;
  protected readonly idColumn: PgColumn;

  constructor(options: { orm: O; schema: S; table: TTable; idKey?: TIdKey }, repository?: R) {
    super({ orm: options.orm, schema: options.schema }, repository);
    this.table = options.table;
    this.idKey = options.idKey ?? ("id" as TIdKey);
    this.idColumn = (this.table as any)[this.idKey] as PgColumn;
  }

  override withSorting<TQuery>(
    query: TQuery,
    { sort, order }: Pick<QueryInput, "sort" | "order">,
    table?: PgTableWithColumns<any>
  ): TQuery {
    return super.withSorting(query, { sort, order }, table || this.table);
  }

  override withSortingAndPagination<MTable extends PgTableWithColumns<any>, TQuery>(
    query: TQuery,
    { sort, order, page, limit }: Pick<QueryInput, "sort" | "order" | "page" | "limit">,
    table?: MTable
  ): TQuery {
    return super.withSortingAndPagination(query, { sort, order, page, limit }, table || this.table);
  }

  private prepareRead<K extends keyof InferSelectModel<TTable> & string>(
    db: O,
    conditions: TableConditionBuilder<TTable>,
    query: Pick<QueryInput, "q"> | undefined,
    options?: ReadOptions<TTable, K>
  ) {
    if (options?.globalSearchColumns?.length) {
      const columns: PgColumn[] = [];
      for (const columnId of options.globalSearchColumns) {
        const column = this.table[columnId as keyof TTable] as PgColumn | undefined;
        if (!column) {
          return this.error(
            "BAD_REQUEST",
            `Column ${columnId} not found in table ${this.table.name}`
          );
        }
        columns.push(column);
      }
      conditions.applyGlobalSearch(query?.q, columns);
    }

    if (this.table.deletedAt && !options?.showDeleted) {
      conditions.push(isNull(this.table.deletedAt));
    }

    const selectForRows =
      options?.columns !== undefined
        ? pickTableColumns(this.table, options.columns)
        : options?.select;

    const whereClause = conditions.join();
    const statement = (selectForRows ? db.select(selectForRows) : db.select())
      .from(this.table as any)
      .where(whereClause);
    return ok({ statement, whereClause });
  }

  private async readPage<K extends keyof InferSelectModel<TTable> & string>(
    db: O,
    conditions: TableConditionBuilder<TTable>,
    query: QueryInput | MatchQueryInput | undefined,
    options?: ReadOptions<TTable, K>
  ): ServerResultAsync<{
    rows: InferSelectModel<TTable>[] | Pick<InferSelectModel<TTable>, K>[];
    total: number;
  }> {
    type Row = InferSelectModel<TTable>;
    const prepared = this.prepareRead(db, conditions, query, options);
    if (prepared.isErr()) return err(prepared.error);

    const { statement, whereClause } = prepared.value;
    const rowsQuery = this.withSortingAndPagination(statement, query || {});
    const countQuery = db
      .select({ count: count() })
      .from(this.table as any)
      .where(whereClause);

    const queryResult = await this.throwableQuery(async () => {
      const [rows, [totalResult]] = await Promise.all([rowsQuery, countQuery]);
      return { rows, totalResult };
    });
    if (queryResult.isErr()) return err(queryResult.error);

    return ok({
      rows: queryResult.value.rows as Row[] | Pick<Row, K>[],
      total: queryResult.value.totalResult?.count ?? 0,
    });
  }

  private async readFirst<K extends keyof InferSelectModel<TTable> & string>(
    db: O,
    conditions: TableConditionBuilder<TTable>,
    query: QueryFindInput | MatchQueryFindInput | undefined,
    options?: ReadOptions<TTable, K>
  ): ServerResultAsync<InferSelectModel<TTable> | Pick<InferSelectModel<TTable>, K> | undefined> {
    type Row = InferSelectModel<TTable>;
    const prepared = this.prepareRead(db, conditions, query, options);
    if (prepared.isErr()) return err(prepared.error);

    const rowQuery = applyPagination(this.withSorting(prepared.value.statement, query ?? {}), 1);
    const queryResult = await this.throwableQuery(() => rowQuery);
    if (queryResult.isErr()) return err(queryResult.error);
    return ok(queryResult.value[0] as Row | Pick<Row, K> | undefined);
  }

  async queryList<K extends keyof InferSelectModel<TTable> & string>(
    query: QueryInput | undefined,
    options: {
      conditions?: TableConditionBuilder<TTable>;
      columns: readonly K[];
      globalSearchColumns?: string[];
      showDeleted?: boolean;
    },
    tx?: O
  ): ServerResultAsync<{ rows: Pick<InferSelectModel<TTable>, K>[]; total: number }>;
  async queryList(
    query?: QueryInput,
    options?: {
      conditions?: TableConditionBuilder<TTable>;
      select?: SelectedFields<PgColumn, TTable>;
      globalSearchColumns?: string[];
      showDeleted?: boolean;
    },
    tx?: O
  ): ServerResultAsync<{ rows: InferSelectModel<TTable>[]; total: number }>;
  async queryList<K extends keyof InferSelectModel<TTable> & string>(
    query?: QueryInput,
    options?: ReadOptions<TTable, K>,
    tx?: O
  ): ServerResultAsync<{
    rows: InferSelectModel<TTable>[] | Pick<InferSelectModel<TTable>, K>[];
    total: number;
  }> {
    const db = tx ?? this.orm;
    const conditions = options?.conditions ?? this.getConditionBuilder(this.table);
    conditions.applyFilters(query);

    return this.readPage(db, conditions, query, options);
  }

  async queryFind<K extends keyof InferSelectModel<TTable> & string>(
    query: QueryFindInput | undefined,
    options: {
      conditions?: TableConditionBuilder<TTable>;
      columns: readonly K[];
      globalSearchColumns?: string[];
      showDeleted?: boolean;
    },
    tx?: O
  ): ServerResultAsync<Pick<InferSelectModel<TTable>, K> | undefined>;
  async queryFind(
    query?: QueryFindInput,
    options?: {
      conditions?: TableConditionBuilder<TTable>;
      select?: SelectedFields<PgColumn, TTable>;
      globalSearchColumns?: string[];
      showDeleted?: boolean;
    },
    tx?: O
  ): ServerResultAsync<InferSelectModel<TTable> | undefined>;
  async queryFind<K extends keyof InferSelectModel<TTable> & string>(
    query?: QueryFindInput,
    options?: ReadOptions<TTable, K>,
    tx?: O
  ): ServerResultAsync<InferSelectModel<TTable> | Pick<InferSelectModel<TTable>, K> | undefined> {
    const db = tx ?? this.orm;
    const conditions = options?.conditions ?? this.getConditionBuilder(this.table);
    conditions.applyFilters(query);

    return this.readFirst(db, conditions, query, options);
  }

  async matchList<K extends keyof InferSelectModel<TTable> & string>(
    query: MatchQueryInput | undefined,
    options: {
      conditions?: TableConditionBuilder<TTable>;
      columns: readonly K[];
      globalSearchColumns?: string[];
      showDeleted?: boolean;
    },
    tx?: O
  ): ServerResultAsync<{ rows: Pick<InferSelectModel<TTable>, K>[]; total: number }>;
  async matchList(
    query?: MatchQueryInput,
    options?: {
      conditions?: TableConditionBuilder<TTable>;
      select?: SelectedFields<PgColumn, TTable>;
      globalSearchColumns?: string[];
      showDeleted?: boolean;
    },
    tx?: O
  ): ServerResultAsync<{ rows: InferSelectModel<TTable>[]; total: number }>;
  async matchList<K extends keyof InferSelectModel<TTable> & string>(
    query?: MatchQueryInput,
    options?: ReadOptions<TTable, K>,
    tx?: O
  ): ServerResultAsync<{
    rows: InferSelectModel<TTable>[] | Pick<InferSelectModel<TTable>, K>[];
    total: number;
  }> {
    const db = tx ?? this.orm;
    const conditions = options?.conditions ?? this.getConditionBuilder(this.table);
    const applied = conditions.applyMatch(query);
    if (applied.isErr()) return this.error("BAD_REQUEST", applied.error);

    return this.readPage(db, conditions, query, options);
  }

  async matchFind<K extends keyof InferSelectModel<TTable> & string>(
    query: MatchQueryFindInput | undefined,
    options: {
      conditions?: TableConditionBuilder<TTable>;
      columns: readonly K[];
      globalSearchColumns?: string[];
      showDeleted?: boolean;
    },
    tx?: O
  ): ServerResultAsync<Pick<InferSelectModel<TTable>, K> | undefined>;
  async matchFind(
    query?: MatchQueryFindInput,
    options?: {
      conditions?: TableConditionBuilder<TTable>;
      select?: SelectedFields<PgColumn, TTable>;
      globalSearchColumns?: string[];
      showDeleted?: boolean;
    },
    tx?: O
  ): ServerResultAsync<InferSelectModel<TTable> | undefined>;
  async matchFind<K extends keyof InferSelectModel<TTable> & string>(
    query?: MatchQueryFindInput,
    options?: ReadOptions<TTable, K>,
    tx?: O
  ): ServerResultAsync<InferSelectModel<TTable> | Pick<InferSelectModel<TTable>, K> | undefined> {
    const db = tx ?? this.orm;
    const conditions = options?.conditions ?? this.getConditionBuilder(this.table);
    const applied = conditions.applyMatch(query);
    if (applied.isErr()) return this.error("BAD_REQUEST", applied.error);

    return this.readFirst(db, conditions, query, options);
  }

  async findById(id: string, tx?: O): ServerResultAsync<InferSelectModel<TTable> | undefined>;
  async findById<K extends keyof InferSelectModel<TTable> & string>(
    id: string,
    tx: O | undefined,
    columns: readonly K[]
  ): ServerResultAsync<Pick<InferSelectModel<TTable>, K> | undefined>;
  async findById<K extends keyof InferSelectModel<TTable> & string>(
    id: string,
    tx?: O,
    columns?: readonly K[]
  ): ServerResultAsync<InferSelectModel<TTable> | Pick<InferSelectModel<TTable>, K> | undefined> {
    const db = tx ?? this.orm;
    type Row = InferSelectModel<TTable>;

    const rowsResult = await this.throwableQuery(() => {
      const query =
        columns !== undefined
          ? db.select(pickTableColumns(this.table, columns)).from(this.table as any)
          : db.select().from(this.table as any);
      return query.where(eq(this.idColumn as PgColumn, id));
    });
    if (rowsResult.isErr()) return err(rowsResult.error);

    return ok(rowsResult.value[0] as Row | Pick<Row, K> | undefined);
  }

  async findManyById(
    ids: readonly string[],
    tx?: O
  ): ServerResultAsync<Array<InferSelectModel<TTable>>> {
    const db = tx ?? this.orm;
    type Row = InferSelectModel<TTable>;

    if (ids.length === 0) {
      return ok<Row[]>([]);
    }

    const rowsResult = await this.throwableQuery(() =>
      db
        .select()
        .from(this.table as any)
        .where(inArray(this.idColumn as PgColumn, ids as string[]))
    );
    if (rowsResult.isErr()) return err(rowsResult.error);

    return ok(rowsResult.value as Row[]);
  }

  async create(
    data: InferInsertModel<TTable>,
    tx?: O
  ): ServerResultAsync<InferSelectModel<TTable>> {
    const db = tx ?? this.orm;
    type Row = InferSelectModel<TTable>;

    const rowsResult = await this.throwableQuery(() =>
      db
        .insert(this.table as any)
        .values(data as any)
        .returning()
    );
    if (rowsResult.isErr()) return err(rowsResult.error);

    const rows = rowsResult.value as unknown as Row[];
    // a successful INSERT returning no rows is a DB anomaly, not a client-content problem
    if (rows.length === 0) return this.error("INTERNAL_SERVER_ERROR");
    return ok(rows[0] as Row);
  }

  async createMany(
    data: readonly InferInsertModel<TTable>[],
    tx?: O
  ): ServerResultAsync<Array<InferSelectModel<TTable>>> {
    const db = tx ?? this.orm;
    type Row = InferSelectModel<TTable>;

    if (data.length === 0) {
      return ok<Row[]>([]);
    }

    const rowsResult = await this.throwableQuery(() =>
      db
        .insert(this.table as any)
        .values(data as any)
        .returning()
    );
    if (rowsResult.isErr()) return err(rowsResult.error);

    return ok(rowsResult.value as unknown as Row[]);
  }

  private async updateRow(
    db: O,
    data: TableUpdatePayload<TTable, TIdKey>
  ): ServerResultAsync<InferSelectModel<TTable> | undefined> {
    const { [this.idKey]: id, ...values } = data;
    const update: Record<string, unknown> = values;
    if (this.table.updatedAt) update.updatedAt = new Date();

    const rowsResult = await this.throwableQuery(() =>
      db
        .update(this.table as any)
        .set(update as Partial<InferInsertModel<TTable>>)
        .where(eq(this.idColumn, String(id)))
        .returning()
    );
    if (rowsResult.isErr()) return err(rowsResult.error);
    return ok(rowsResult.value[0] as InferSelectModel<TTable> | undefined);
  }

  async update(
    data: TableUpdatePayload<TTable, TIdKey>,
    tx?: O
  ): ServerResultAsync<InferSelectModel<TTable>> {
    const result = await this.updateRow(tx ?? this.orm, data);
    if (result.isErr()) return err(result.error);
    if (!result.value) return this.error("NOT_FOUND");
    return ok(result.value);
  }

  async updateMany(
    data: readonly TableUpdatePayload<TTable, TIdKey>[],
    tx?: O
  ): ServerResultAsync<Array<InferSelectModel<TTable>>> {
    const db = tx ?? this.orm;
    const results: InferSelectModel<TTable>[] = [];
    for (const item of data) {
      const result = await this.updateRow(db, item);
      if (result.isErr()) return err(result.error);
      if (result.value) results.push(result.value);
    }
    return ok(results);
  }

  async softDeleteById(id: string, tx?: O): ServerResultAsync<{ id: string }> {
    const db = tx ?? this.orm;
    if (!this.table.deletedAt) return this.error("METHOD_NOT_SUPPORTED");

    const rowsResult = await this.throwableQuery(() =>
      db
        .update(this.table as any)
        .set({ deletedAt: new Date() })
        .where(eq(this.idColumn as PgColumn, id))
        .returning({
          id: this.idColumn as PgColumn,
        })
    );
    if (rowsResult.isErr()) return err(rowsResult.error);

    const rows = rowsResult.value as Array<{ id: string }>;
    if (rows.length === 0) return this.error("NOT_FOUND");
    return ok(rows[0] as { id: string });
  }

  async softDeleteManyById(
    ids: readonly string[],
    tx?: O
  ): ServerResultAsync<Array<{ id: string }>> {
    const db = tx ?? this.orm;
    if (!this.table.deletedAt) return this.error("METHOD_NOT_SUPPORTED");

    const rowsResult = await this.throwableQuery(() =>
      db
        .update(this.table as any)
        .set({ deletedAt: new Date() })
        .where(inArray(this.idColumn as PgColumn, ids as string[]))
        .returning({
          id: this.idColumn as PgColumn,
        })
    );
    if (rowsResult.isErr()) return err(rowsResult.error);

    const rows = rowsResult.value as Array<{ id: string }>;
    if (rows.length === 0) return this.error("NOT_FOUND");
    return ok(rows as { id: string }[]);
  }

  async deleteById(id: string, tx?: O): ServerResultAsync<{ id: string }> {
    const db = tx ?? this.orm;

    const rowsResult = await this.throwableQuery(() =>
      db
        .delete(this.table as any)
        .where(eq(this.idColumn as PgColumn, id))
        .returning({
          id: this.idColumn as PgColumn,
        })
    );
    if (rowsResult.isErr()) return err(rowsResult.error);

    const rows = rowsResult.value as Array<{ id: string }>;
    if (rows.length === 0) return this.error("NOT_FOUND");
    return ok(rows[0] as { id: string });
  }

  async deleteManyById(ids: readonly string[], tx?: O): ServerResultAsync<Array<{ id: string }>> {
    const db = tx ?? this.orm;

    if (ids.length === 0) {
      return ok<{ id: string }[]>([]);
    }

    const rowsResult = await this.throwableQuery(() =>
      db
        .delete(this.table as any)
        .where(inArray(this.idColumn as PgColumn, ids as string[]))
        .returning({
          id: this.idColumn as PgColumn,
        })
    );
    if (rowsResult.isErr()) return err(rowsResult.error);

    return ok(rowsResult.value as { id: string }[]);
  }
}

export class BaseExternaRepository extends Base {
  constructor() {
    super("repository");
  }
}
