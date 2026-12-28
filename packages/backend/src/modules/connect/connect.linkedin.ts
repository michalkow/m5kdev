import type { ConnectProvider } from "./connect.types";
import { fetchOpenIdProfile } from "./connect.userinfo";

const LINKEDIN_USERINFO_URL = "https://api.linkedin.com/v2/userinfo";

export function createLinkedInProvider(
  options: Partial<
    Pick<ConnectProvider, "clientId" | "clientSecret" | "redirectUri" | "redirectUris">
  > = {}
): ConnectProvider {
  const clientId = options.clientId ?? process.env.LINKEDIN_CLIENT_ID;
  const clientSecret = options.clientSecret ?? process.env.LINKEDIN_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error(
      "Missing required LinkedIn OAuth environment variables: LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET"
    );
  }

  return {
    id: "linkedin",
    clientId,
    clientSecret,
    redirectUri: options.redirectUri,
    redirectUris: options.redirectUris,
    scopes: ["openid", "profile", "w_member_social"],
    // LinkedIn doesn't support PKCE - disable it
    supportsPKCE: false,
    issuerConfig: {
      issuer: "https://www.linkedin.com",
      authorization_endpoint: "https://www.linkedin.com/oauth/v2/authorization",
      token_endpoint: "https://www.linkedin.com/oauth/v2/accessToken",
      userinfo_endpoint: LINKEDIN_USERINFO_URL,
    },
    mapProfile: (accessToken) =>
      fetchOpenIdProfile({ endpoint: LINKEDIN_USERINFO_URL, provider: "LinkedIn", accessToken }),
  };
}
