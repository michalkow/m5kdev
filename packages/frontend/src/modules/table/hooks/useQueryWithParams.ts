import type { QueryFilters } from "@m5kdev/commons/modules/schemas/query.schema";
import { queryFiltersToMatch } from "@m5kdev/commons/modules/schemas/queryMatch";
import { type UseQueryOptions, type UseQueryResult, useQuery } from "@tanstack/react-query";
import type { GroupingState } from "@tanstack/react-table";
import { useEffect, useMemo, useRef } from "react";
import type { QueryParamsState } from "../queryParams";

/**
 * Flexible query options type that accepts both standard TanStack Query options
 * and tRPC's queryOptions function return type.
 * Uses permissive generics to handle type differences between TanStack Query and tRPC.
 */
type QueryOptionsLike<TData> = UseQueryOptions<TData, any, TData, any>;

/**
 * Function type that accepts both standard query options functions and tRPC's queryOptions.
 * tRPC's queryOptions accepts (input, opts?) while standard functions may only accept (input).
 */
type GetQueryOptionsFn<TInput, TData> = (input: TInput, ...args: any[]) => QueryOptionsLike<TData>;

const FETCH_ALL_LIMIT = 99999;

export interface QueryWithParamsOptions<TInput, TData> {
  getQueryOptions: GetQueryOptionsFn<TInput, TData>;
  queryParams?: TInput;
  queryState: Pick<QueryParamsState, "filters" | "sort" | "order" | "page" | "limit" | "q">;
  grouping?: GroupingState;
  additionalFilters?: QueryFilters;
  enabled?: boolean;
}

export const useQueryWithParams = <TInput, TData>({
  getQueryOptions,
  queryParams = {} as TInput,
  queryState,
  grouping = [],
  additionalFilters,
  enabled = true,
}: QueryWithParamsOptions<TInput, TData>): UseQueryResult<TData> => {
  const { filters, sort, order, page, limit, q } = queryState;
  const isGrouped = grouping.length > 0;

  const input = useMemo(() => {
    let mergedFilters: QueryFilters | undefined;
    if (additionalFilters?.length) {
      const additionalColumnIds = new Set(additionalFilters.map((f) => f.columnId));
      const ownFiltersOnly = (filters ?? []).filter((f) => !additionalColumnIds.has(f.columnId));
      mergedFilters = [...additionalFilters, ...ownFiltersOnly];
    } else {
      mergedFilters = filters;
    }

    const qPayload = q?.trim() || undefined;

    return {
      ...queryParams,
      page: isGrouped ? 1 : page,
      limit: isGrouped ? FETCH_ALL_LIMIT : limit,
      sort,
      order: order ?? undefined,
      filters: mergedFilters,
      match: queryFiltersToMatch(mergedFilters),
      ...(qPayload !== undefined ? { q: qPayload } : {}),
    };
  }, [queryParams, page, limit, sort, order, filters, isGrouped, additionalFilters, q]);

  const prevIsGroupedRef = useRef(isGrouped);

  const groupingTransitioned = prevIsGroupedRef.current !== isGrouped;

  useEffect(() => {
    prevIsGroupedRef.current = isGrouped;
  }, [isGrouped]);

  const queryOptions = useMemo(
    () => ({
      ...getQueryOptions(input),
      placeholderData: groupingTransitioned
        ? undefined
        : (previousData: TData | undefined) => previousData,
      enabled,
    }),
    [getQueryOptions, input, enabled, groupingTransitioned]
  );

  return useQuery(queryOptions as any) as UseQueryResult<TData>;
};
