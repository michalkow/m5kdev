import { Card } from "@heroui/react";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { AuthPublicLoginForm } from "./AuthPublicLoginForm";

export function AuthPublicLoginRoute({
  providers,
  termsOfServiceUrl = "/terms-of-service",
  privacyPolicyUrl = "/privacy-policy",
}: {
  providers?: string[];
  termsOfServiceUrl?: string;
  privacyPolicyUrl?: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <Card.Header className="text-center flex flex-col gap-1">
          <p className="text-xl font-semibold">{t("web-ui:auth.login.welcome")}</p>
          <p className="text-sm text-default-600">
            {providers
              ? t("web-ui:auth.login.descriptionWithProviders")
              : t("web-ui:auth.login.description")}
          </p>
        </Card.Header>
        <Card.Content>
          <AuthPublicLoginForm providers={providers} />
        </Card.Content>
      </Card>
      <div className="text-balance text-center text-xs text-muted-foreground [&_a]:underline [&_a]:underline-offset-4 [&_a]:hover:text-primary  ">
        {t("web-ui:common.byClickingContinue")}{" "}
        <Link to={termsOfServiceUrl}>{t("web-ui:common.termsOfService")}</Link>{" "}
        {t("web-ui:common.and")}{" "}
        <Link to={privacyPolicyUrl}>{t("web-ui:common.privacyPolicy")}</Link>.
      </div>
    </div>
  );
}
