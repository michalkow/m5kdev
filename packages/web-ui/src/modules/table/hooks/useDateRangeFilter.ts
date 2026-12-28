import {
  type QueryWithParamsOptions,
  useQueryWithParams,
} from "@m5kdev/frontend/modules/table/hooks/useQueryWithParams";
import type { QueryParamsState } from "@m5kdev/frontend/modules/table/queryParams";
import type { UseQueryResult } from "@tanstack/react-query";
import { useNuqsQueryParams } from "./useNuqsQueryParams";

export interface DateRangeFilterReturn<TData> {
  params: QueryParamsState;
  query: UseQueryResult<TData>;
}

export interface DateRangeFilterOptions<TInput, TData> {
  getQueryOptions: QueryWithParamsOptions<TInput, TData>["getQueryOptions"];
  queryParams?: TInput;
}

export const useDateRangeFilter = <TInput, TData>({
  getQueryOptions,
  queryParams,
}: DateRangeFilterOptions<TInput, TData>): DateRangeFilterReturn<TData> => {
  const nuqs = useNuqsQueryParams();

  const queryResult = useQueryWithParams({
    getQueryOptions,
    queryParams,
    queryState: nuqs,
  });

  return {
    params: nuqs,
    query: queryResult,
  };
};
