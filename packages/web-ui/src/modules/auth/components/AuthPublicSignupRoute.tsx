import { Alert, Card } from "@heroui/react";
import type { BackendTRPCRouter } from "@m5kdev/backend/types";
import { useAppTRPC } from "@m5kdev/frontend/modules/app/hooks/useAppTrpc";
import { useQuery } from "@tanstack/react-query";
import { useQueryState } from "nuqs";
import type { ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { BeforeSignUp } from "../auth.signup";
import { AuthPublicProviders } from "./AuthPublicProviders";
import { AuthPublicSignupForm } from "./AuthPublicSignupFormRoute";
import { AuthPublicWaitlistCard } from "./AuthPublicWaitlistCard";
import { AuthPublicWaitlistCodeValidation } from "./AuthPublicWaitlistCodeValidation";

export interface AuthPublicSignupRouteProps {
  beforeSignUp?: BeforeSignUp;
  children?: ReactNode;
  providers?: string[];
  waitlist?: boolean;
}

export function AuthPublicSignupRoute({
  providers,
  waitlist = false,
  beforeSignUp,
  children,
}: AuthPublicSignupRouteProps): ReactElement {
  const { t } = useTranslation("web-ui");

  const [experienceFlow] = useQueryState("experienceFlow");
  const [code] = useQueryState("code");
  const [invitation] = useQueryState("invitation");
  const [email] = useQueryState("email");
  const [trialPriceId] = useQueryState("price");

  const hasWaitlist = waitlist;
  const hasInvitation = !!invitation;

  const trpc = useAppTRPC<BackendTRPCRouter>();
  const {
    data: invitationData,
    isPending: invitationPending,
    error: invitationError,
  } = useQuery(
    trpc.auth.readInvitation.queryOptions(
      { id: invitation || "", experienceFlow: experienceFlow ?? undefined },
      { enabled: hasInvitation }
    )
  );

  const waitlistQuery = useQuery(
    trpc.auth.validateWaitlistCode.queryOptions(
      { code: code ?? "", experienceFlow: experienceFlow ?? undefined },
      { enabled: hasWaitlist && !!code && !hasInvitation }
    )
  );
  const pending =
    (hasInvitation && invitationPending) ||
    (hasWaitlist && !!code && !hasInvitation && waitlistQuery.isPending);
  const invalid =
    invitationError ||
    (hasWaitlist &&
      code &&
      !hasInvitation &&
      (waitlistQuery.error || (waitlistQuery.data && waitlistQuery.data.status !== "VALID")));
  if (pending || invalid)
    return (
      <Alert status={invalid ? "danger" : "default"}>
        <Alert.Content>
          <Alert.Title>
            {t(invalid ? "web-ui:auth.continuation.invalid" : "web-ui:auth.continuation.loading")}
          </Alert.Title>
        </Alert.Content>
      </Alert>
    );

  return (
    <div className="flex flex-col gap-6">
      {hasInvitation && invitationData && (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>
              {t("web-ui:auth.signup.invitation.title", {
                organizationName:
                  invitationData.name ?? t("web-ui:auth.signup.invitation.unnamedOrganization"),
              })}
            </Alert.Title>
            <Alert.Description>
              {t("web-ui:auth.signup.invitation.description", {
                email: invitationData.email,
              })}
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      {hasWaitlist && !code && !hasInvitation ? (
        <AuthPublicWaitlistCard />
      ) : (
        <Card>
          <Card.Header className="text-center flex flex-col gap-1">
            <p className="text-xl font-semibold">{t("web-ui:auth.signup.createAccount")}</p>
            <p className="text-sm text-default-600">{t("web-ui:auth.signup.description")}</p>
          </Card.Header>
          <Card.Content>
            <div className="grid gap-6">
              {hasWaitlist && code && (
                <AuthPublicWaitlistCodeValidation code={code} experienceFlow={experienceFlow} />
              )}
              <AuthPublicProviders
                providers={providers}
                code={code}
                invitation={invitation}
                trialPriceId={trialPriceId}
                experienceFlow={experienceFlow}
                requestSignUp
                beforeSignUp={beforeSignUp}
              />
              <AuthPublicSignupForm
                code={code}
                invitation={invitation}
                email={email}
                waitlist={hasWaitlist}
                trialPriceId={trialPriceId}
                experienceFlow={experienceFlow}
                beforeSignUp={beforeSignUp}
              >
                {children}
              </AuthPublicSignupForm>
            </div>
          </Card.Content>
        </Card>
      )}
      <div className="text-center text-xs text-muted-foreground">
        {t("web-ui:auth.signup.alreadyHaveAccount")}{" "}
        <Link to="/login" className="underline underline-offset-4 hover:text-primary">
          {t("web-ui:auth.login.button")}
        </Link>
      </div>
    </div>
  );
}
