import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import {
  expectExpoLoginRejected as expectExpoLoginRejectedNative,
  expoLogin as expoLoginNative,
  expoSignUp as expoSignUpNative,
} from "./expo-helpers";
import {
  authFetch,
  clearEmails,
  createProvisionedClaimUser,
  createTrpcClient,
  emailUrl,
  expectAdditionalMembership,
  expectBetterAuthInviteForbidden,
  expectInvalidTokens,
  expectMembership,
  expectOtherSessionRevoked,
  findMemberByEmail,
  getUserState,
  latestEmail,
  logout,
  profiles,
  resetTokenFrom,
  seedOrganizations,
  verifyLatestEmail,
} from "./helpers";

const profile = "expoStandard" as const;
const enterpriseOrgId = "auth-e2e-enterprise-standard";

async function createVerifiedExpoAccount(
  page: Page,
  request: APIRequestContext,
  email: string,
  password: string
) {
  await expoSignUpNative(page, email, password);
  await verifyLatestEmail(request, profile, email);
}

async function expectAuthOk(response: Awaited<ReturnType<typeof authFetch>>) {
  expect(response.ok, `${response.status} ${response.statusText}: ${response.text}`).toBe(true);
}

async function inviteOrganizationMember(page: Page, email: string, role: "member" | "admin") {
  const trpc = await createTrpcClient(page, profile);
  return trpc.auth.inviteOrganizationMember.mutate({ email, role });
}

async function listOrganizationMembers(page: Page) {
  const trpc = await createTrpcClient(page, profile);
  return trpc.auth.listOrganizationMembers.query();
}

async function addAdminMember(
  trpc: Awaited<ReturnType<typeof createTrpcClient>>,
  organizationId: string,
  email: string
) {
  const users = await trpc.auth.searchAdminUsers.query({ q: email, limit: 10 });
  const user = users.rows.find((row) => row.email === email);
  expect(user).toBeTruthy();

  await trpc.auth.addAdminOrganizationMember.mutate({
    organizationId,
    userId: user?.id ?? "",
    role: "member",
  });
  const membersAfterAdd = await trpc.auth.listAdminOrganizationMembers.query({
    organizationId,
  });
  const member = membersAfterAdd.members.find((row) => row.user?.email === email);
  expect(member).toBeTruthy();
  return member;
}

test.beforeEach(async ({ request }) => {
  await clearEmails(request, profile);
});

test("signup, verification email, login, protected app, and logout", async ({ page, request }) => {
  const email = `expo.signup.${Date.now()}@auth-e2e.local`;
  const password = "password1234";

  await page.goto("/posts");
  await expect(page).toHaveURL(/\/login/);

  await expoSignUpNative(page, email, password);
  await expect(page.getByTestId("auth-status")).toContainText(/verification email sent/i);

  await verifyLatestEmail(request, profile, email, { followRedirects: true });

  await expoLoginNative(page, email, password);
  await expect(page.getByText(/editorial posts/i)).toBeVisible();
  await expect(page.getByText(/small blog that protects auth changes/i)).toBeVisible();

  await logout(page);
});

test("password reset changes credentials through stored email", async ({ page, request }) => {
  const email = `expo.reset.${Date.now()}@auth-e2e.local`;
  const oldPassword = "password1234";
  const newPassword = "password5678";

  await createVerifiedExpoAccount(page, request, email, oldPassword);

  await page.goto("/forgot-password");
  await page.getByTestId("forgot-password-email").fill(email);
  const resetRequestPromise = page.waitForResponse(
    (response) =>
      response.url().includes("/api/auth/request-password-reset") &&
      response.request().method() === "POST"
  );
  await page.getByTestId("forgot-password-submit").click();
  const resetRequest = await resetRequestPromise;
  expect(
    resetRequest.ok(),
    `${resetRequest.status()} ${resetRequest.statusText()}: ${await resetRequest.text()}`
  ).toBe(true);

  const resetEmail = await latestEmail(request, profile, {
    to: email,
    templateId: "password-reset",
  });
  const token = resetTokenFrom(emailUrl(resetEmail));

  await page.goto(`/reset-password?token=${encodeURIComponent(token)}`);
  await page.getByTestId("reset-password-new").fill(newPassword);
  await page.getByTestId("reset-password-confirm").fill(newPassword);
  await page.getByTestId("reset-password-submit").click();
  await expect(page.getByTestId("auth-status")).toContainText(/password reset successfully/i);

  await expectExpoLoginRejectedNative(page, email, oldPassword);
  await expoLoginNative(page, email, newPassword);
});

