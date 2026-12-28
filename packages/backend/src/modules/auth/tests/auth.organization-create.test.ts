import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import { resolveOrganizationActor } from "../../../base/base.actor";
import { prepareExperienceTables } from "../../../test/experience.fixtures";
import { createTestPool } from "../../../test/postgresql";
import * as auth from "../auth.db";
import { invitationSchemas, organizationSchemas } from "../auth.dto";
import { AuthOrganizationRepository } from "../auth.repository";
import {
  createOrganizationWithOwner,
  getActiveOrganization,
  OrganizationCurrencyError,
} from "../auth.utils";

let client: Pool;

beforeEach(async () => {
  client = createTestPool();
  const namespace = await prepareExperienceTables(client, {
    users: auth.users,
    organizations: auth.organizations,
    members: auth.members,
    sessions: auth.sessions,
    invitations: auth.invitations,
  });
  await client.query(`
    ALTER TABLE "${namespace}".members
      ADD FOREIGN KEY (organization_id) REFERENCES "${namespace}".organizations(id),
      ADD FOREIGN KEY (user_id) REFERENCES "${namespace}".users(id);
    ALTER TABLE "${namespace}".sessions
      ADD FOREIGN KEY (user_id) REFERENCES "${namespace}".users(id) ON DELETE CASCADE;
    ALTER TABLE "${namespace}".invitations
      ADD FOREIGN KEY (organization_id) REFERENCES "${namespace}".organizations(id),
      ADD FOREIGN KEY (member_id) REFERENCES "${namespace}".members(id),
      ADD FOREIGN KEY (inviter_id) REFERENCES "${namespace}".users(id);
  `);
});

afterEach(async () => {
  await client.end();
});

