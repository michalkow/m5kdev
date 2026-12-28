import type { ConnectProvider } from "./connect.types";
import { fetchOpenIdProfile } from "./connect.userinfo";

const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";

export function createGoogleProvider(
  options: Partial<
    Pick<ConnectProvider, "clientId" | "clientSecret" | "redirectUri" | "redirectUris">
  > = {}
): ConnectProvider {
  const clientId = options.clientId ?? process.env.GOOGLE_CLIENT_ID;
  const clientSecret = options.clientSecret ?? process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error(
      "Missing required Google OAuth environment variables: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET"
    );
  }

  return {
    id: "google",
    clientId,
    clientSecret,
    redirectUri: options.redirectUri,
    redirectUris: options.redirectUris,
    scopes: ["openid", "email", "profile", "https://www.googleapis.com/auth/drive.readonly"],
    issuerUrl: "https://accounts.google.com",
    authorizationExtraParams: {
      access_type: "offline",
      prompt: "consent",
    },
    mapProfile: (accessToken) =>
      fetchOpenIdProfile({ endpoint: GOOGLE_USERINFO_URL, provider: "Google", accessToken }),
  };
}