test("invalid reset and verification tokens are rejected", async ({ page, request }) => {
  await page.goto("/reset-password?token=invalid-reset-token");
  await page.getByTestId("reset-password-new").fill("password5678");
  await page.getByTestId("reset-password-confirm").fill("password5678");
  const resetResponsePromise = page.waitForResponse(
    (response) =>
      response.url().includes("/api/auth/reset-password") && response.request().method() === "POST"
  );
  await page.getByTestId("reset-password-submit").click();
  await expectInvalidTokens(await resetResponsePromise, request, profile);
});

test("duplicate signup with an existing email is rejected", async ({ page, request }) => {
  const email = `expo.duplicate.${Date.now()}@auth-e2e.local`;
  const password = "password1234";

  await createVerifiedExpoAccount(page, request, email, password);

  const before = await getUserState(request, profile, email);
  const responsePromise = page.waitForResponse(
    (response) =>
      response.url().includes("/api/auth/sign-up/email") && response.request().method() === "POST"
  );
  await expoSignUpNative(page, email, password);
  const response = await responsePromise;
  expect(response.ok(), await response.text()).toBe(true);
  expect(await response.json()).toMatchObject({ token: null });
  await expect(page.getByTestId("auth-status")).toContainText(/verification email sent/i);
  const after = await getUserState(request, profile, email);
  expect(after.user).toMatchObject({ id: before.user.id, emailVerified: true });
});