describe("createOrganizationWithOwner", () => {
  beforeEach(async () => {
    const orm = drizzle(client, { schema: auth });
    await orm.insert(auth.users).values({
      id: "user-1",
      name: "Pat",
      email: "pat@example.com",
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  it("inserts Organization and Owner Membership only", async () => {
    const orm = drizzle(client, { schema: auth });
    const result = await createOrganizationWithOwner(orm, auth, {
      id: "user-1",
      email: "pat@example.com",
      name: "Pat",
      image: null,
    });

    expect(result).toEqual({ organizationId: expect.any(String), memberId: expect.any(String) });
    expect(result).not.toHaveProperty("teamId");

    const organizations = await orm.select().from(auth.organizations);
    const members = await orm.select().from(auth.members).where(eq(auth.members.userId, "user-1"));

    expect(organizations).toHaveLength(1);
    expect(organizations[0]?.id).toBe(result.organizationId);
    expect(members).toHaveLength(1);
    expect(members[0]?.role).toBe("owner");
    expect(members[0]?.organizationId).toBe(result.organizationId);
  });

  it("persists Organization currency from the create payload", async () => {
    const orm = drizzle(client, { schema: auth });
    const result = await createOrganizationWithOwner(
      orm,
      auth,
      { id: "user-1", email: "pat@example.com", name: "Pat", image: null },
      undefined,
      { requested: "pln", defaultCurrency: "usd", allowedCurrencies: ["usd", "pln"] }
    );
    const organizations = await orm.select().from(auth.organizations);
    expect(organizations[0]?.id).toBe(result.organizationId);
    expect(organizations[0]?.currency).toBe("pln");
  });

  it("uses defaultCurrency when none is requested", async () => {
    const orm = drizzle(client, { schema: auth });
    await createOrganizationWithOwner(
      orm,
      auth,
      { id: "user-1", email: "pat@example.com", name: "Pat", image: null },
      undefined,
      { defaultCurrency: "usd", allowedCurrencies: ["usd", "pln"] }
    );
    const organizations = await orm.select().from(auth.organizations);
    expect(organizations[0]?.currency).toBe("usd");
  });

  it("copies currency from a live owned Organization when omitted", async () => {
    const orm = drizzle(client, { schema: auth });
    await createOrganizationWithOwner(
      orm,
      auth,
      { id: "user-1", email: "pat@example.com", name: "Pat", image: null },
      undefined,
      { requested: "pln", defaultCurrency: "usd", allowedCurrencies: ["usd", "pln"] }
    );
    await createOrganizationWithOwner(
      orm,
      auth,
      { id: "user-1", email: "pat@example.com", name: "Pat", image: null },
      undefined,
      { defaultCurrency: "usd", allowedCurrencies: ["usd", "pln"] }
    );
    const organizations = await orm.select().from(auth.organizations);
    expect(organizations).toHaveLength(2);
    expect(organizations.every((row) => row.currency === "pln")).toBe(true);
  });

  it("rejects a different currency while the User owns a live Organization", async () => {
    const orm = drizzle(client, { schema: auth });
    await createOrganizationWithOwner(
      orm,
      auth,
      { id: "user-1", email: "pat@example.com", name: "Pat", image: null },
      undefined,
      { requested: "usd", defaultCurrency: "usd", allowedCurrencies: ["usd", "pln"] }
    );
    await expect(
      createOrganizationWithOwner(
        orm,
        auth,
        { id: "user-1", email: "pat@example.com", name: "Pat", image: null },
        undefined,
        { requested: "pln", defaultCurrency: "usd", allowedCurrencies: ["usd", "pln"] }
      )
    ).rejects.toBeInstanceOf(OrganizationCurrencyError);
  });

  it("allows a new currency after owned Organizations are deleted", async () => {
    const orm = drizzle(client, { schema: auth });
    const first = await createOrganizationWithOwner(
      orm,
      auth,
      { id: "user-1", email: "pat@example.com", name: "Pat", image: null },
      undefined,
      { requested: "usd", defaultCurrency: "usd", allowedCurrencies: ["usd", "pln"] }
    );
    await orm.delete(auth.members).where(eq(auth.members.organizationId, first.organizationId));
    await orm.delete(auth.organizations).where(eq(auth.organizations.id, first.organizationId));

    await createOrganizationWithOwner(
      orm,
      auth,
      { id: "user-1", email: "pat@example.com", name: "Pat", image: null },
      undefined,
      { requested: "pln", defaultCurrency: "usd", allowedCurrencies: ["usd", "pln"] }
    );
    const organizations = await orm.select().from(auth.organizations);
    expect(organizations).toHaveLength(1);
    expect(organizations[0]?.currency).toBe("pln");
  });

  it("rejects an unknown catalog currency", async () => {
    const orm = drizzle(client, { schema: auth });
    await expect(
      createOrganizationWithOwner(
        orm,
        auth,
        { id: "user-1", email: "pat@example.com", name: "Pat", image: null },
        undefined,
        { requested: "eur", defaultCurrency: "usd", allowedCurrencies: ["usd", "pln"] }
      )
    ).rejects.toMatchObject({ reason: "unknown" });
  });
});

describe("getActiveOrganization", () => {
  it("does not treat an invited Membership as the Organization Actor", async () => {
    const orm = drizzle(client, { schema: auth });
    const now = new Date();
    await orm.insert(auth.users).values([
      {
        id: "user-owner",
        name: "Pat",
        email: "pat@example.com",
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "user-invitee",
        name: "Ivy",
        email: "ivy@example.com",
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await orm.insert(auth.organizations).values({
      id: "org-1",
      name: "Org",
      slug: "org-1",
      createdAt: now,
    });
    await orm.insert(auth.members).values([
      {
        id: "member-owner",
        organizationId: "org-1",
        userId: "user-owner",
        email: "pat@example.com",
        name: "Pat",
        role: "owner",
        createdAt: now,
      },
      {
        id: "member-invited",
        organizationId: "org-1",
        userId: null,
        email: "ivy@example.com",
        name: "Ivy",
        role: "member",
        createdAt: now,
      },
    ]);
    await orm.insert(auth.sessions).values({
      id: "session-invitee",
      token: "token-invitee",
      userId: "user-invitee",
      expiresAt: new Date(now.getTime() + 60_000),
      createdAt: now,
      updatedAt: now,
      activeOrganizationId: "org-1",
      activeOrganizationMemberId: "member-invited",
      activeOrganizationRole: "member",
    });

    const invitedActor = await getActiveOrganization(orm, auth, "user-invitee");
    expect(invitedActor.organizationMemberId).toBeUndefined();
    expect(invitedActor.organizationId).toBeUndefined();

    const ownerActor = await getActiveOrganization(orm, auth, "user-owner");
    expect(ownerActor).toEqual({
      organizationId: "org-1",
      organizationRole: "owner",
      organizationType: undefined,
      organizationMemberId: "member-owner",
    });
  });

  it("does not treat a Closed Organization as the Organization Actor", async () => {
    const orm = drizzle(client, { schema: auth });
    const now = new Date();
    await orm.insert(auth.users).values({
      id: "user-owner",
      name: "Pat",
      email: "pat@example.com",
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
    await orm.insert(auth.organizations).values([
      {
        id: "org-closed",
        name: "Closed",
        slug: "closed",
        createdAt: now,
        closedAt: now,
      },
      {
        id: "org-live",
        name: "Live",
        slug: "live",
        createdAt: now,
      },
    ]);
    await orm.insert(auth.members).values([
      {
        id: "member-closed",
        organizationId: "org-closed",
        userId: "user-owner",
        email: "pat@example.com",
        name: "Pat",
        role: "owner",
        createdAt: now,
      },
      {
        id: "member-live",
        organizationId: "org-live",
        userId: "user-owner",
        email: "pat@example.com",
        name: "Pat",
        role: "owner",
        createdAt: new Date(now.getTime() - 1_000),
      },
    ]);
    await orm.insert(auth.sessions).values({
      id: "session-owner",
      token: "token-owner",
      userId: "user-owner",
      expiresAt: new Date(now.getTime() + 60_000),
      createdAt: now,
      updatedAt: now,
      activeOrganizationId: "org-closed",
      activeOrganizationMemberId: "member-closed",
      activeOrganizationRole: "owner",
    });

    const actor = await getActiveOrganization(orm, auth, "user-owner");
    expect(actor).toEqual({
      organizationId: "org-live",
      organizationRole: "owner",
      organizationType: undefined,
      organizationMemberId: "member-live",
    });
  });

  async function seedClosedOrganization() {
    const orm = drizzle(client, { schema: auth });
    const now = new Date();
    await orm.insert(auth.users).values({
      id: "user-owner",
      name: "Pat",
      email: "pat@example.com",
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
    await orm.insert(auth.organizations).values({
      id: "org-closed",
      name: "Closed",
      slug: "closed",
      createdAt: now,
      closedAt: now,
    });
    await orm.insert(auth.members).values({
      id: "member-closed",
      organizationId: "org-closed",
      userId: "user-owner",
      email: "pat@example.com",
      name: "Pat",
      role: "owner",
      createdAt: now,
    });
    return { orm, now };
  }

  it("lets a User with only Closed Organizations sign in with no usable Organization", async () => {
    const { orm, now } = await seedClosedOrganization();
    await orm.insert(auth.sessions).values({
      id: "session-owner",
      token: "token-owner",
      userId: "user-owner",
      expiresAt: new Date(now.getTime() + 60_000),
      createdAt: now,
      updatedAt: now,
      activeOrganizationId: "org-closed",
      activeOrganizationMemberId: "member-closed",
      activeOrganizationRole: "owner",
    });

    const actor = await getActiveOrganization(orm, auth, "user-owner");
    expect(actor.organizationId).toBeUndefined();
    expect(actor.organizationMemberId).toBeUndefined();
  });

  it("refuses OrganizationActor for a Closed Organization", async () => {
    const { orm } = await seedClosedOrganization();
    const memberships = new AuthOrganizationRepository({
      orm,
      schema: auth,
      table: auth.organizations,
    });

    const result = await resolveOrganizationActor({
      user: { userId: "user-owner", userRole: "user" },
      organizationId: "org-closed",
      memberships,
    });

    expect(result.isErr()).toBe(true);
    if (result.isOk()) return;
    expect(result.error.message).toBe("Live Membership required");
  });
});

describe("listOrganizationMembers tRPC output", () => {
  it("returns User rows that include closedAt so Auth list Members can serialize", async () => {
    const orm = drizzle(client, { schema: auth });
    const now = new Date();
    await orm.insert(auth.users).values({
      id: "user-owner",
      name: "Pat",
      email: "pat@example.com",
      emailVerified: true,
      role: "user",
      banned: false,
      createdAt: now,
      updatedAt: now,
      closedAt: null,
    });
    await orm.insert(auth.organizations).values({
      id: "org-1",
      name: "Org",
      slug: "org-1",
      createdAt: now,
    });
    await orm.insert(auth.members).values({
      id: "member-owner",
      organizationId: "org-1",
      userId: "user-owner",
      email: "pat@example.com",
      name: "Pat",
      role: "owner",
      createdAt: now,
    });

    const memberships = new AuthOrganizationRepository({
      orm,
      schema: auth,
      table: auth.organizations,
    });
    const listed = await memberships.listOrganizationMembers("org-1");

    expect(listed.isOk()).toBe(true);
    if (listed.isErr()) return;
    expect(listed.value[0]?.user).toEqual(
      expect.objectContaining({
        id: "user-owner",
        closedAt: null,
      })
    );
    expect(invitationSchemas.output.members.parse(listed.value)).toHaveLength(1);

    const orgs = await memberships.listUserOrganizations("user-owner");
    expect(orgs.isOk()).toBe(true);
    if (orgs.isErr()) return;
    expect(orgs.value[0]).toEqual(
      expect.objectContaining({
        id: "org-1",
        closedAt: null,
      })
    );
    expect(organizationSchemas.output.simple.array().parse(orgs.value)).toHaveLength(1);
  });
});
