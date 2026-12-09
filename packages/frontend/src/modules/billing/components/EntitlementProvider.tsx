import type { BackendTRPCRouter } from "@m5kdev/backend/types";
import { hashKey, useQuery } from "@tanstack/react-query";
import { type ReactNode, useContext } from "react";
import { AppConfigContext } from "../../app/components/AppConfigProvider";
import { useAppTRPC } from "../../app/hooks/useAppTrpc";
import { useSession } from "../../auth/hooks/useSession";

export { type EntitlementProviderValue, entitlementProviderContext } from "../entitlement.context";

import { entitlementProviderContext } from "../entitlement.context";

export function EntitlementProvider({ children }: { children: ReactNode }): ReactNode {
  const trpc = useAppTRPC<BackendTRPCRouter>();
  const { data: session } = useSession();
  const organizationId = session?.session.activeOrganizationId ?? undefined;
  const experienceId = useContext(AppConfigContext)?.experience?.id;
  const options = trpc.billing.getEntitlements.queryOptions(
    organizationId ? { organizationId } : undefined,
    {
      enabled: Boolean(organizationId),
      placeholderData: undefined,
    }
  );
  // Experience is only a local cache partition; the backend selects it from the validated request.
  const query = useQuery({ ...options, queryKeyHashFn: (key) => hashKey([key, { experienceId }]) });

  return (
    <entitlementProviderContext.Provider
      value={{
        organizationId,
        experienceId,
        snapshot:
          !query.isError &&
          query.data?.organizationId === organizationId &&
          (!experienceId || !query.data?.experienceId || query.data.experienceId === experienceId)
            ? query.data
            : undefined,
        isPending: query.isPending || query.isLoading,
        isError: query.isError,
      }}
    >
      {children}
    </entitlementProviderContext.Provider>
  );
}
