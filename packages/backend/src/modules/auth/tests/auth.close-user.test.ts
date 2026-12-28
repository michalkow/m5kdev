import { eq } from "drizzle-orm";
import { ok } from "neverthrow";
import { createServiceActor } from "../../../base/base.actor";
import { withAuthDatabase } from "../../../test/auth.database.fixtures";
import { adminCtx, createFakeBus } from "../../../test/auth.fixtures";
import type { EmailService } from "../../email/email.service";
import { defaultAuthGrants } from "../auth.grants";
import type {
  AuthAccountClaimRepository,
  AuthInvitationRepository,
  AuthOrganizationRepository,
  AuthUserRepository,
  AuthWaitlistRepository,
} from "../auth.repository";
import { AuthService } from "../auth.service";

const USER_ID = "user-1";
const MEMBER_ID = "member-1";
const ORG_ID = "org-1";
const EMAIL = "pat@example.com";

function userCtx(overrides: { userId?: string; userRole?: string; email?: string } = {}) {
  const userId = overrides.userId ?? USER_ID;
  return {
    actor: createServiceActor({
      userId,
      userRole: overrides.userRole ?? "user",
    }),
    user: {
      id: userId,
      email: overrides.email ?? EMAIL,
      name: "Pat",
      role: overrides.userRole ?? "user",
    },
    session: { id: "session-1", userId },
  } as never;
}

function liveUser(overrides: Record<string, unknown> = {}) {
  return {
    id: USER_ID,
    name: "Pat",
    email: EMAIL,
    emailVerified: true,
    image: null,
    role: "user",
    banned: false,
    closedAt: null,
    ...overrides,
  };
}

