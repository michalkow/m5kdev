import type { BackendTRPCRouter } from "@m5kdev/backend/types";
import { transformer } from "@m5kdev/commons/utils/trpc";
import type { APIRequestContext, Page, Response, TestInfo } from "@playwright/test";
import { expect } from "@playwright/test";
import { createTRPCClient, httpBatchLink } from "@trpc/client";
import { type E2EProfile, profileUrls } from "../servers";

export type Profile = "standard" | "waitlist" | "expoStandard" | "expoWaitlist";

export type StoredEmail = {
  id: string;
  to: string | string[];
  templateId: string;
  subject: string;
  previewText: string;
  props: Record<string, unknown>;
  html?: string;
};

export type UserHarnessState = {
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    role: string | null;
    banned: boolean | null;
  };
  organizations: Array<{
    id: string;
    name: string;
    slug: string | null;
    type: string | null;
    parentId: string | null;
    role: string;
    memberId: string;
  }>;
  credentialAccount: boolean;
  accountClaims: Array<{
    id: string;
    status: string;
    claimUserId: string | null;
    claimedEmail: string | null;
    claimedAt: string | null;
    expiresAt: string | null;
  }>;
  pendingAccountClaims: number;
  acceptedAccountClaims: number;
  latestSession: {
    id: string;
    userId: string;
    activeOrganizationId: string | null;
    activeOrganizationMemberId: string | null;
    activeOrganizationRole: string | null;
    activeOrganizationType: string | null;
    impersonatedBy: string | null;
    createdAt: string;
  } | null;
};

type AuthFetchOptions = {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
};

export type AuthFetchResult = {
  ok: boolean;
  status: number;
  statusText: string;
  text: string;
  json: unknown;
};

function createProfile(profile: E2EProfile, expo = false) {
  return {
    ...profileUrls(profile, expo),
    adminEmail: `admin.${profile}@auth-e2e.local`,
    adminPassword: "password1234",
  };
}

export const profiles = {
  standard: createProfile("standard"),
  waitlist: createProfile("waitlist"),
  expoStandard: createProfile("standard", true),
  expoWaitlist: createProfile("waitlist", true),
} satisfies Record<Profile, ReturnType<typeof createProfile>>;

export function profileFrom(testInfo: TestInfo): Profile {
  if (testInfo.project.name === "expo-waitlist") return "expoWaitlist";
  if (testInfo.project.name === "expo-standard") return "expoStandard";
  return testInfo.project.name === "waitlist" ? "waitlist" : "standard";
}

export async function clearEmails(request: APIRequestContext, profile: Profile) {
  const response = await request.delete(`${profiles[profile].serverUrl}/__emails`);
  expect(response.ok()).toBe(true);
}

export async function latestEmail(
  request: APIRequestContext,
  profile: Profile,
  filter: { to?: string; templateId?: string }
) {
  const url = new URL(`${profiles[profile].serverUrl}/__emails/latest.json`);
  if (filter.to) url.searchParams.set("to", filter.to);
  if (filter.templateId) url.searchParams.set("templateId", filter.templateId);
  await expect
    .poll(async () => {
      const response = await request.get(url.toString());
      return response.ok();
    })
    .toBe(true);

  const response = await request.get(url.toString());
  expect(response.ok()).toBe(true);
  return (await response.json()) as StoredEmail;
}

export async function expectWaitlistEmails(
  request: APIRequestContext,
  profile: Profile,
  email: string
) {
  const confirmation = await latestEmail(request, profile, {
    to: email,
    templateId: "waitlist-confirmation",
  });
  expect(confirmation.subject).toContain("waitlist");

  const systemNotification = await latestEmail(request, profile, {
    to: "ops@auth-e2e.local",
    templateId: "system-waitlist-notification",
  });
  expect(systemNotification.props.email).toBe(email);
}

export async function getUserState(request: APIRequestContext, profile: Profile, email: string) {
  const url = new URL(`${profiles[profile].serverUrl}/__auth-e2e/user.json`);
  url.searchParams.set("email", email);
  const response = await request.get(url.toString());
  if (!response.ok()) {
    throw new Error(`${response.status()} ${response.statusText()}: ${await response.text()}`);
  }
  return (await response.json()) as UserHarnessState;
}

