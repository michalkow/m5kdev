import { Button, Chip } from "@heroui/react";
import type { BackendTRPCRouter } from "@m5kdev/backend/types";
import { useAppTRPC } from "@m5kdev/frontend/modules/app/hooks/useAppTrpc";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

/** Administrative explanation of the same access evaluator used by protected operations. */
export function BillingProductAccessPanel({ organizationId }: { organizationId: string }) {
  const trpc = useAppTRPC<BackendTRPCRouter>();
  const { t } = useTranslation();
  const query = useQuery(
    trpc.billing.getAdminProductAccess.queryOptions(
      { organizationId },
      { placeholderData: undefined }
    )
  );
  if (query.isPending) return <p role="status">{t("web-ui:billing.admin.accessLoading")}</p>;
  if (query.isError)
    return (
      <div role="alert">
        <p>{t("web-ui:billing.loadError")}</p>
        <Button onPress={() => void query.refetch()}>
          {t("web-ui:billing.admin.retryAccess")}
        </Button>
      </div>
    );
  const data = query.data;
  if (!data || data.organizationId !== organizationId)
    return <p role="status">{t("web-ui:billing.admin.accessLoading")}</p>;
  const evaluation = data.access;
  const source = evaluation.state === "ready" ? evaluation.value.source : undefined;
  return (
    <section className="space-y-4" aria-label={t("web-ui:billing.admin.productAccess")}>
      <p>{t(`web-ui:billing.admin.environment.${data.environment}`)}</p>
      {evaluation.state === "error" ? (
        <div role="alert">
          <p>{t("web-ui:billing.admin.unknownTestPlan", { name: evaluation.testPlanName })}</p>
          <p>{t("web-ui:billing.admin.repairTestPlan")}</p>
        </div>
      ) : (
        <>
          <p>
            {t("web-ui:billing.admin.accessSource")}:{" "}
            {t(`web-ui:billing.admin.accessSource.${evaluation.value.source.kind}`)}
          </p>
          {source && "planName" in source ? <p>{source.planName}</p> : null}
          <p>
            {t("web-ui:billing.admin.accessBundles")}: {evaluation.value.bundles.join(", ") || "—"}
          </p>
          <p>
            {t("web-ui:billing.admin.accessCapabilities")}:{" "}
            {evaluation.value.allowedCapabilities.join(", ") || "—"}
          </p>
        </>
      )}
      <div>
        <h3 className="font-semibold">{t("web-ui:billing.admin.independentSubscription")}</h3>
        <p>
          {data.subscription
            ? `${data.subscription.plan} · ${data.subscription.status}`
            : t("web-ui:billing.admin.noStripeSubscription")}
        </p>
        <p className="text-sm text-muted">{t("web-ui:billing.admin.testPlanCharges")}</p>
      </div>
      <ul className="space-y-3">
        {data.experiences.map((experience) => (
          <li key={experience.id} className="space-y-1 rounded-lg border p-3">
            <h3 className="font-semibold">
              {experience.name} · {experience.product}
            </h3>
            <Chip variant="soft">{t(`web-ui:billing.admin.availability.${experience.state}`)}</Chip>
            <p>{t(`web-ui:billing.admin.accessReason.${experience.reason}`)}</p>
            <p className="text-sm">
              {t("web-ui:billing.admin.accessCapabilities")}:{" "}
              {experience.allowedCapabilities.join(", ") || "—"}
            </p>
            {experience.missingCapabilities.length ? (
              <p className="text-sm">
                {t("web-ui:billing.admin.missingCapabilities")}:{" "}
                {experience.missingCapabilities.join(", ")}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
