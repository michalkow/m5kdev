import type { ServerEventEnvelope } from "@m5kdev/commons/modules/base/server-event.schema";
import type { QueryClient, QueryFunctionContext } from "@tanstack/react-query";

export const NOTIFICATION_INBOX_QUERY_KEY = ["notification", "inbox"] as const;
export const NOTIFICATION_PREFERENCES_QUERY_KEY = ["notification", "preferences"] as const;

export function notificationInboxQueryKey(
  organizationId: string | null | undefined
): readonly [string, string, string] {
  return [...NOTIFICATION_INBOX_QUERY_KEY, organizationId ?? "none"];
}

export function notificationPreferencesQueryKey(
  organizationId: string | null | undefined
): readonly [string, string, string] {
  return [...NOTIFICATION_PREFERENCES_QUERY_KEY, organizationId ?? "none"];
}

export function shouldInvalidateNotificationInbox(input: {
  event: ServerEventEnvelope;
  activeOrganizationId: string | null | undefined;
}): boolean {
  if (input.event.resource !== "notification") return false;
  if (!input.activeOrganizationId) return false;
  return input.event.organizationId === input.activeOrganizationId;
}

export function invalidateNotificationInbox(
  queryClient: QueryClient,
  organizationId: string | null | undefined
): void {
  void queryClient.invalidateQueries({ queryKey: notificationInboxQueryKey(organizationId) });
}

export function invalidateNotificationPreferences(
  queryClient: QueryClient,
  organizationId: string | null | undefined
): void {
  void queryClient.invalidateQueries({
    queryKey: notificationPreferencesQueryKey(organizationId),
  });
}

type NotificationQuery<TQuery> = {
  organizationId: string | null | undefined;
} & ({ listOptions: TQuery } | { queryOptions: (input?: { organizationId: string }) => TQuery });

function scopedQuery<TQuery extends object>(
  input: NotificationQuery<TQuery>,
  key: typeof notificationInboxQueryKey
) {
  const { organizationId } = input;
  const listOptions =
    "queryOptions" in input
      ? input.queryOptions(organizationId ? { organizationId } : undefined)
      : input.listOptions;
  const options = {
    ...listOptions,
    queryKey: key(organizationId),
    enabled: Boolean(organizationId),
  };
  if ("queryKey" in listOptions && "queryFn" in listOptions) {
    const { queryFn, queryKey } = listOptions;
    if (typeof queryFn === "function") {
      // tRPC reads the procedure from its original key. Inherit the lazy abort signal.
      return {
        ...options,
        queryFn: (context: QueryFunctionContext) =>
          queryFn(Object.create(context, { queryKey: { value: queryKey } })),
      };
    }
  }
  return options;
}

export function createNotificationInboxQuery<TQuery extends object>(
  input: NotificationQuery<TQuery>
) {
  return scopedQuery(input, notificationInboxQueryKey);
}

export function createNotificationPreferencesQuery<TQuery extends object>(
  input: NotificationQuery<TQuery>
) {
  return scopedQuery(input, notificationPreferencesQueryKey);
}

export function handleNotificationInboxServerEvent(input: {
  event: ServerEventEnvelope;
  activeOrganizationId: string | null | undefined;
  queryClient: QueryClient;
}): void {
  if (!shouldInvalidateNotificationInbox(input)) return;
  invalidateNotificationInbox(input.queryClient, input.activeOrganizationId);
}
