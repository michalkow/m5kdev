import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import { expoLogin } from "./expo-helpers";
import {
  clearEmails,
  createTrpcClient,
  emailUrl,
  expectWaitlistEmails,
  getUserState,
  latestEmail,
  logout,
  profiles,
} from "./helpers";

const profile = "expoWaitlist" as const;

async function acceptWaitlistInvite(
  page: Page,
  request: APIRequestContext,
  url: string,
  email: string
) {
  await logout(page);
  await page.goto(url);
  await page.getByTestId("signup-password").fill("password1234");
  await page.getByTestId("signup-submit").click();
  await expect(page.getByTestId("session-email")).toContainText(email);

  const state = await getUserState(request, profile, email);
  expect(state.user.emailVerified).toBe(true);
  expect(state.organizations).toHaveLength(1);
}

test.beforeEach(async ({ request }) => {
  await clearEmails(request, profile);
});

test("public waitlist join stores confirmation email", async ({ page, request }) => {
  const email = `expo.waitlist.${Date.now()}@auth-e2e.local`;

  await page.goto("/signup");
  await page.getByTestId("waitlist-email").fill(email);
  await page.getByTestId("waitlist-submit").click();

  await expectWaitlistEmails(request, profile, email);
});

test("admin waitlist invitation creates a signup link that can be accepted", async ({
  page,
  request,
}) => {
  const email = `expo.invited.${Date.now()}@auth-e2e.local`;

  await expoLogin(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  const trpc = await createTrpcClient(page, profile);
  const waitlist = await trpc.auth.addToWaitlist.mutate({ email });
  await trpc.auth.inviteFromWaitlist.mutate({ id: waitlist.id });

  const invite = await latestEmail(request, profile, { to: email, templateId: "waitlist-invite" });

  await acceptWaitlistInvite(page, request, emailUrl(invite), email);

  await logout(page);
  await page.goto(emailUrl(invite));
  await expect(page.getByTestId("waitlist-code-status")).toContainText(
    /invalid|expired|invitation code not found/i
  );
});

test("signed-in user invite skips the waitlist", async ({ page, request }) => {
  const email = `expo.friend.${Date.now()}@auth-e2e.local`;

  await expoLogin(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  const trpc = await createTrpcClient(page, profile);
  await trpc.auth.inviteToWaitlist.mutate({ email });

  const invite = await latestEmail(request, profile, {
    to: email,
    templateId: "waitlist-user-invite",
  });

  await acceptWaitlistInvite(page, request, emailUrl(invite), email);
});

test("expired waitlist codes are rejected before signup", async ({ page }) => {
  await page.goto("/signup?code=expired-waitlist-code");
  await expect(page.getByTestId("waitlist-code-status")).toContainText(/expired/i);
});

test("unknown waitlist codes are rejected before signup", async ({ page }) => {
  await page.goto("/signup?code=unknown-waitlist-code");
  await expect(page.getByTestId("waitlist-code-status")).toContainText(
    /invalid|expired|invitation code not found/i
  );
});
