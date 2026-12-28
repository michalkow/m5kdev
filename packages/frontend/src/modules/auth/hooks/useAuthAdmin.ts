import {
  type AnyUseMutationOptions,
  type QueryClient,
  type UseQueryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { type AuthClient, getAuthClient } from "../auth.lib";
import {
  type ListUsersQueryArg,
  type ListUsersQueryInput,
  mapQueryInputToListUsersArg,
} from "./listUsersQuery";
import { useAuthClient } from "./useAuthClient";

export type { ListUsersQueryInput } from "./listUsersQuery";

type ListUsersArgs = Parameters<AuthClient["admin"]["listUsers"]>;

type ListUsersResult = Awaited<ReturnType<AuthClient["admin"]["listUsers"]>>;

/**
 * Data shape returned from Better Auth `admin.listUsers` (tRPC-style query data).
 */
export type ListUsersQueryData = NonNullable<ListUsersResult["data"]>;

export const AUTH_ADMIN_LIST_USERS_KEY = "auth-admin-list-users" as const;

function listUsersKeyFromArg(arg: ListUsersQueryArg) {
  return [AUTH_ADMIN_LIST_USERS_KEY, arg] as const;
}

/**
 * Query key factory (tRPC-style). Omit input to match all list-users queries for invalidation.
 */
export function listUsersQueryKey(input?: ListUsersQueryInput): readonly unknown[] {
  if (input === undefined) {
    return [AUTH_ADMIN_LIST_USERS_KEY] as const;
  }
  return listUsersKeyFromArg(mapQueryInputToListUsersArg(input));
}

/**
 * Query options factory for use with `useQuery`, table hooks, `useQueryWithParams`, or `queryClient.fetchQuery`.
 * Signature mirrors tRPC `procedure.queryOptions(input, opts?)`.
 */
export function listUsersQueryOptions(
  input: ListUsersQueryInput,
  opts?: Omit<
    UseQueryOptions<ListUsersQueryData, Error, ListUsersQueryData, readonly unknown[]>,
    "queryKey" | "queryFn"
  >
): UseQueryOptions<ListUsersQueryData, Error, ListUsersQueryData, readonly unknown[]> {
  const arg = mapQueryInputToListUsersArg(input);
  return {
    queryKey: listUsersKeyFromArg(arg),
    queryFn: async (): Promise<ListUsersQueryData> => {
      const { data, error } = await getAuthClient().admin.listUsers(arg);
      if (error) return Promise.reject(error);
      if (data == null) {
        return Promise.reject(new Error("listUsers returned no data"));
      }
      return data;
    },
    ...opts,
  };
}

export function invalidateListUsersQuery(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: [AUTH_ADMIN_LIST_USERS_KEY] });
}

export function useInvalidateListUsers(...args: ListUsersArgs) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: [AUTH_ADMIN_LIST_USERS_KEY, ...args] });
}

export function useListUsers(...args: ListUsersArgs) {
  const authClient = useAuthClient();
  return useQuery({
    queryKey: [AUTH_ADMIN_LIST_USERS_KEY, ...args],
    queryFn: async () => {
      const { data, error } = await authClient.admin.listUsers(...args);
      if (error) return Promise.reject(error);
      return data;
    },
  });
}

export function useRemoveUser(options: AnyUseMutationOptions) {
  const authClient = useAuthClient();
  return useMutation({
    mutationFn: (...args: Parameters<typeof authClient.admin.removeUser>) =>
      authClient.admin.removeUser(...args),
    ...options,
  });
}

export function useUpdateUser(options: AnyUseMutationOptions) {
  const authClient = useAuthClient();
  return useMutation({
    mutationFn: (...args: Parameters<typeof authClient.admin.updateUser>) =>
      authClient.admin.updateUser(...args),
    ...options,
  });
}

export function useBanUser(options: AnyUseMutationOptions) {
  const authClient = useAuthClient();
  return useMutation({
    mutationFn: (...args: Parameters<typeof authClient.admin.banUser>) =>
      authClient.admin.banUser(...args),
    ...options,
  });
}

export function useUnbanUser(options: AnyUseMutationOptions) {
  const authClient = useAuthClient();
  return useMutation({
    mutationFn: (...args: Parameters<typeof authClient.admin.unbanUser>) =>
      authClient.admin.unbanUser(...args),
    ...options,
  });
}

export function useImpersonateUser(options: AnyUseMutationOptions) {
  const authClient = useAuthClient();
  return useMutation({
    mutationFn: (...args: Parameters<typeof authClient.admin.impersonateUser>) =>
      authClient.admin.impersonateUser(...args),
    ...options,
  });
}

export function useStopImpersonating(options: AnyUseMutationOptions) {
  const authClient = useAuthClient();
  return useMutation({
    mutationFn: () => authClient.admin.stopImpersonating(),
    ...options,
  });
}
