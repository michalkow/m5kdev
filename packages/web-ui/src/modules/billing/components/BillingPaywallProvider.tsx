import { Button } from "@heroui/react";
import { useSession } from "@m5kdev/frontend/modules/auth/hooks/useSession";
import { BillingProvider } from "@m5kdev/frontend/modules/billing/components/BillingProvider";
import { EntitlementProvider } from "@m5kdev/frontend/modules/billing/components/EntitlementProvider";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { AuthOrganizationRequired } from "../../auth/components/AuthOrganizationRequired";
import { AuthOrganizationSelect } from "../../auth/components/AuthOrganizationSelect";
import { AuthUtilityImpersonationBanner } from "../../auth/components/AuthUtilityImpersonationBanner";
import { useBillingActions } from "../hooks/useBillingActions";

interface BillingPaywallProviderProps {
  children: ReactNode;
  loader?: ReactNode;
  planPage: ReactNode;
  skipPlanCheck?: boolean;
}

export function BillingPaywallProvider({
  children,
  loader,
  planPage,
  skipPlanCheck = false,
}: BillingPaywallProviderProps): ReactNode {
  const { t } = useTranslation("web-ui");
  return (
    <AuthOrganizationRequired>
      <BillingProvider
        loader={loader}
        skipPlanCheck={skipPlanCheck}
        errorPage={
          <>
            <BillingPaywallChrome />
            <p role="alert">{t("billing.loadError")}</p>
          </>
        }
        planPage={
          <>
            <BillingPaywallChrome />
            {planPage}
          </>
        }
        paymentMethodPage={
          <>
            <BillingPaywallChrome />
            <BillingAddPaymentMethodPage />
          </>
        }
      >
        <EntitlementProvider>{children}</EntitlementProvider>
      </BillingProvider>
    </AuthOrganizationRequired>
  );
}

function isUserRoleAdmin(user: unknown): boolean {
  if (typeof user !== "object" || user === null || !("role" in user)) {
    return false;
  }
  return user.role === "admin";
}

function BillingPaywallChrome(): ReactNode {
  const { t } = useTranslation("web-ui");
  const { data: session } = useSession();
  const isImpersonating = Boolean(session?.session?.impersonatedBy);
  const showAdminLink = isUserRoleAdmin(session?.user) && !isImpersonating;

  return (
    <div>
      <AuthUtilityImpersonationBanner />
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4">
        <AuthOrganizationSelect />
        {showAdminLink ? <Link to="/admin">{t("web-ui:billing.paywall.admin")}</Link> : null}
      </div>
    </div>
  );
}

function BillingAddPaymentMethodPage(): ReactNode {
  const { t } = useTranslation("web-ui");
  const billing = useBillingActions();

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col items-center gap-4 px-4 py-16 text-center">
      <p>{t("web-ui:billing.portal.addPaymentMethod")}</p>
      <Button
        isDisabled={!billing.canStart}
        isPending={billing.isPortalPending}
        onPress={() => void billing.startPortal()}
      >
        {t("web-ui:billing.portal.addPaymentMethodCta")}
      </Button>
    </div>
  );
}
