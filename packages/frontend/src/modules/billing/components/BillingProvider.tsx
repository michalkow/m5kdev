import type { BackendTRPCRouter } from "@m5kdev/backend/types";
import type { ActiveSubscription } from "@m5kdev/commons/modules/billing/billing.schema";
import { hashKey, useQuery } from "@tanstack/react-query";
import i18n from "i18next";
import { createContext, useContext } from "react";
import { AppConfigContext } from "../../app/components/AppConfigProvider";
import { useAppTRPC } from "../../app/hooks/useAppTrpc";
import { useSession } from "../../auth/hooks/useSession";

export const billingProviderContext = createContext<{
  isLoading: boolean;
  isError?: boolean;
  data: ActiveSubscription | null;
}>({
  isLoading: true,
  data: null,
});

export function BillingProvider({
  children,
  loader,
  planPage,
  paymentMethodPage,
  errorPage,
  skipPlanCheck = false,
}: {
  children: React.ReactNode;
  loader?: React.ReactNode;
  planPage: React.ReactNode;
  paymentMethodPage?: React.ReactNode;
  errorPage?: React.ReactNode;
  skipPlanCheck?: boolean;
}): React.ReactNode {
  const trpc = useAppTRPC<BackendTRPCRouter>();
  const { data: session } = useSession();
  const organizationId = session?.session.activeOrganizationId ?? undefined;
  const experienceId = useContext(AppConfigContext)?.experience?.id;
  const accessOptions = trpc.billing.getOrganizationAccess.queryOptions(
    organizationId ? { organizationId } : undefined,
    { enabled: Boolean(organizationId) && !skipPlanCheck, placeholderData: undefined }
  );
  const access = useQuery({
    ...accessOptions,
    queryKeyHashFn: (key) => hashKey([key, { experienceId }]),
  });
  // Legacy single-Experience clients have no ID; the server still selects their Experience.
  const effectiveAccess =
    !access.isError &&
    access.data?.organizationId === organizationId &&
    (!experienceId || !access.data?.experienceId || access.data.experienceId === experienceId)
      ? access.data
      : undefined;
  const subscriptionBacked = effectiveAccess?.source.kind === "subscription";

  const subscription = useQuery(
    trpc.billing.getActiveSubscription.queryOptions(
      organizationId ? { organizationId } : undefined,
      {
        placeholderData: undefined,
        staleTime: 0,
        enabled: !skipPlanCheck && subscriptionBacked,
      }
    )
  );

  const activeSubscription =
    !subscription.isError && subscription.data?.referenceId === organizationId
      ? subscription.data
      : undefined;
  if (skipPlanCheck) {
    return (
      <billingProviderContext.Provider value={{ isLoading: false, data: null }}>
        {children}
      </billingProviderContext.Provider>
    );
  }

  if (access.isError || (subscriptionBacked && subscription.isError)) {
    return (
      errorPage ?? (
        <p role="alert">
          {i18n.t("web-ui:billing.loadError", {
            defaultValue: "Unable to load billing. Try again.",
          })}
        </p>
      )
    );
  }

  if (access.isPending || !organizationId || !effectiveAccess) {
    return loader ? loader : "Loading...";
  }

  // Legacy exemption is migration-only until #167; see docs/agents/test-plan-migration.md.
  if (
    effectiveAccess.source.kind === "test_plan" ||
    effectiveAccess.source.kind === "legacy_exemption"
  ) {
    return (
      <billingProviderContext.Provider value={{ isLoading: false, data: null }}>
        {children}
      </billingProviderContext.Provider>
    );
  }

  // Commercial admission is separate from the entered product's Capability intersection.
  if (!effectiveAccess.hasAccess) return planPage;

  if (subscription.isPending) {
    return loader ? loader : "Loading...";
  }

  if (!activeSubscription) {
    return planPage;
  }

  if (activeSubscription.ownerMustAddPaymentMethod) {
    return paymentMethodPage ?? "Add a payment method";
  }

  return (
    <billingProviderContext.Provider value={{ isLoading: false, data: activeSubscription }}>
      {children}
    </billingProviderContext.Provider>
  );
}
