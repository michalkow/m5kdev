import { Button } from "@heroui/react";
import { useAppConfig } from "@m5kdev/frontend/modules/app/hooks/useAppConfig";
import { useTranslation } from "react-i18next";
import { GoogleIcon } from "../../../icons/GoogleIcon";
import { LinkedInIcon } from "../../../icons/LinkedInIcon";
import { MicrosoftIcon } from "../../../icons/MicrosoftIcon";
import type { BeforeSignUp } from "../auth.signup";
import { useAuthPublicSignIn } from "../hooks/useAuthPublicSignIn";
import { resolvePublicLocale } from "../utils/authLocale";
import { AuthPublicLastUsedBadge } from "./AuthPublicLastUsedBadge";

const providerButtons = [
  { id: "google", Icon: GoogleIcon, className: "w-full gap-2" },
  { id: "linkedin", Icon: LinkedInIcon, className: "w-full" },
  { id: "microsoft", Icon: MicrosoftIcon, className: "w-full" },
] as const;

export function AuthPublicProviders({
  providers,
  lastMethod,
  code,
  invitation,
  requestSignUp = false,
  returnTo = "/",
  trialPriceId,
  experienceFlow,
  beforeSignUp,
}: {
  providers?: string[];
  code?: string | null;
  requestSignUp?: boolean;
  lastMethod?: string | null;
  returnTo?: string;
  invitation?: string | null;
  trialPriceId?: string | null;
  experienceFlow?: string | null;
  beforeSignUp?: BeforeSignUp;
}) {
  const { t } = useTranslation();
  const { locales } = useAppConfig();
  const additionalData = {
    ...(experienceFlow ? { experienceFlow } : {}),
    ...(code ? { waitlistInvitationCode: code } : {}),
    ...(invitation ? { organizationInvitationCode: invitation } : {}),
    ...(locales ? { userLocale: resolvePublicLocale(locales) } : {}),
    ...(trialPriceId ? { userPriceId: trialPriceId } : {}),
  };

  const signIn = useAuthPublicSignIn({ returnTo, requestSignUp, additionalData, beforeSignUp });
  if (!providers || providers.length === 0) return null;

  return (
    <>
      <div className="flex flex-col gap-4">
        {providerButtons
          .filter(({ id }) => providers.includes(id))
          .map(({ id, Icon, className }) => (
            <AuthPublicLastUsedBadge key={id} lastMethod={lastMethod} method={id}>
              <Button
                type="button"
                variant="outline"
                className={className}
                onPress={() => void signIn(id)}
              >
                <Icon className="h-5 w-5" />
                {t(`web-ui:auth.login.${id}`)}
              </Button>
            </AuthPublicLastUsedBadge>
          ))}
      </div>
      <div className="relative text-center text-sm after:absolute after:inset-0 after:top-1/2 after:z-0 after:flex after:items-center after:border-t after:border-border">
        <span className="relative z-10 bg-background px-2 text-muted-foreground">
          {t("web-ui:auth.login.orContinueWith")}
        </span>
      </div>
    </>
  );
}
