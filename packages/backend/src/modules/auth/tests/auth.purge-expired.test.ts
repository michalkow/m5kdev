import { ok } from "neverthrow";
import { withAuthDatabase } from "../../../test/auth.database.fixtures";
import { createFakeBus } from "../../../test/auth.fixtures";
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
const ORG_ID = "org-1";
const CHILD_ID = "org-child";

describe("AuthService.purgeExpired", () => {
  function createAuth(fakes: {
    listClosedOrganizationsBefore?: AuthOrganizationRepository["listClosedOrganizationsBefore"];
    listChildOrganizations?: AuthOrganizationRepository["listChildOrganizations"];
    listClosedUsersBefore?: AuthUserRepository["listClosedUsersBefore"];
    listOwnedOrganizations?: AuthOrganizationRepository["listOwnedOrganizations"];
    purgeOrganization?: AuthOrganizationRepository["purgeOrganization"];
    purgeUser?: AuthUserRepository["purgeUser"];
    hooks?: ConstructorParameters<typeof AuthService>[5];
  }): AuthService {
    return new AuthService(
      {
        accountClaim: {} as AuthAccountClaimRepository,
        user: {
          listClosedUsersBefore: fakes.listClosedUsersBefore ?? jest.fn().mockResolvedValue(ok([])),
          purgeUser: fakes.purgeUser ?? jest.fn().mockResolvedValue(ok({ id: USER_ID })),
        } as unknown as AuthUserRepository,
        invitation: {} as AuthInvitationRepository,
        waitlist: {} as AuthWaitlistRepository,
        organization: {
          listClosedOrganizationsBefore:
            fakes.listClosedOrganizationsBefore ?? jest.fn().mockResolvedValue(ok([])),
          listChildOrganizations:
            fakes.listChildOrganizations ?? jest.fn().mockResolvedValue(ok([])),
          listOrganizationMembers: jest.fn().mockResolvedValue(ok([{ userId: USER_ID }])),
          listOwnedOrganizations:
            fakes.listOwnedOrganizations ?? jest.fn().mockResolvedValue(ok([])),
          purgeOrganization:
            fakes.purgeOrganization ?? jest.fn().mockResolvedValue(ok({ id: ORG_ID })),
        } as unknown as AuthOrganizationRepository,
      },
      { email: {} as EmailService },
      defaultAuthGrants,
      createFakeBus(),
      undefined,
      fakes.hooks
    );
  }

  it("uses a 30-day default grace window for Organizations and Users", async () => {
    const listClosedOrganizationsBefore = jest.fn().mockResolvedValue(ok([]));
    const listClosedUsersBefore = jest.fn().mockResolvedValue(ok([]));
    const auth = createAuth({ listClosedOrganizationsBefore, listClosedUsersBefore });
    const clock = jest.spyOn(Date, "now").mockReturnValue(Date.parse("2026-03-31T12:00:00Z"));
    try {
      expect(await auth.purgeExpired()).toEqual(ok({ organizations: 0, users: 0 }));
      const cutoff = new Date("2026-03-01T12:00:00Z");
      expect(listClosedOrganizationsBefore).toHaveBeenCalledWith(cutoff);
      expect(listClosedUsersBefore).toHaveBeenCalledWith(cutoff);
    } finally {
      clock.mockRestore();
    }
  });

  it("selects only rows Closed at or before the cutoff", async () => {
    await withAuthDatabase(async ({ orm, schema, organization, user }) => {
      const cutoff = new Date("2026-03-01T12:00:00Z");
      const rows = [
        { id: "older", closedAt: new Date(cutoff.getTime() - 1) },
        { id: "boundary", closedAt: cutoff },
        { id: "recent", closedAt: new Date(cutoff.getTime() + 1) },
        { id: "live", closedAt: null },
      ];
      await orm.insert(schema.users).values(
        rows.map((row) => ({
          ...row,
          name: row.id,
          email: row.id + "@example.com",
          emailVerified: true,
        }))
      );
      await orm.insert(schema.organizations).values(rows.map((row) => ({ ...row, name: row.id })));
      const organizations = await organization.listClosedOrganizationsBefore(cutoff);
      const users = await user.listClosedUsersBefore(cutoff);
      if (organizations.isErr()) throw organizations.error;
      if (users.isErr()) throw users.error;
      expect(organizations.value.map((row) => row.id).sort()).toEqual(["boundary", "older"]);
      expect(users.value.map((row) => row.id).sort()).toEqual(["boundary", "older"]);
    });
  });

  it("Purges Organizations past grace, children before parents", async () => {
    const purged = new Set<string>();
    const purgeOrganization = jest.fn().mockImplementation(async (id: string) => {
      purged.add(id);
      return ok({ id });
    });
    const listChildOrganizations = jest.fn().mockImplementation(async (id: string) => {
      if (id === ORG_ID && !purged.has(CHILD_ID)) {
        return ok([{ id: CHILD_ID, name: "Child" }]);
      }
      return ok([]);
    });
    const auth = createAuth({
      listClosedOrganizationsBefore: jest.fn().mockResolvedValue(
        ok([
          { id: ORG_ID, parentId: null, name: "Acme", closedAt: new Date() },
          { id: CHILD_ID, parentId: ORG_ID, name: "Child", closedAt: new Date() },
        ])
      ),
      listChildOrganizations,
      purgeOrganization,
    });

    const result = await auth.purgeExpired();

    expect(result.isOk()).toBe(true);
    if (result.isErr()) return;
    expect(result.value.organizations).toBe(2);
    expect(purgeOrganization.mock.calls.map((call) => call[0])).toEqual([CHILD_ID, ORG_ID]);
  });

  it("Purges Users past grace and skips a User who still Owns an Organization", async () => {
    const purgeUser = jest.fn().mockResolvedValue(ok({ id: "user-2" }));
    const afterPurgeUser = jest.fn().mockResolvedValue(undefined);
    const auth = createAuth({
      listClosedUsersBefore: jest.fn().mockResolvedValue(
        ok([
          { id: USER_ID, closedAt: new Date() },
          { id: "user-2", closedAt: new Date() },
        ])
      ),
      listOwnedOrganizations: jest.fn().mockImplementation(async (id: string) => {
        if (id === USER_ID) return ok([{ id: ORG_ID, name: "Acme" }]);
        return ok([]);
      }),
      purgeUser,
      hooks: { afterPurgeUser },
    });

    const result = await auth.purgeExpired();

    expect(result.isOk()).toBe(true);
    if (result.isErr()) return;
    expect(result.value.users).toBe(1);
    expect(purgeUser).toHaveBeenCalledTimes(1);
    expect(purgeUser).toHaveBeenCalledWith("user-2");
    expect(afterPurgeUser).toHaveBeenCalled();
  });
});
