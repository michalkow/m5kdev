import type { QueryFilters } from "@m5kdev/commons/modules/schemas/query.schema";
import {
  type QueryWithParamsOptions,
  useQueryWithParams,
} from "@m5kdev/frontend/modules/table/hooks/useQueryWithParams";
import type { QueryParamsState } from "@m5kdev/frontend/modules/table/queryParams";
import type { UseQueryResult } from "@tanstack/react-query";
import type { RowSelectionState, Updater } from "@tanstack/react-table";
import { useCallback, useMemo, useState } from "react";
import { useNuqsQueryParams } from "./useNuqsQueryParams";

export interface TableParams extends QueryParamsState {
  rowSelection: RowSelectionState;
  setRowSelection: (updater: Updater<RowSelectionState>) => void;
}

/**
 * Alias for TableParams - used by TablePagination and other table components
 */
export type TableProps = TableParams;

export interface NuqsTableReturn<TData> {
  params: TableParams;
  query: UseQueryResult<TData>;
}

export interface NuqsTableOptions<TInput, TData> {
  getQueryOptions: QueryWithParamsOptions<TInput, TData>["getQueryOptions"];
  queryParams?: TInput;
  prefix?: string;
  additionalFilters?: QueryFilters;
  onAdditionalFiltersChange?: (filters: QueryFilters) => void;
}

const useNuqsTable = <TInput, TData>({
  getQueryOptions,
  queryParams = {} as TInput,
  prefix,
  additionalFilters,
  onAdditionalFiltersChange,
}: NuqsTableOptions<TInput, TData>): NuqsTableReturn<TData> => {
  const queryState = useNuqsQueryParams(prefix);

  const queryResult = useQueryWithParams({
    getQueryOptions,
    queryParams,
    queryState,
    grouping: queryState.grouping,
    additionalFilters,
  });

  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});

  // Keep additionalFilters on the query only. Showing them in the popover
  // re-injects rows the user cannot persist (they are not in `f`), which looks
  // like empty filters that return after Apply.
  const displayFilters = useMemo<QueryFilters>(
    () => queryState.filters ?? [],
    [queryState.filters]
  );

  const additionalColumnIds = useMemo(
    () => new Set(additionalFilters?.map((f) => f.columnId) ?? []),
    [additionalFilters]
  );

  const wrappedSetFilters = useCallback(
    (newFilters: QueryFilters) => {
      if (!additionalColumnIds.size) {
        queryState.setFilters?.(newFilters);
        return;
      }
      const ownFilters = newFilters.filter((f) => !additionalColumnIds.has(f.columnId));
      queryState.setFilters?.(ownFilters);

      if (onAdditionalFiltersChange) {
        const updatedAdditional = newFilters.filter((f) => additionalColumnIds.has(f.columnId));
        onAdditionalFiltersChange(updatedAdditional);
      }
    },
    [additionalColumnIds, queryState.setFilters, onAdditionalFiltersChange]
  );

  const params = useMemo(
    () => ({
      ...queryState,
      filters: displayFilters,
      setFilters: wrappedSetFilters,
      rowSelection,
      setRowSelection,
    }),
    [queryState, displayFilters, wrappedSetFilters, rowSelection]
  );

  return {
    params,
    query: queryResult,
  };
};

export default useNuqsTable;
