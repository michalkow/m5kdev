import type { ReactElement, ReactNode } from "react";
import { Route } from "react-router";
import {
  AuthOrganizationAcceptInvitationRoute,
  type AuthOrganizationAcceptInvitationRouteProps,
} from "./AuthOrganizationAcceptInvitationRoute";
import { AuthPublicClaimAccountRoute } from "./AuthPublicClaimAccountRoute";
import { AuthPublicConsentRoute } from "./AuthPublicConsentRoute";
import { AuthPublicErrorRoute } from "./AuthPublicErrorRoute";
import { AuthPublicForgotPasswordRoute } from "./AuthPublicForgotPasswordRoute";
import { AuthPublicLayout } from "./AuthPublicLayout";
import { AuthPublicLoginRoute } from "./AuthPublicLoginRoute";
import { AuthPublicResetPasswordRoute } from "./AuthPublicResetPasswordRoute";
import { AuthPublicSignInCallbackRoute } from "./AuthPublicSignInCallbackRoute";
import { AuthPublicSignupRoute, type AuthPublicSignupRouteProps } from "./AuthPublicSignupRoute";

export interface AuthRouterProps extends AuthOrganizationAcceptInvitationRouteProps {
  header: ReactNode;
  loginElement?: ReactNode;
  signupElement?: ReactNode;
  consentElement?: ReactNode;
  termsOfServiceUrl?: string;
  privacyPolicyUrl?: string;
  signupProps?: Omit<AuthPublicSignupRouteProps, "providers" | "waitlist">;
  providers?: string[];
  waitlist?: boolean;
  onLocaleChange?: (locale: string) => void | Promise<void>;
}

export function AuthPublicRouter({
  header,
  providers,
  waitlist,
  onLocaleChange,
  loginElement,
  signupElement,
  consentElement,
  termsOfServiceUrl,
  privacyPolicyUrl,
  signupProps,
  ...invitationProps
}: AuthRouterProps): ReactElement {
  return (
    <>
      <Route path="/auth/sign-in/:attemptId" element={<AuthPublicSignInCallbackRoute />} />
      <Route
        path="/organization/accept-invitation"
        element={<AuthOrganizationAcceptInvitationRoute {...invitationProps} />}
      />
      <Route element={<AuthPublicLayout header={header} onLocaleChange={onLocaleChange} />}>
        <Route
          path="/login"
          element={
            loginElement === undefined ? (
              <AuthPublicLoginRoute
                providers={providers}
                termsOfServiceUrl={termsOfServiceUrl}
                privacyPolicyUrl={privacyPolicyUrl}
              />
            ) : (
              loginElement
            )
          }
        />
        <Route
          path="/signup"
          element={
            signupElement === undefined ? (
              <AuthPublicSignupRoute {...signupProps} providers={providers} waitlist={waitlist} />
            ) : (
              signupElement
            )
          }
        />
        <Route path="/forgot-password" element={<AuthPublicForgotPasswordRoute />} />
        <Route path="/reset-password" element={<AuthPublicResetPasswordRoute />} />
        <Route path="/claim-account" element={<AuthPublicClaimAccountRoute />} />
        <Route
          path="/consent"
          element={consentElement === undefined ? <AuthPublicConsentRoute /> : consentElement}
        />
        <Route path="/error-auth" element={<AuthPublicErrorRoute />} />
      </Route>
    </>
  );
}
