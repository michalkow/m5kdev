import { asc, desc } from "drizzle-orm";
import type { PgTableWithColumns } from "drizzle-orm/pg-core";

/**
 * Sorts by the requested column or falls back to createdAt, then id.
 * Defaults to descending order and throws if the selected column is missing.
 */
export const applySorting = <TQuery, TTable extends PgTableWithColumns<any>>(
  query: TQuery,
  table: TTable,
  sort?: string,
  order?: "asc" | "desc"
): TQuery => {
  const column = sort ? table[sort] : table.createdAt || table.id;
  if (!column) throw new Error(`Column ${sort} not found in table ${table.name}`);
  (query as any).orderBy(order === "asc" ? asc(column) : desc(column));
  return query;
};