describe("AuthService.closeUser", () => {
  function createCloseAuth(fakes: {
    findById: AuthUserRepository["findById"];
    update: AuthUserRepository["update"];
    listLiveOwnedOrganizations: AuthOrganizationRepository["listLiveOwnedOrganizations"];
    removeOrganizationMember?: AuthOrganizationRepository["removeOrganizationMember"];
    countLiveUserAdmins?: AuthUserRepository["countLiveUserAdmins"];
    revokeUserCredentials?: AuthUserRepository["revokeUserCredentials"];
    countLiveMembers?: AuthOrganizationRepository["countLiveMembers"];
    updateOrganization?: AuthOrganizationRepository["update"];
    listOwnedOrganizations?: AuthOrganizationRepository["listOwnedOrganizations"];
    purgeUser?: AuthUserRepository["purgeUser"];
    hooks?: ConstructorParameters<typeof AuthService>[5];
  }): AuthService {
    return new AuthService(
      {
        accountClaim: {} as AuthAccountClaimRepository,
        user: {
          findById: fakes.findById,
          update: fakes.update,
          countLiveUserAdmins: fakes.countLiveUserAdmins ?? jest.fn().mockResolvedValue(ok(2)),
          revokeUserCredentials:
            fakes.revokeUserCredentials ?? jest.fn().mockResolvedValue(ok(undefined)),
          purgeUser: fakes.purgeUser ?? jest.fn().mockResolvedValue(ok({ id: USER_ID })),
        } as unknown as AuthUserRepository,
        invitation: {
          listPendingByOrganization: jest.fn().mockResolvedValue(ok([])),
        } as unknown as AuthInvitationRepository,
        waitlist: {} as AuthWaitlistRepository,
        organization: {
          listLiveOwnedOrganizations: fakes.listLiveOwnedOrganizations,
          listLiveNonOwnerMemberships: jest.fn().mockResolvedValue(ok([])),
          removeOrganizationMember:
            fakes.removeOrganizationMember ?? jest.fn().mockResolvedValue(ok({ id: MEMBER_ID })),
          countLiveMembers: fakes.countLiveMembers ?? jest.fn().mockResolvedValue(ok(1)),
          listLiveChildOrganizations: jest.fn().mockResolvedValue(ok([])),
          listLiveNonOwnerMembers: jest.fn().mockResolvedValue(ok([])),
          update: fakes.updateOrganization ?? jest.fn(),
          clearActiveOrganizationSessions: jest.fn().mockResolvedValue(ok(undefined)),
          listOwnedOrganizations:
            fakes.listOwnedOrganizations ?? jest.fn().mockResolvedValue(ok([])),
        } as unknown as AuthOrganizationRepository,
      },
      { email: {} as EmailService },
      defaultAuthGrants,
      createFakeBus(),
      undefined,
      fakes.hooks
    );
  }

  it("Closes a User who does not Own an Organization", async () => {
    const closedAt = new Date("2026-10-10T12:00:00.000Z");
    const findById = jest.fn().mockResolvedValue(ok(liveUser()));
    const update = jest.fn().mockResolvedValue(ok(liveUser({ closedAt })));
    const listLiveOwnedOrganizations = jest.fn().mockResolvedValue(ok([]));
    const revokeUserCredentials = jest.fn().mockResolvedValue(ok(undefined));
    const auth = createCloseAuth({
      findById,
      update,
      listLiveOwnedOrganizations,
      revokeUserCredentials,
    });
    const emit = jest.spyOn(auth, "userEmit");

    const result = await auth.closeUser({ email: EMAIL }, userCtx());

    expect(result.isOk()).toBe(true);
    if (result.isErr()) return;
    expect(result.value).toEqual({ id: USER_ID, closedAt });
    expect(revokeUserCredentials).toHaveBeenCalledWith(USER_ID);
    expect(emit).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith({ id: USER_ID, closedAt: expect.any(Date) });
    expect(update).toHaveBeenCalledWith(expect.not.objectContaining({ banned: true }));
  });

  it("refuses Close when the User Owns an Organization with other live Members", async () => {
    const update = jest.fn();
    const auth = createCloseAuth({
      findById: jest.fn().mockResolvedValue(ok(liveUser())),
      update,
      listLiveOwnedOrganizations: jest.fn().mockResolvedValue(ok([{ id: ORG_ID, name: "Acme" }])),
      countLiveMembers: jest.fn().mockResolvedValue(ok(2)),
    });

    const result = await auth.closeUser({ email: EMAIL }, userCtx());

    expect(result.isErr()).toBe(true);
    if (result.isOk()) return;
    expect(result.error.message).toBe("Close or transfer Organizations you Own first");
    expect(update).not.toHaveBeenCalled();
  });

  it("Closes Organizations the User Owns when they are the only live Member", async () => {
    const closedAt = new Date("2026-10-10T12:00:00.000Z");
    const removeOrganizationMember = jest.fn().mockResolvedValue(ok({ id: MEMBER_ID }));
    const updateOrganization = jest.fn().mockResolvedValue(ok({ id: ORG_ID, closedAt }));
    const auth = createCloseAuth({
      findById: jest.fn().mockResolvedValue(ok(liveUser())),
      update: jest.fn().mockResolvedValue(ok(liveUser({ closedAt }))),
      listLiveOwnedOrganizations: jest.fn().mockResolvedValue(ok([{ id: ORG_ID, name: "Acme" }])),
      countLiveMembers: jest.fn().mockResolvedValue(ok(1)),
      updateOrganization,
      removeOrganizationMember,
    });

    const result = await auth.closeUser({ email: EMAIL }, userCtx());

    expect(result.isOk()).toBe(true);
    expect(updateOrganization).toHaveBeenCalledWith({ id: ORG_ID, closedAt: expect.any(Date) });
    expect(removeOrganizationMember).not.toHaveBeenCalled();
  });

  it("does not un-Close owned Organizations when Restoring the User", async () => {
    await withAuthDatabase(async ({ auth, orm, schema, organization, seedOrganization }) => {
      await seedOrganization();
      const update = jest.spyOn(organization, "update");
      const closed = await auth.closeUser({ email: EMAIL }, userCtx());
      if (closed.isErr()) throw closed.error;
      const [owned] = await orm.select().from(schema.organizations);
      expect(owned).toMatchObject({ id: ORG_ID, closedAt: expect.any(Date) });
      expect(update).toHaveBeenCalledWith({ id: ORG_ID, closedAt: owned.closedAt });

      const restored = await auth.restoreUser({ id: USER_ID }, adminCtx());
      expect(restored).toEqual(ok({ id: USER_ID, closedAt: null }));
      expect(update).toHaveBeenCalledTimes(1);
      expect(await orm.select().from(schema.organizations)).toEqual([owned]);
      expect(await orm.select().from(schema.members)).toMatchObject([
        { userId: USER_ID, role: "owner", deletedAt: null },
      ]);
    });
  });

  it("leaves non-Owner Memberships and does not revive them on Restore", async () => {
    await withAuthDatabase(async ({ auth, orm, schema, organization, seedOrganization }) => {
      await seedOrganization();
      await orm.insert(schema.members).values({
        id: MEMBER_ID,
        organizationId: ORG_ID,
        userId: "user-2",
        role: "member",
        name: "Alex",
        email: "active@example.com",
      });
      const remove = jest.spyOn(organization, "removeOrganizationMember");
      const closed = await auth.closeUser(
        { email: "active@example.com" },
        userCtx({ userId: "user-2", email: "active@example.com" })
      );
      if (closed.isErr()) throw closed.error;
      expect(remove).toHaveBeenCalledWith({ organizationId: ORG_ID, memberId: MEMBER_ID });
      const membership = () =>
        orm.select().from(schema.members).where(eq(schema.members.id, MEMBER_ID));
      const left = await membership();
      expect(left).toMatchObject([{ userId: "user-2", deletedAt: expect.any(Date) }]);

      const restored = await auth.restoreUser({ id: "user-2" }, adminCtx());
      expect(restored).toEqual(ok({ id: "user-2", closedAt: null }));
      expect(remove).toHaveBeenCalledTimes(1);
      expect(await membership()).toEqual(left);
    });
  });

  it("refuses Close of the last User-role admin", async () => {
    const auth = createCloseAuth({
      findById: jest.fn().mockResolvedValue(ok(liveUser({ role: "admin" }))),
      update: jest.fn(),
      listLiveOwnedOrganizations: jest.fn().mockResolvedValue(ok([])),
      countLiveUserAdmins: jest.fn().mockResolvedValue(ok(1)),
    });

    const result = await auth.closeUser({ email: EMAIL }, userCtx({ userRole: "admin" }));

    expect(result.isErr()).toBe(true);
    if (result.isOk()) return;
    expect(result.error.message).toBe("Cannot Close the last User-role admin");
  });

  it("refuses Close when the typed email does not match", async () => {
    const auth = createCloseAuth({
      findById: jest.fn().mockResolvedValue(ok(liveUser())),
      update: jest.fn(),
      listLiveOwnedOrganizations: jest.fn(),
    });

    const result = await auth.closeUser({ email: "other@example.com" }, userCtx());

    expect(result.isErr()).toBe(true);
    if (result.isOk()) return;
    expect(result.error.message).toBe("Type your email to confirm");
  });

  it("lets an AdminActor Close another User", async () => {
    const closedAt = new Date("2026-10-10T12:00:00.000Z");
    const auth = createCloseAuth({
      findById: jest.fn().mockResolvedValue(ok(liveUser())),
      update: jest.fn().mockResolvedValue(ok(liveUser({ closedAt }))),
      listLiveOwnedOrganizations: jest.fn().mockResolvedValue(ok([])),
    });

    const emit = jest.spyOn(auth, "userEmit");
    const result = await auth.adminCloseUser({ id: USER_ID }, adminCtx());

    expect(result.isOk()).toBe(true);
    if (result.isErr()) return;
    expect(result.value).toEqual({ id: USER_ID, closedAt });
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ userId: USER_ID, resource: "user", change: "updated" })
    );
  });

  it("Restores a User whose Closed grace has elapsed but who is not yet Purged", async () => {
    const closedAt = new Date("2026-09-01T12:00:00.000Z");
    const auth = createCloseAuth({
      findById: jest.fn().mockResolvedValue(ok(liveUser({ closedAt }))),
      update: jest.fn().mockResolvedValue(ok(liveUser({ closedAt: null }))),
      listLiveOwnedOrganizations: jest.fn(),
    });

    const restored = await auth.restoreUser({ id: USER_ID }, adminCtx());

    expect(restored.isOk()).toBe(true);
    if (restored.isErr()) return;
    expect(restored.value).toEqual({ id: USER_ID, closedAt: null });
  });

  it("refuses Purge of a User who is not Closed", async () => {
    const purgeUser = jest.fn();
    const auth = createCloseAuth({
      findById: jest.fn().mockResolvedValue(ok(liveUser())),
      update: jest.fn(),
      listLiveOwnedOrganizations: jest.fn(),
      listOwnedOrganizations: jest.fn().mockResolvedValue(ok([])),
      purgeUser,
    });

    const result = await auth.purgeUser({ id: USER_ID }, adminCtx());

    expect(result.isErr()).toBe(true);
    if (result.isOk()) return;
    expect(result.error.message).toBe("This User is not Closed");
    expect(purgeUser).not.toHaveBeenCalled();
  });

  it("refuses Purge User while they still Own an Organization", async () => {
    const purgeUser = jest.fn();
    const auth = createCloseAuth({
      findById: jest.fn().mockResolvedValue(ok(liveUser({ closedAt: new Date() }))),
      update: jest.fn(),
      listLiveOwnedOrganizations: jest.fn(),
      listOwnedOrganizations: jest.fn().mockResolvedValue(ok([{ id: ORG_ID, name: "Acme" }])),
      purgeUser,
    });

    const result = await auth.purgeUser({ id: USER_ID }, adminCtx());

    expect(result.isErr()).toBe(true);
    if (result.isOk()) return;
    expect(result.error.message).toBe("Cannot Purge a User who still Owns an Organization");
    expect(purgeUser).not.toHaveBeenCalled();
  });

  it("Purges a User and runs afterPurgeUser", async () => {
    const afterPurgeUser = jest.fn().mockResolvedValue(undefined);
    const purgeUser = jest.fn().mockResolvedValue(ok({ id: USER_ID }));
    const auth = createCloseAuth({
      findById: jest.fn().mockResolvedValue(ok(liveUser({ closedAt: new Date() }))),
      update: jest.fn(),
      listLiveOwnedOrganizations: jest.fn(),
      listOwnedOrganizations: jest.fn().mockResolvedValue(ok([])),
      purgeUser,
      hooks: { afterPurgeUser },
    });

    const result = await auth.purgeUser({ id: USER_ID }, adminCtx());

    expect(result.isOk()).toBe(true);
    expect(afterPurgeUser).toHaveBeenCalled();
    expect(purgeUser).toHaveBeenCalledWith(USER_ID);
  });
});