export async function expectAdditionalMembership(
  request: APIRequestContext,
  profile: Profile,
  email: string,
  organizationId: string,
  memberId: string | undefined
) {
  expect(memberId).toBeTruthy();
  await expect
    .poll(async () => (await getUserState(request, profile, email)).organizations.length)
    .toBe(2);

  const state = await getUserState(request, profile, email);
  expect(state.organizations).toContainEqual(
    expect.objectContaining({ id: organizationId, memberId })
  );
  expect(state.latestSession).toMatchObject({
    activeOrganizationId: organizationId,
    activeOrganizationMemberId: memberId,
  });
}

export async function expectMembership(
  request: APIRequestContext,
  profile: Profile,
  email: string,
  organizationId: string,
  expected: { memberId: string | undefined } | { role: string } | null
) {
  await expect
    .poll(async () => {
      const state = await getUserState(request, profile, email);
      return state.organizations.find((organization) => organization.id === organizationId) ?? null;
    })
    .toEqual(expected === null ? null : expect.objectContaining(expected));
}

export async function createProvisionedClaimUser(
  request: APIRequestContext,
  profile: Profile,
  email: string,
  options: { expiresInHours?: number } = {}
) {
  const response = await request.post(
    `${profiles[profile].serverUrl}/__auth-e2e/provisioned-claim-user`,
    {
      data: {
        email,
        expiresInHours: options.expiresInHours,
      },
    }
  );
  if (!response.ok()) {
    throw new Error(`${response.status()} ${response.statusText()}: ${await response.text()}`);
  }
  return (await response.json()) as {
    user: { id: string; email: string };
    organization: { id: string };
    claim: { id: string } | null;
  };
}

export async function seedOrganizations(
  request: APIRequestContext,
  profile: Profile,
  input: { prefix: string; count: number }
) {
  const response = await request.post(`${profiles[profile].serverUrl}/__auth-e2e/organizations`, {
    data: input,
  });
  if (!response.ok()) {
    throw new Error(`${response.status()} ${response.statusText()}: ${await response.text()}`);
  }
  await response.json();
}

export async function verifyLatestEmail(
  request: APIRequestContext,
  profile: Profile,
  email: string,
  { followRedirects = false } = {}
) {
  const verification = await latestEmail(request, profile, {
    to: email,
    templateId: "verification",
  });
  const response = await request.get(
    emailUrl(verification),
    followRedirects ? {} : { maxRedirects: 0 }
  );
  expect(
    response.ok() || (!followRedirects && response.status() >= 300 && response.status() < 400),
    `${response.status()} ${response.statusText()}: ${await response.text()}`
  ).toBe(true);
}

export function emailUrl(email: StoredEmail) {
  const url = email.props.url;
  if (typeof url !== "string") {
    throw new Error(`Stored email ${email.id} does not include props.url`);
  }
  return url;
}

export async function signUp(page: Page, email: string, password: string) {
  await page.goto("/signup");
  await page.locator('[name="signup-email"]').fill(email);
  await page.locator('[name="signup-password"]').fill(password);
  await page.getByRole("button", { name: /sign up/i }).click();
}

export async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.locator('[name="login-email"]').fill(email);
  await page.locator('[name="login-password"]').fill(password);
  await page.getByRole("button", { name: /^login$/i }).click();
  await expect(page.getByTestId("session-email")).toContainText(email);
}

export async function expectLoginRejected(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.locator('[name="login-email"]').fill(email);
  await page.locator('[name="login-password"]').fill(password);
  const responsePromise = page.waitForResponse(
    (response) =>
      response.url().includes("/api/auth/sign-in/email") && response.request().method() === "POST"
  );
  await page.getByRole("button", { name: /^login$/i }).click();
  const response = await responsePromise;
  expect(
    response.ok(),
    `${response.status()} ${response.statusText()}: ${await response.text()}`
  ).toBe(false);
}

export async function authFetch(
  page: Page,
  profile: Profile,
  path: string,
  options: AuthFetchOptions = {}
): Promise<AuthFetchResult> {
  return page.evaluate(
    async ({ options, path, serverUrl }) => {
      const headers = { ...(options.headers ?? {}) };
      const init: RequestInit = {
        method: options.method ?? "GET",
        credentials: "include",
        headers,
      };
      if (options.body !== undefined) {
        headers["content-type"] = "application/json";
        init.body = JSON.stringify(options.body);
      }

      const response = await fetch(`${serverUrl}${path}`, init);
      const text = await response.text();
      let json: unknown = null;
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }

      return {
        ok: response.ok,
        status: response.status,
        statusText: response.statusText,
        text,
        json,
      };
    },
    { options, path, serverUrl: profiles[profile].serverUrl }
  );
}

