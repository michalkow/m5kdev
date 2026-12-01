export type AuthSignupMethod = "email" | "google" | "linkedin" | "microsoft";
/** Return false to cancel initiation, or app-owned request metadata to proceed. */
export type AuthSignupPreparation =
  | false
  | {
      headers?: Record<string, string>;
      additionalData?: Record<string, string>;
    };
export type BeforeSignUp = (
  method: AuthSignupMethod
) => AuthSignupPreparation | Promise<AuthSignupPreparation>;
