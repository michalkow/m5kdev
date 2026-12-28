import type { ConnectProfile } from "./connect.types";

interface OpenIdUserInfo {
  sub: string;
  name?: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
  email?: string;
  email_verified?: boolean;
  locale?: string;
}

export async function fetchOpenIdProfile({
  endpoint,
  provider,
  accessToken,
}: {
  endpoint: string;
  provider: string;
  accessToken: string;
}): Promise<ConnectProfile> {
  const response = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    throw new Error(`${provider} API error: ${response.status} ${response.statusText}`);
  }
  const data = (await response.json()) as OpenIdUserInfo;
  return {
    providerAccountId: data.sub,
    displayName: data.name,
    avatarUrl: data.picture,
    accountType: "user",
    metadata: {
      givenName: data.given_name,
      familyName: data.family_name,
      email: data.email,
      emailVerified: data.email_verified,
      locale: data.locale,
    },
  };
}