export async function expectBetterAuthInviteForbidden(
  page: Page,
  profile: Profile,
  organizationId: string,
  email: string
) {
  const response = await authFetch(page, profile, "/api/auth/organization/invite-member", {
    method: "POST",
    body: {
      organizationId,
      email,
      role: "member",
    },
  });
  expect(response.ok, `${response.status} ${response.statusText}: ${response.text}`).toBe(false);
  expect(response.status).toBe(403);
}

export async function expectInvalidTokens(
  resetResponse: Response,
  request: APIRequestContext,
  profile: Profile
) {
  expect(resetResponse.status(), await resetResponse.text()).toBe(400);
  expect(await resetResponse.json()).toMatchObject({ code: "INVALID_TOKEN" });

  const callback = `${profiles[profile].webUrl}/login`;
  const verificationUrl = new URL("/api/auth/verify-email", profiles[profile].serverUrl);
  verificationUrl.searchParams.set("token", "invalid-verification-token");
  verificationUrl.searchParams.set("callbackURL", callback);
  const verification = await request.get(verificationUrl.href, { maxRedirects: 0 });
  expect(verification.status()).toBe(302);
  expect(verification.headers().location).toBe(`${callback}?error=INVALID_TOKEN`);
}

export async function expectOtherSessionRevoked(
  page: Page,
  request: APIRequestContext,
  profile: Profile,
  email: string,
  password: string
) {
  // The request fixture has a cookie jar separate from the signed-in page.
  const { serverUrl, webUrl } = profiles[profile];
  const signIn = await request.post(`${serverUrl}/api/auth/sign-in/email`, {
    headers: { Origin: webUrl },
    data: { email, password },
  });
  expect(signIn.ok()).toBe(true);
  // Read the session store even while the signed cookie cache is still fresh.
  const path = "/api/auth/list-sessions?disableCookieCache=true";
  const listFromOtherSession = () => request.get(`${serverUrl}${path}`);
  expect((await listFromOtherSession()).status()).toBe(200);
  const list = await authFetch(page, profile, path);
  expect(list.ok, `${list.status} ${list.statusText}: ${list.text}`).toBe(true);
  expect(Array.isArray(list.json)).toBe(true);
  expect(list.json).toHaveLength(2);

  const revoke = await authFetch(page, profile, "/api/auth/revoke-other-sessions", {
    method: "POST",
    body: {},
  });
  expect(revoke.ok, `${revoke.status} ${revoke.statusText}: ${revoke.text}`).toBe(true);
  expect((await listFromOtherSession()).status()).toBe(401);
  const remaining = await authFetch(page, profile, path);
  expect(remaining.status).toBe(200);
  expect(remaining.json).toHaveLength(1);
}

export async function logout(page: Page) {
  await page.goto("/logout");
  await expect(page).toHaveURL(/\/login/);
}

export function resetTokenFrom(url: string) {
  const parsed = new URL(url);
  const parts = parsed.pathname.split("/");
  const token = parts.at(-1);
  if (!token) throw new Error(`Could not read reset token from ${url}`);
  return token;
}

export function memberEmail(member: {
  email?: string | null;
  user?: { email?: string | null } | null;
}): string {
  return (member.email ?? member.user?.email ?? "").trim().toLowerCase();
}

export function findMemberByEmail<
  T extends {
    email?: string | null;
    user?: { email?: string | null } | null;
  },
>(members: readonly T[], email: string): T | undefined {
  const needle = email.trim().toLowerCase();
  return members.find((member) => memberEmail(member) === needle);
}

export async function createTrpcClient(page: Page, profile: Profile) {
  const cookies = await page.context().cookies(profiles[profile].serverUrl);
  const cookie = cookies.map((entry) => `${entry.name}=${entry.value}`).join("; ");
  type FetchInit = NonNullable<Parameters<typeof fetch>[1]>;

  return createTRPCClient<BackendTRPCRouter>({
    links: [
      httpBatchLink({
        url: `${profiles[profile].serverUrl}/trpc`,
        fetch(url, options) {
          const headers = new Headers(options?.headers);
          if (cookie) {
            headers.set("cookie", cookie);
          }
          return fetch(url, {
            ...options,
            body: options?.body ? (options.body as FetchInit["body"]) : undefined,
            headers,
          });
        },
        transformer,
      }),
    ],
  });
}
