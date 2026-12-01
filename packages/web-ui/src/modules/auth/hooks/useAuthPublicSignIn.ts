import { toast } from "@heroui/react";
import { useAppConfig } from "@m5kdev/frontend/modules/app/hooks/useAppConfig";
import { useAuthClient } from "@m5kdev/frontend/modules/auth/hooks/useAuthClient";
import { useSession } from "@m5kdev/frontend/modules/auth/hooks/useSession";
import { useTranslation } from "react-i18next";
import type { BeforeSignUp } from "../auth.signup";
import { createSignInRedirect } from "../utils/signInRedirect";

export function useAuthPublicSignIn({
  returnTo,
  requestSignUp,
  additionalData,
  beforeSignUp,
}: {
  returnTo: string;
  requestSignUp: boolean;
  additionalData: Record<string, string>;
  beforeSignUp?: BeforeSignUp;
}): (provider: "google" | "linkedin" | "microsoft") => Promise<void> {
  const { appUrl } = useAppConfig();
  const authClient = useAuthClient();
  const { data: session, hasSignInHandler } = useSession();
  const { t } = useTranslation();

  return async (provider: "google" | "linkedin" | "microsoft") => {
    let redirect: ReturnType<typeof createSignInRedirect> | null = null;
    try {
      const prepared = requestSignUp ? await beforeSignUp?.(provider) : undefined;
      if (prepared === false) return;
      redirect = hasSignInHandler
        ? createSignInRedirect({ appUrl, returnTo, previousSessionId: session?.session.id ?? null })
        : null;
      const result = await authClient.signIn.social(
        {
          provider,
          requestSignUp,
          additionalData: { ...prepared?.additionalData, ...additionalData },
          callbackURL: redirect?.callbackURL ?? `${appUrl}${returnTo}`,
        },
        prepared?.headers ? { headers: prepared.headers } : undefined
      );
      if (result.error) {
        redirect?.clear();
        toast.danger(t("web-ui:auth.errors.invitationCodeInvalid"));
      }
    } catch (error) {
      redirect?.clear();
      toast.danger(t("web-ui:auth.errors.server"), {
        description: error instanceof Error ? error.message : undefined,
      });
    }
  };
}