test("organization invite email lets a new user join without creating a separate org", async ({
  page,
  request,
}) => {
  const invitee = `expo.member.${Date.now()}@auth-e2e.local`;

  await expoLoginNative(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  const invited = await inviteOrganizationMember(page, invitee, "member");
  expect(invited.member.userId).toBeNull();
  expect(invited.invitation.memberId).toBe(invited.member.id);
  expect(invited.invitation.status).toBe("pending");

  const listed = findMemberByEmail(await listOrganizationMembers(page), invitee);
  expect(listed?.id).toBe(invited.member.id);
  expect(listed?.userId).toBeNull();
  expect(listed?.invitationId).toBe(invited.invitation.id);

  const invite = await latestEmail(request, profile, {
    to: invitee,
    templateId: "organization-invite",
  });
  expect(emailUrl(invite)).toContain(`/organization/accept-invitation?id=${invited.invitation.id}`);

  await logout(page);
  await page.goto(emailUrl(invite));
  await expect(page).toHaveURL(/\/signup/);
  await page.getByTestId("signup-password").fill("password1234");
  await page.getByTestId("signup-submit").click();
  await expect(page.getByTestId("session-email")).toContainText(invitee);

  const state = await getUserState(request, profile, invitee);
  expect(state.user.emailVerified).toBe(true);
  expect(state.organizations.map((organization) => organization.id)).toEqual([enterpriseOrgId]);
  expect(state.organizations[0]?.memberId).toBe(invited.member.id);
  expect(state.latestSession?.activeOrganizationId).toBe(enterpriseOrgId);
  expect(state.latestSession?.activeOrganizationMemberId).toBe(invited.member.id);
});

test("organization invite lets an existing user join an additional org", async ({
  page,
  request,
}) => {
  const email = `expo.existing-member.${Date.now()}@auth-e2e.local`;
  const password = "password1234";

  await createVerifiedExpoAccount(page, request, email, password);
  const beforeInvite = await getUserState(request, profile, email);
  expect(beforeInvite.organizations).toHaveLength(1);
  expect(beforeInvite.organizations[0]?.id).not.toBe(enterpriseOrgId);

  await expoLoginNative(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  const invited = await inviteOrganizationMember(page, email, "member");
  expect(invited.member.userId).toBeNull();

  const invite = await latestEmail(request, profile, {
    to: email,
    templateId: "organization-invite",
  });
  expect(emailUrl(invite)).toContain("/organization/accept-invitation?id=");

  await logout(page);
  await expoLoginNative(page, email, password);
  await page.goto(emailUrl(invite));

  await expectAdditionalMembership(request, profile, email, enterpriseOrgId, invited.member.id);
});

test("invited membership role change applies before accept", async ({ page, request }) => {
  const invitee = `expo.invite-role.${Date.now()}@auth-e2e.local`;

  await expoLoginNative(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  const invited = await inviteOrganizationMember(page, invitee, "member");
  expect(invited.member.role).toBe("member");
  expect(invited.member.userId).toBeNull();

  const trpc = await createTrpcClient(page, profile);
  const updated = await trpc.auth.updateMemberRole.mutate({
    memberId: invited.member.id,
    role: "admin",
  });
  expect(updated).toEqual({ id: invited.member.id, role: "admin" });

  const renamed = await trpc.auth.updateMemberName.mutate({
    memberId: invited.member.id,
    name: "Kitchen lead",
  });
  expect(renamed).toEqual({ id: invited.member.id, name: "Kitchen lead" });

  const afterRole = findMemberByEmail(await listOrganizationMembers(page), invitee);
  expect(afterRole?.id).toBe(invited.member.id);
  expect(afterRole?.role).toBe("admin");
  expect(afterRole?.name).toBe("Kitchen lead");
  expect(afterRole?.userId).toBeNull();
  expect(afterRole?.invitationId).toBe(invited.invitation.id);

  const invite = await latestEmail(request, profile, {
    to: invitee,
    templateId: "organization-invite",
  });
  await logout(page);
  await page.goto(emailUrl(invite));
  await expect(page).toHaveURL(/\/signup/);
  await page.getByTestId("signup-password").fill("password1234");
  await page.getByTestId("signup-submit").click();
  await expect(page.getByTestId("session-email")).toContainText(invitee);

  const state = await getUserState(request, profile, invitee);
  expect(state.organizations).toEqual([
    expect.objectContaining({
      id: enterpriseOrgId,
      memberId: invited.member.id,
      role: "admin",
    }),
  ]);
});

test("invited membership can be resent, role-updated, canceled, and revived", async ({ page }) => {
  const invitee = `expo.invite-manage.${Date.now()}@auth-e2e.local`;

  await expoLoginNative(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  const invited = await inviteOrganizationMember(page, invitee, "member");
  const resent = await inviteOrganizationMember(page, invitee, "member");
  expect(resent.member.id).toBe(invited.member.id);
  expect(resent.invitation.id).toBe(invited.invitation.id);

  const trpc = await createTrpcClient(page, profile);
  await trpc.auth.updateMemberRole.mutate({ memberId: invited.member.id, role: "admin" });
  const afterRole = findMemberByEmail(await listOrganizationMembers(page), invitee);
  expect(afterRole?.role).toBe("admin");
  expect(afterRole?.userId).toBeNull();

  await trpc.auth.cancelOrganizationInvitation.mutate({
    invitationId: invited.invitation.id,
  });
  expect(findMemberByEmail(await listOrganizationMembers(page), invitee)).toBeUndefined();

  const revived = await inviteOrganizationMember(page, invitee, "member");
  expect(revived.member.id).toBe(invited.member.id);
  expect(revived.member.userId).toBeNull();
});

test("live member invite is rejected; remove and leave drop the seat", async ({
  page,
  request,
}) => {
  const email = `expo.live-member.${Date.now()}@auth-e2e.local`;
  const password = "password1234";

  await createVerifiedExpoAccount(page, request, email, password);
  await expoLoginNative(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  const invited = await inviteOrganizationMember(page, email, "member");

  const invite = await latestEmail(request, profile, {
    to: email,
    templateId: "organization-invite",
  });
  await logout(page);
  await expoLoginNative(page, email, password);
  await page.goto(emailUrl(invite));
  await expectMembership(request, profile, email, enterpriseOrgId, { memberId: invited.member.id });

  await logout(page);
  await expoLoginNative(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  const adminTrpc = await createTrpcClient(page, profile);
  await expect(
    adminTrpc.auth.inviteOrganizationMember.mutate({ email, role: "member" })
  ).rejects.toThrow(/live membership already exists/i);

  await adminTrpc.auth.removeOrganizationMember.mutate({ memberId: invited.member.id });
  await expectMembership(request, profile, email, enterpriseOrgId, null);

  const revived = await inviteOrganizationMember(page, email, "member");
  expect(revived.member.id).toBe(invited.member.id);

  const reinvite = await latestEmail(request, profile, {
    to: email,
    templateId: "organization-invite",
  });
  await logout(page);
  await expoLoginNative(page, email, password);
  await page.goto(emailUrl(reinvite));
  await expectMembership(request, profile, email, enterpriseOrgId, { memberId: invited.member.id });

  const memberTrpc = await createTrpcClient(page, profile);
  await memberTrpc.auth.leaveOrganization.mutate();
  await expectMembership(request, profile, email, enterpriseOrgId, null);
});

test("Better Auth organization invite HTTP is not a public invite path", async ({ page }) => {
  await expoLoginNative(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  await expectBetterAuthInviteForbidden(
    page,
    profile,
    enterpriseOrgId,
    `expo.ba-invite.${Date.now()}@auth-e2e.local`
  );
});

test("admin creates, bans, unbans, and authenticates a user", async ({ page, request }) => {
  const email = `expo.admin-created.${Date.now()}@auth-e2e.local`;
  const password = "password1234";

  await expoLoginNative(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  await expectAuthOk(
    await authFetch(page, profile, "/api/auth/admin/create-user", {
      method: "POST",
      body: {
        name: "Admin Created User",
        email,
        password,
        role: "user",
      },
    })
  );

  const createdState = await getUserState(request, profile, email);
  await expectAuthOk(
    await authFetch(page, profile, "/api/auth/admin/ban-user", {
      method: "POST",
      body: {
        userId: createdState.user.id,
        banReason: "E2E status update",
      },
    })
  );
  await expect
    .poll(async () => {
      const state = await getUserState(request, profile, email);
      return state.user.banned;
    })
    .toBe(true);

  await expectAuthOk(
    await authFetch(page, profile, "/api/auth/admin/unban-user", {
      method: "POST",
      body: {
        userId: createdState.user.id,
      },
    })
  );
  await expect
    .poll(async () => {
      const state = await getUserState(request, profile, email);
      return state.user.banned;
    })
    .toBe(false);

  await expectAuthOk(
    await authFetch(page, profile, "/api/auth/admin/set-role", {
      method: "POST",
      body: {
        userId: createdState.user.id,
        role: "admin",
      },
    })
  );
  await expect
    .poll(async () => {
      const state = await getUserState(request, profile, email);
      return state.user.role;
    })
    .toBe("admin");

  await logout(page);
  const verificationResponse = await request.post(
    `${profiles[profile].serverUrl}/api/auth/send-verification-email`,
    {
      data: {
        email,
        callbackURL: `${profiles[profile].webUrl}/login`,
      },
    }
  );
  expect(verificationResponse.ok()).toBe(true);
  await verifyLatestEmail(request, profile, email);
  await expoLoginNative(page, email, password);

  const adminListResponse = await authFetch(page, profile, "/api/auth/admin/list-users");
  await expectAuthOk(adminListResponse);
});

test("admin manages organization members from organization admin", async ({ page, request }) => {
  const email = `expo.admin-org-member.${Date.now()}@auth-e2e.local`;
  const password = "password1234";

  await createVerifiedExpoAccount(page, request, email, password);
  const beforeMembership = await getUserState(request, profile, email);
  expect(beforeMembership.organizations.map((organization) => organization.id)).not.toContain(
    enterpriseOrgId
  );

  await expoLoginNative(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  const trpc = await createTrpcClient(page, profile);
  const member = await addAdminMember(trpc, enterpriseOrgId, email);
  await expectMembership(request, profile, email, enterpriseOrgId, { role: "member" });

  await trpc.auth.updateAdminOrganizationMemberRole.mutate({
    organizationId: enterpriseOrgId,
    memberId: member?.id ?? "",
    role: "admin",
  });
  await expectMembership(request, profile, email, enterpriseOrgId, { role: "admin" });

  await trpc.auth.removeAdminOrganizationMember.mutate({
    organizationId: enterpriseOrgId,
    memberId: member?.id ?? "",
  });
  await expectMembership(request, profile, email, enterpriseOrgId, null);
});

test("admin transfers organization ownership to an active member", async ({ page, request }) => {
  const email = `expo.org-owner.${Date.now()}@auth-e2e.local`;
  const password = "password1234";
  const childOrgName = `Expo Transfer Org ${Date.now()}`;

  await createVerifiedExpoAccount(page, request, email, password);
  await expoLoginNative(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  const trpc = await createTrpcClient(page, profile);
  const childOrg = await trpc.auth.createOrganization.mutate({ name: childOrgName });

  const member = await addAdminMember(trpc, childOrg.id, email);

  const transferred = await trpc.auth.transferOrganizationOwner.mutate({
    organizationId: childOrg.id,
    memberId: member?.id ?? "",
  });
  expect(transferred.owner).toEqual({ id: member?.id, role: "owner" });
  expect(transferred.previousOwner.role).toBe("admin");

  await expect
    .poll(async () => {
      const state = await getUserState(request, profile, email);
      return state.organizations.find((organization) => organization.id === childOrg.id)?.role;
    })
    .toBe("owner");
  await expect
    .poll(async () => {
      const state = await getUserState(request, profile, profiles[profile].adminEmail);
      return state.organizations.find((organization) => organization.id === childOrg.id)?.role;
    })
    .toBe("admin");
});

test("admin organization pagination stays on the selected page", async ({ page, request }) => {
  const prefix = `Expo Pagination Org ${Date.now()}`;
  await seedOrganizations(request, profile, { prefix, count: 12 });

  await expoLoginNative(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  const trpc = await createTrpcClient(page, profile);
  const firstPage = await trpc.auth.listAdminOrganizations.query({
    q: prefix,
    page: 1,
    limit: 10,
  });
  expect(firstPage.total).toBe(12);
  expect(firstPage.rows).toHaveLength(10);

  const secondPage = await trpc.auth.listAdminOrganizations.query({
    q: prefix,
    page: 2,
    limit: 10,
  });
  expect(secondPage.total).toBe(12);
  expect(secondPage.rows).toHaveLength(2);
});

test("non-admin users cannot call admin auth APIs", async ({ page, request }) => {
  const email = `expo.non-admin.${Date.now()}@auth-e2e.local`;
  const password = "password1234";

  await createVerifiedExpoAccount(page, request, email, password);
  await expoLoginNative(page, email, password);

  const response = await authFetch(page, profile, "/api/auth/admin/list-users");
  expect(response.ok, `${response.status} ${response.statusText}: ${response.text}`).toBe(false);
  expect([401, 403]).toContain(response.status);
});

test("session management endpoints list and revoke sessions", async ({ page, request }) => {
  const email = `expo.sessions.${Date.now()}@auth-e2e.local`;
  const password = "password1234";

  await createVerifiedExpoAccount(page, request, email, password);
  await expoLoginNative(page, email, password);

  await expectOtherSessionRevoked(page, request, profile, email, password);
});

test("Close User refuses login until Admin Restore", async ({ page, request }) => {
  const email = `expo.close.${Date.now()}@auth-e2e.local`;
  const password = "password1234";

  await createVerifiedExpoAccount(page, request, email, password);
  await expoLoginNative(page, email, password);

  const userTrpc = await createTrpcClient(page, profile);
  await userTrpc.auth.closeUser.mutate({ email });

  await expectExpoLoginRejectedNative(page, email, password);

  await expoLoginNative(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  const adminTrpc = await createTrpcClient(page, profile);
  const users = await adminTrpc.auth.searchAdminUsers.query({ q: email, limit: 10 });
  const user = users.rows.find((row) => row.email === email);
  expect(user).toBeTruthy();
  await adminTrpc.auth.restoreUser.mutate({ id: user?.id ?? "" });

  await expoLoginNative(page, email, password);
});

test("admin can create and switch to a child organization from an enterprise org", async ({
  page,
  request,
}) => {
  await expoLoginNative(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  const trpc = await createTrpcClient(page, profile);
  const childOrg = await trpc.auth.createOrganization.mutate({
    name: `Expo Child Org ${Date.now()}`,
  });

  await expectAuthOk(
    await authFetch(page, profile, "/api/auth/organization/set-active", {
      method: "POST",
      body: {
        organizationId: childOrg.id,
      },
    })
  );

  await expect
    .poll(async () => {
      const state = await getUserState(request, profile, profiles[profile].adminEmail);
      return state.latestSession?.activeOrganizationId ?? null;
    })
    .toBe(childOrg.id);
});

test("account claim magic link sets real credentials", async ({ page, request }) => {
  const provisionedEmail = `expo.claim.${Date.now()}@provisioned.auth-e2e.local`;
  const claimedEmail = `expo.claimed.${Date.now()}@auth-e2e.local`;
  const password = "password1234";

  const provisioned = await createProvisionedClaimUser(request, profile, provisionedEmail);

  await expoLoginNative(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  const trpc = await createTrpcClient(page, profile);
  const claim = await trpc.auth.createAccountClaimCode.mutate({
    userId: provisioned.user.id,
  });
  const magicLink = await trpc.auth.generateAccountClaimMagicLink.mutate({
    claimId: claim.id,
    email: claimedEmail,
  });

  await logout(page);
  await page.goto(magicLink.url);
  await expect(page.getByTestId("claim-status")).toContainText(/claim your account/i);
  await page.getByTestId("claim-password").fill(password);
  await page.getByTestId("claim-password-submit").click();
  await expect(page.getByTestId("claim-status")).toContainText(/account claimed/i);

  await logout(page);
  await expoLoginNative(page, claimedEmail, password);

  const claimedState = await getUserState(request, profile, claimedEmail);
  expect(claimedState.user.emailVerified).toBe(true);
  expect(claimedState.credentialAccount).toBe(true);
  expect(claimedState.pendingAccountClaims).toBe(0);
  expect(claimedState.acceptedAccountClaims).toBeGreaterThanOrEqual(1);
  expect(claimedState.organizations).toHaveLength(1);
});

test("account claim magic link rejects an email that already belongs to a user", async ({
  page,
  request,
}) => {
  const provisionedEmail = `expo.claim-conflict.${Date.now()}@provisioned.auth-e2e.local`;
  const provisioned = await createProvisionedClaimUser(request, profile, provisionedEmail);

  await expoLoginNative(page, profiles[profile].adminEmail, profiles[profile].adminPassword);
  const trpc = await createTrpcClient(page, profile);
  const claim = await trpc.auth.createAccountClaimCode.mutate({
    userId: provisioned.user.id,
  });

  await expect(
    trpc.auth.generateAccountClaimMagicLink.mutate({
      claimId: claim.id,
      email: profiles[profile].adminEmail,
    })
  ).rejects.toThrow(/email is already in use/i);
});
