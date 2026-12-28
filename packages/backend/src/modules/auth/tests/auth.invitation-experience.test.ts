import fs from "node:fs/promises";
import { request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { ok } from "neverthrow";
import { createElement } from "react";
import { createBackendApp } from "../../../app";
import { createServiceActor } from "../../../base/base.actor";
import { ExperienceRegistry, type ExperienceRequest } from "../../../experience";
import { ExperienceFlowSigner, type LegacyExperienceFlowPolicy } from "../../../experience-flows";
import { issueBeforeCutover } from "../../../test/auth.clock";
import { experienceConfig, prepareExperienceTables } from "../../../test/experience.fixtures";
import { createTestPool } from "../../../test/postgresql";
import type { BillingService } from "../../billing/billing.service";
import { EmailModule } from "../../email/email.module";
import type { EmailService } from "../../email/email.service";
import * as schema from "../auth.db";
import { defaultAuthGrants } from "../auth.grants";
import { createBetterAuth } from "../auth.lib";
import { AuthModule } from "../auth.module";
import { AuthService, type AuthServiceHooks } from "../auth.service";

jest.mock("@m5kdev/commons/utils/trpc", () => ({
  transformer: { serialize: (v: unknown) => v, deserialize: (v: unknown) => v },
}));
jest.mock("better-auth/node", () => ({
  toNodeHandler: () => () => undefined,
  fromNodeHeaders: (headers: unknown) => headers,
}));

const SECRET = "invitation-test-secret-at-least-thirty-two-characters";
async function fixture(
  options: {
    sharedApi?: boolean;
    basePath?: string;
    splitApi?: boolean;
    socialEmail?: string;
    legacy?: boolean;
    legacyPolicy?: LegacyExperienceFlowPolicy;
    waitlist?: boolean;
    hooks?: AuthServiceHooks;
  } = {}
) {
  const client = createTestPool();
  await prepareExperienceTables(client, schema);
  const orm = drizzle(client, { schema });
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "m5kdev-invitations-"));
  const template = {
    id: "invitation",
    react: ({ brand, url }: Record<string, unknown>) =>
      createElement("a", { href: String(url) }, (brand as { name: string }).name),
  };
  const built = createBackendApp(
    {
      schema,
      db: { client },
      experienceFlowSecret: SECRET,
      experienceFlowLegacyPolicy: options.legacyPolicy,
      app: {
        locales: {
          defaultLocale: "en",
          locales: [
            { code: "en", displayName: "English" },
            { code: "en_GB", displayName: "English (UK)" },
          ],
        },
        ...(options.legacy
          ? {
              name: "Legacy",
              urls: {
                web: "https://radar.example.test",
                api: "https://radar.example.test",
              },
            }
          : {
              experiences: {
                ...experienceConfig,
                emailProfiles: {
                  radar: {
                    from: "Radar <radar@example.test>",
                    systemNotificationEmail: "ops-radar@example.test",
                  },
                  horeka: {
                    from: "Horeka <horeka@example.test>",
                    systemNotificationEmail: "ops-horeka@example.test",
                  },
                },
                definitions: {
                  ...experienceConfig.definitions,
                  radar: {
                    ...experienceConfig.definitions.radar,
                    ...(options.sharedApi ? { apiOrigin: "https://api.example.test" } : {}),
                    ...(options.splitApi ? { apiOrigin: "https://a-api.example.test" } : {}),
                    emailProfile: "radar",
                    aliases: ["https://alias-radar.example.test"],
                  },
                  partner: {
                    ...experienceConfig.definitions.partner,
                    ...(options.splitApi ? { apiOrigin: "https://bc-api.example.test" } : {}),
                  },
                  horeka: {
                    ...experienceConfig.definitions.horeka,
                    ...(options.sharedApi ? { apiOrigin: "https://api.example.test" } : {}),
                    ...(options.splitApi ? { apiOrigin: "https://bc-api.example.test" } : {}),
                    emailProfile: "horeka",
                  },
                },
              },
            }),
      },
      email: {
        mode: "store",
        from: "Legacy <legacy@example.test>",
        outputDirectory: directory,
      },
    },
    [
      new EmailModule({
        verification: template,
        passwordReset: template,
        accountDeletion: template,
        organizationInvite: template,
        waitlistConfirmation: template,
        waitlistInvite: template,
        waitlistUserInvite: template,
        systemWaitlistNotification: template,
      }),
      new AuthModule(defaultAuthGrants, options.hooks),
    ] as const
  );
  const auth = built.modules.auth.services.auth as AuthService;
  const email = built.modules.email.services.email as EmailService;
  const registry = built.config.app.experienceRegistry!;
  const [owner] = await orm
    .insert(schema.users)
    .values({
      id: "owner",
      name: "Owner",
      email: "owner@example.test",
      role: "user",
      emailVerified: true,
    })
    .returning();
  await orm.insert(schema.organizations).values({
    id: "organization",
    name: "Shared Organization",
    slug: "shared",
    locale: "en_GB",
  });
  await orm.insert(schema.members).values({
    id: "owner-member",
    organizationId: "organization",
    userId: "owner",
    name: "Owner",
    email: owner.email,
    role: "owner",
  });
  const ownerContext = (id: string) => ({
    experience: options.legacy ? registry.defaultExperience : registry.get(id),
    user: owner,
    actor: {
      userId: "owner",
      userRole: "user",
      organizationId: "organization",
      organizationRole: "owner",
      memberId: "owner-member",
      teamId: null,
      teamRole: null,
    },
  });
  const betterAuth = createBetterAuth({
    orm,
    schema,
    services: { auth, email },
    app: built.config.app,
    experienceFlows: new ExperienceFlowSigner(registry, SECRET, {
      legacyPolicy: options.legacyPolicy,
    }),
    config: { waitlist: options.waitlist ?? true },
    options: {
      secret: SECRET,
      rateLimit: { enabled: false },
      basePath: options.basePath,
      socialProviders: {
        google: {
          clientId: "test-client",
          clientSecret: "test-secret",
          getUserInfo: async () => ({
            user: {
              id: "external-person",
              name: "Social User",
              email: options.socialEmail ?? "social@example.test",
              emailVerified: true,
            },
            data: { sub: "external-person" },
          }),
        },
      },
    },
  });
  return {
    auth,
    built,
    betterAuth,
    email,
    orm,
    registry,
    directory,
    ownerContext,
    close: async () => {
      await built.shutdown();
      await client.end();
      await fs.rm(directory, { recursive: true, force: true });
    },
  };
}

function requestCookies(response: Response) {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
}

function mockInProcessFetch(f: Awaited<ReturnType<typeof fixture>>) {
  return jest
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (url, options) =>
      f.betterAuth.handler(new Request(String(url), options))
    );
}

function mockGoogleTokenEndpoint() {
  const tokenBodies: URLSearchParams[] = [];
  const transport = jest.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    if (String(url) !== "https://oauth2.googleapis.com/token")
      throw new Error(`Unexpected external request ${url}`);
    tokenBodies.push(new URLSearchParams(String(options?.body)));
    return new Response(
      JSON.stringify({
        access_token: "recorded",
        token_type: "Bearer",
        expires_in: 3600,
        scope: "openid email profile",
      }),
      { headers: { "content-type": "application/json" } }
    );
  });
  return { tokenBodies, transport };
}

describe("Experience-bound invitations", () => {
  it("lists the Owner and invited Membership in email order, excluding left and other Organization rows", async () => {
    const f = await fixture();
    try {
      const owner = f.ownerContext("radar");
      const invited = await f.auth.inviteOrganizationMember(
        { email: "pending@example.test", role: "admin" },
        owner
      );
      if (invited.isErr()) throw invited.error;
      await f.orm.insert(schema.organizations).values({ id: "other", name: "Other" });
      await f.orm.insert(schema.members).values([
        {
          organizationId: "organization",
          id: "left",
          role: "member",
          email: "left@example.test",
          deletedAt: new Date(),
        },
        {
          organizationId: "other",
          id: "foreign",
          role: "owner",
          userId: "owner",
          email: "owner@example.test",
        },
      ]);
      const listed = await f.auth.listOrganizationMembers(undefined, owner);
      if (listed.isErr()) throw listed.error;
      expect(listed.value).toMatchObject([
        { id: "owner-member", organizationId: "organization", user: { id: "owner" } },
        {
          id: invited.value.member.id,
          organizationId: "organization",
          userId: null,
          user: null,
          invitationId: invited.value.invitation.id,
        },
      ]);
    } finally {
      await f.close();
    }
  });

  it("excludes a removed Member from the next list and keeps the Owner", async () => {
    const f = await fixture();
    try {
      const owner = f.ownerContext("radar");
      const [user] = await f.orm
        .insert(schema.users)
        .values({
          id: "active",
          name: "Active",
          email: "active@example.test",
          emailVerified: true,
          role: "user",
        })
        .returning();
      await f.orm.insert(schema.members).values({
        id: "member-active",
        organizationId: "organization",
        userId: user.id,
        role: "member",
        name: user.name,
        email: user.email,
      });
      const listIds = async () => {
        const listed = await f.auth.listOrganizationMembers(undefined, owner);
        if (listed.isErr()) throw listed.error;
        return listed.value.map((row) => row.id);
      };
      expect(await listIds()).toEqual(["member-active", "owner-member"]);
      const removed = await f.auth.removeOrganizationMember({ memberId: "member-active" }, owner);
      if (removed.isErr()) throw removed.error;
      expect(removed.value).toEqual({ id: "member-active" });
      expect(await listIds()).toEqual(["owner-member"]);
    } finally {
      await f.close();
    }
  });

  it("rolls back failed Organization initialization before a retry can activate it", async () => {
    let attempts = 0;
    const f = await fixture({
      waitlist: false,
      hooks: {
        afterCreateOrganization: async ({ orm, organization }) => {
          attempts += 1;
          await orm
            .update(schema.organizations)
            .set({ preferences: { initialized: true } })
            .where(eq(schema.organizations.id, organization.id));
          if (attempts === 1) throw new Error("Setup failed once");
        },
      },
    });
    try {
      const invitation = await f.auth.inviteOrganizationMember(
        { email: "retry@example.test", role: "member" },
        f.ownerContext("radar")
      );
      if (invitation.isErr()) throw invitation.error;
      const signup = await f.betterAuth.api.signUpEmail({
        headers: new Headers({ host: "radar.example.test", origin: "https://radar.example.test" }),
        body: { name: "Retry", email: "retry@example.test", password: "Valid-Password-123" },
      });
      await f.orm
        .update(schema.users)
        .set({ emailVerified: true })
        .where(eq(schema.users.id, signup.user.id));
      const context = {
        experience: f.registry.get("radar"),
        actor: createServiceActor({ userId: signup.user.id, userRole: "user" }),
      };
      expect(
        (await f.auth.createSignupOrganization({ name: "Retry workplace" }, context)).isErr()
      ).toBe(true);
      expect(await f.orm.select().from(schema.organizations)).toHaveLength(1);
      expect(
        await f.orm.select().from(schema.members).where(eq(schema.members.userId, signup.user.id))
      ).toHaveLength(0);
      const retry = await f.auth.createSignupOrganization({ name: "Retry workplace" }, context);
      if (retry.isErr()) throw retry.error;
      expect(attempts).toBe(2);
      const [organization] = await f.orm
        .select()
        .from(schema.organizations)
        .where(eq(schema.organizations.id, retry.value.id));
      expect(organization.preferences).toEqual({ initialized: true });
      expect(await f.orm.select().from(schema.organizations)).toHaveLength(2);
    } finally {
      await f.close();
    }
  });
  it("defers the owner Organization when ordinary signup has a pending invited seat", async () => {
    const f = await fixture({ waitlist: false });
    try {
      const invited = await f.auth.inviteOrganizationMember(
        { email: "invited-signup@example.test", role: "member" },
        f.ownerContext("radar")
      );
      if (invited.isErr()) throw invited.error;
      const signup = await f.betterAuth.api.signUpEmail({
        headers: new Headers({ host: "radar.example.test", origin: "https://radar.example.test" }),
        body: {
          name: "Invitee",
          email: "invited-signup@example.test",
          password: "Valid-Password-123",
        },
      });
      expect(signup.user.email).toBe("invited-signup@example.test");
      expect(await f.orm.select().from(schema.organizations)).toHaveLength(1);
      expect(
        await f.orm.select().from(schema.members).where(eq(schema.members.userId, signup.user.id))
      ).toHaveLength(0);
      const [seat] = await f.orm
        .select()
        .from(schema.members)
        .where(eq(schema.members.id, invited.value.member.id));
      expect(seat.userId).toBeNull();
      const [invitation] = await f.orm
        .select()
        .from(schema.invitations)
        .where(eq(schema.invitations.id, invited.value.invitation.id));
      expect(invitation.status).toBe("pending");

      const context = {
        experience: f.registry.get("radar"),
        actor: createServiceActor({ userId: signup.user.id, userRole: "user" }),
      };
      // Knowing an email or holding an unverified Session must not disclose invitations.
      const unverified = await f.auth.getOrganizationSignupOptions(undefined, context);
      expect(unverified.isErr()).toBe(true);
      expect((await f.auth.createSignupOrganization({ name: "Unverified" }, context)).isErr()).toBe(
        true
      );
      await f.orm
        .update(schema.users)
        .set({ emailVerified: true })
        .where(eq(schema.users.id, signup.user.id));
      const options = await f.auth.getOrganizationSignupOptions(undefined, context);
      if (options.isErr()) throw options.error;
      expect(options.value.organizations).toEqual([]);
      expect(options.value.invitations).toHaveLength(1);
      expect(options.value.invitations[0]).toMatchObject({
        organizationId: "organization",
        name: "Shared Organization",
        role: "member",
      });
      const link = new URL(options.value.invitations[0].url);
      expect(link.origin).toBe("https://radar.example.test");
      const joined = await f.auth.acceptOrganizationInvitation(
        {
          id: options.value.invitations[0].id,
          experienceFlow: link.searchParams.get("experienceFlow") ?? undefined,
        },
        context
      );
      if (joined.isErr()) throw joined.error;
      expect(joined.value.memberId).toBe(seat.id);
      expect(await f.orm.select().from(schema.organizations)).toHaveLength(1);
    } finally {
      await f.close();
    }
  });

  it("creates one separate owner Organization on concurrent explicit requests and keeps the invitation", async () => {
    const f = await fixture({ waitlist: false });
    try {
      const issued = await f.auth.inviteOrganizationMember(
        { email: "separate@example.test", role: "member" },
        f.ownerContext("radar")
      );
      if (issued.isErr()) throw issued.error;
      const signup = await f.betterAuth.api.signUpEmail({
        headers: new Headers({
          host: "radar.example.test",
          origin: "https://radar.example.test",
          "user-currency": "pln",
          "user-price-id": "signup-trial-price",
        }),
        body: { name: "Separate", email: "separate@example.test", password: "Valid-Password-123" },
      });
      await f.orm.insert(schema.sessions).values({
        id: "signup-session",
        token: "local-signup-token",
        userId: signup.user.id,
        expiresAt: new Date(Date.now() + 60_000),
      });
      await f.orm
        .update(schema.users)
        .set({ emailVerified: true })
        .where(eq(schema.users.id, signup.user.id));
      const context = {
        experience: f.registry.get("radar"),
        actor: createServiceActor({ userId: signup.user.id, userRole: "user" }),
      };
      const billing: Pick<BillingService, "catalogCurrencies" | "createOrganizationHook"> = {
        catalogCurrencies: () => ({ defaultCurrency: "usd", currencies: [] }),
        createOrganizationHook: jest.fn(),
      };
      // Only catalog inspection is allowed for this dormant Billing boundary.
      f.auth.service.billing = billing as BillingService;
      const options = await f.auth.getOrganizationSignupOptions(undefined, context);
      if (options.isErr()) throw options.error;
      expect(options.value.billingRequired).toBe(false);
      const results = await Promise.all([
        f.auth.createSignupOrganization({ name: "My workplace" }, context),
        f.auth.createSignupOrganization({ name: "My workplace" }, context),
      ]);
      const ids = results.map((result) => {
        if (result.isErr()) throw result.error;
        return result.value.id;
      });
      expect(ids[0]).toBe(ids[1]);
      expect(billing.createOrganizationHook).not.toHaveBeenCalled();
      expect(await f.orm.select().from(schema.organizations)).toHaveLength(2);
      const [owner] = await f.orm
        .select()
        .from(schema.members)
        .where(eq(schema.members.userId, signup.user.id));
      expect(owner).toMatchObject({ organizationId: ids[0], role: "owner" });
      const [invitation] = await f.orm
        .select()
        .from(schema.invitations)
        .where(eq(schema.invitations.id, issued.value.invitation.id));
      expect(invitation.status).toBe("pending");
      const [user] = await f.orm
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, signup.user.id));
      expect(user.metadata?.organizationSignup).toEqual({
        currency: "pln",
        trialPriceId: "signup-trial-price",
      });
      const sessions = await f.orm
        .select()
        .from(schema.sessions)
        .where(eq(schema.sessions.userId, signup.user.id));
      expect(sessions).toHaveLength(1);
      expect(sessions[0]).toMatchObject({
        activeOrganizationId: ids[0],
        activeOrganizationMemberId: owner.id,
        activeOrganizationRole: "owner",
        activeOrganizationType: "organization",
      });
    } finally {
      await f.close();
    }
  });

  it.each(["expired", "canceled", "deleted-seat", "closed-organization"])(
    "keeps ordinary signup when the only invitation is %s",
    async (state) => {
      const f = await fixture({ waitlist: false });
      try {
        const issued = await f.auth.inviteOrganizationMember(
          { email: "inactive@example.test", role: "member" },
          f.ownerContext("radar")
        );
        if (issued.isErr()) throw issued.error;
        if (state === "expired")
          await f.orm
            .update(schema.invitations)
            .set({ expiresAt: new Date(0) })
            .where(eq(schema.invitations.id, issued.value.invitation.id));
        if (state === "canceled")
          await f.orm
            .update(schema.invitations)
            .set({ status: "canceled" })
            .where(eq(schema.invitations.id, issued.value.invitation.id));
        if (state === "deleted-seat")
          await f.orm
            .update(schema.members)
            .set({ deletedAt: new Date() })
            .where(eq(schema.members.id, issued.value.member.id));
        if (state === "closed-organization")
          await f.orm
            .update(schema.organizations)
            .set({ closedAt: new Date() })
            .where(eq(schema.organizations.id, "organization"));
        const signup = await f.betterAuth.api.signUpEmail({
          headers: new Headers({
            host: "radar.example.test",
            origin: "https://radar.example.test",
          }),
          body: {
            name: "New owner",
            email: "inactive@example.test",
            password: "Valid-Password-123",
          },
        });
        expect(await f.orm.select().from(schema.organizations)).toHaveLength(2);
        const [member] = await f.orm
          .select()
          .from(schema.members)
          .where(eq(schema.members.userId, signup.user.id));
        expect(member.role).toBe("owner");
      } finally {
        await f.close();
      }
    }
  );
  it("issues concurrent A/B invitation emails with their own signed canonical acceptance links", async () => {
    const f = await fixture();
    try {
      const results = await Promise.all(
        ["radar", "horeka"].map((id) =>
          f.auth.inviteOrganizationMember(
            { email: `${id}-invitee@example.test`, role: "member" },
            f.ownerContext(id)
          )
        )
      );
      expect(results.every((result) => result.isOk())).toBe(true);
      for (const [id, name, from] of [
        ["radar", "Gastro Raider", "Radar"],
        ["horeka", "Horeka AI", "Horeka"],
      ]) {
        const email = await f.email.findLatestStoredEmail({
          to: `${id}-invitee@example.test`,
        });
        expect(email?.from).toBe(`${from} <${id}@example.test>`);
        const link = new URL(String(email?.props.url));
        expect(link.origin).toBe(`https://${id}.example.test`);
        expect(link.searchParams.get("experienceFlow")).toMatch(/\S+\.\S+/);
        expect(email?.html).toContain(name);
        expect(email?.html).toContain(`https://${id}.example.test/organization/accept-invitation`);
      }
    } finally {
      await f.close();
    }
  });
  it("rejects missing/cross-brand invitation continuations before attaching the User and consumes the original Membership once", async () => {
    const f = await fixture();
    try {
      const issued = await f.auth.inviteOrganizationMember(
        { email: "new@example.test", role: "member" },
        f.ownerContext("radar")
      );
      if (issued.isErr()) throw issued.error;
      const mail = await f.email.findLatestStoredEmail({
        to: "new@example.test",
      });
      const url = new URL(String(mail?.props.url));
      const input = {
        id: issued.value.invitation.id,
        experienceFlow: url.searchParams.get("experienceFlow")!,
      };
      const [user] = await f.orm
        .insert(schema.users)
        .values({
          id: "new-user",
          email: "new@example.test",
          name: "New",
          role: "user",
          emailVerified: true,
        })
        .returning();
      const context = (id: string) => ({
        experience: f.registry.get(id),
        user,
        actor: createServiceActor({ userId: user.id, userRole: "user" }),
      });
      expect(
        (
          await f.auth.readInvitation(input, {
            experience: f.registry.get("radar"),
            user: null,
            actor: null,
          })
        ).isOk()
      ).toBe(true);
      expect(
        (
          await f.auth.readInvitation(input, {
            experience: f.registry.get("horeka"),
            user: null,
            actor: null,
          })
        ).isErr()
      ).toBe(true);
      expect(
        (
          await f.auth.readInvitation(
            { id: input.id },
            { experience: f.registry.get("radar"), user: null, actor: null }
          )
        ).isErr()
      ).toBe(true);
      expect((await f.auth.acceptOrganizationInvitation(input, context("horeka"))).isErr()).toBe(
        true
      );
      const accepted = await f.auth.acceptOrganizationInvitation(input, context("radar"));
      expect(accepted.isOk() && accepted.value.memberId).toBe(issued.value.member.id);
      const members = await f.auth.listOrganizationMembers(undefined, f.ownerContext("radar"));
      expect(
        members.isOk() &&
          members.value.find((member) => member.id === issued.value.member.id)?.userId
      ).toBe(user.id);
      expect((await f.auth.acceptOrganizationInvitation(input, context("radar"))).isErr()).toBe(
        true
      );
      expect(
        (
          await f.auth.readInvitation(input, {
            experience: f.registry.get("radar"),
            user: null,
            actor: null,
          })
        ).isErr()
      ).toBe(true);

      const updated = await f.auth.updateMemberRole(
        { memberId: issued.value.member.id, role: "admin" },
        f.ownerContext("radar")
      );
      if (updated.isErr()) throw updated.error;
      expect(updated.value.role).toBe("admin");
      expect(await f.orm.select().from(schema.invitations)).toMatchObject([
        { id: input.id, memberId: issued.value.member.id, status: "accepted", role: "member" },
      ]);
    } finally {
      await f.close();
    }
  });

  it("validates invitation presentation before password signup can create a User or attach Membership", async () => {
    const f = await fixture();
    try {
      const issued = await f.auth.inviteOrganizationMember(
        { email: "signup@example.test", role: "member" },
        f.ownerContext("radar")
      );
      if (issued.isErr()) throw issued.error;
      const mail = await f.email.findLatestStoredEmail({
        to: "signup@example.test",
      });
      const proof = new URL(String(mail?.props.url)).searchParams.get("experienceFlow")!;
      const signup = (brand: string, continuation?: string) =>
        f.betterAuth.api.signUpEmail({
          headers: new Headers({
            host: `${brand}.example.test`,
            origin: `https://${brand}.example.test`,
            "organization-invitation-code": issued.value.invitation.id,
            ...(continuation !== undefined ? { "X-M5kdev-Experience-Flow": continuation } : {}),
          }),
          body: {
            name: "Signup",
            email: "signup@example.test",
            password: "Valid-Password-123",
          },
        });
      await expect(signup("horeka", proof)).rejects.toMatchObject({
        status: "BAD_REQUEST",
      });
      await expect(signup("radar")).rejects.toMatchObject({
        status: "BAD_REQUEST",
      });
      const result = await signup("radar", proof);
      expect(result.user.email).toBe("signup@example.test");
      expect(
        await f.orm.select({ id: schema.organizations.id }).from(schema.organizations)
      ).toEqual([{ id: "organization" }]);
      const members = await f.auth.listOrganizationMembers(undefined, f.ownerContext("radar"));
      expect(
        members.isOk() && members.value.find((row) => row.id === issued.value.member.id)?.userId
      ).toBe(result.user.id);
    } finally {
      await f.close();
    }
  });

  it("honors a custom Waitlist validator denial even with a valid signup proof", async () => {
    const f = await fixture();
    try {
      const owner = f.ownerContext("horeka");
      const issued = await f.auth.createWaitlistCode({}, owner);
      if (issued.isErr()) throw issued.error;
      const link = await f.auth.createWaitlistLink({ id: issued.value.id }, owner);
      if (link.isErr()) throw link.error;
      const params = new URL(link.value.url).searchParams;
      const code = params.get("code");
      const experienceFlow = params.get("experienceFlow");
      if (!code || !experienceFlow) throw new Error("Missing Waitlist signup code or proof");
      const input = { code, experienceFlow };
      const visitor = { experience: owner.experience, actor: null, user: null };
      expect(await f.auth.validateWaitlistCode(input, visitor)).toEqual(ok({ status: "VALID" }));

      f.built.modules.auth.repositories.waitlist.validateWaitlistCode = async () =>
        ok({ status: "INVALID" });
      expect(await f.auth.validateWaitlistCode(input, visitor)).toEqual(ok({ status: "INVALID" }));
    } finally {
      await f.close();
    }
  });

  it("issues a branded waitlist signup and enforces its bound code through validation and password signup", async () => {
    const f = await fixture();
    try {
      const issued = await f.auth.inviteToWaitlist(
        { email: "friend@example.test", name: "Friend" },
        f.ownerContext("horeka")
      );
      expect(issued.isOk()).toBe(true);
      const email = await f.email.findLatestStoredEmail({
        to: "friend@example.test",
      });
      expect(email?.from).toBe("Horeka <horeka@example.test>");
      const url = new URL(String(email?.props.url));
      expect(url.origin).toBe("https://horeka.example.test");
      const input = {
        code: url.searchParams.get("code")!,
        experienceFlow: url.searchParams.get("experienceFlow")!,
      };
      const pub = (id: string) => ({
        experience: f.registry.get(id),
        user: null,
        actor: null,
      });
      const valid = await f.auth.validateWaitlistCode(input, pub("horeka"));
      expect(valid.isOk() && valid.value.status).toBe("VALID");
      expect((await f.auth.validateWaitlistCode(input, pub("radar"))).isErr()).toBe(true);
      const signup = (id: string) =>
        f.betterAuth.api.signUpEmail({
          headers: new Headers({
            host: `${id}.example.test`,
            origin: `https://${id}.example.test`,
            "waitlist-invitation-code": input.code,
            "X-M5kdev-Experience-Flow": input.experienceFlow,
          }),
          body: {
            name: "Friend",
            email: "friend@example.test",
            password: "Valid-Password-123",
          },
        });
      await expect(signup("radar")).rejects.toMatchObject({
        status: "BAD_REQUEST",
      });
      expect((await signup("horeka")).user.email).toBe("friend@example.test");
      const consumed = await f.auth.validateWaitlistCode(input, pub("horeka"));
      expect(consumed.isOk() && consumed.value.status).toBe("INVALID");
    } finally {
      await f.close();
    }
  });

  it("rejects a conflicting shared-API OAuth callback even when the provider denies consent, without redirecting", async () => {
    const f = await fixture({ sharedApi: true });
    try {
      const start = await f.betterAuth.handler(
        new Request("https://api.example.test/api/auth/sign-in/social", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            host: "api.example.test",
            origin: "https://horeka.example.test",
          },
          body: JSON.stringify({
            provider: "google",
            callbackURL: "https://horeka.example.test/",
            additionalData: { experienceId: "radar" },
          }),
        })
      );
      expect(start.status).toBe(200);
      const provider = new URL((await start.json()).url);
      const state = provider.searchParams.get("state");
      const cookie = requestCookies(start);
      const response = await f.betterAuth.handler(
        new Request(
          `https://api.example.test/api/auth/callback/google?${new URLSearchParams({ state: state!, error: "access_denied" })}`,
          {
            headers: {
              host: "api.example.test",
              origin: "https://radar.example.test",
              cookie,
            },
          }
        )
      );
      expect(response.status).toBe(400);
      expect(response.headers.get("location")).toBeNull();
      expect(response.headers.get("set-cookie") ?? "").not.toContain("session_token");
    } finally {
      await f.close();
    }
  });

  it("stores an exact requested claim's bound magic link and retains that claim through sign-in and acceptance", async () => {
    const f = await fixture();
    const transport = mockInProcessFetch(f);
    try {
      const [user] = await f.orm
        .insert(schema.users)
        .values({
          id: "provisioned",
          name: "Provisioned",
          email: "provisioned@example.test",
          emailVerified: false,
          role: "user",
        })
        .returning();
      const admin = {
        ...f.ownerContext("radar"),
        actor: createServiceActor({ userId: "owner", userRole: "admin" }),
      };
      const first = await f.auth.createAccountClaimCode({ userId: user.id }, admin);
      const second = await f.auth.createAccountClaimCode({ userId: user.id }, admin);
      if (first.isErr() || second.isErr()) throw new Error("Expected pending claims");
      const issued = await f.auth.generateAccountClaimMagicLink(
        { claimId: first.value.id, email: "claimed@example.test" },
        admin
      );
      if (issued.isErr()) throw issued.error;
      expect(issued.value.claimId).toBe(first.value.id);
      const magic = new URL(issued.value.url);
      const callback = new URL(magic.searchParams.get("callbackURL")!);
      expect(magic.origin).toBe("https://radar.example.test");
      expect(callback.searchParams.get("claim")).toBe(first.value.id);
      expect(callback.searchParams.get("claimFlow")).toMatch(/\S+\.\S+/);
      expect(callback.searchParams.get("experienceFlow")).toMatch(/\S+\.\S+/);
      const wrong = new URL(magic);
      wrong.host = "horeka.example.test";
      const rejected = await f.betterAuth.handler(
        new Request(wrong, { headers: { host: wrong.host } })
      );
      expect(rejected.status).toBe(400);
      expect(rejected.headers.get("set-cookie") ?? "").not.toContain("session_token");
      const signedIn = await f.betterAuth.handler(
        new Request(magic, { headers: { host: magic.host } })
      );
      expect(signedIn.status).toBe(302);
      expect(new URL(signedIn.headers.get("location")!).origin).toBe("https://radar.example.test");
      expect(signedIn.headers.getSetCookie().join(";")).toContain("session_token");
      const input = {
        claimId: first.value.id,
        experienceFlow: callback.searchParams.get("claimFlow")!,
      };
      const cookies = requestCookies(signedIn);
      const setPassword = (includeProof: boolean) =>
        f.betterAuth.handler(
          new Request("https://radar.example.test/api/auth/set-password", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              host: "radar.example.test",
              origin: "https://radar.example.test",
              cookie: cookies,
            },
            body: JSON.stringify({
              newPassword: "Permanent-Password-123",
              ...(includeProof ? input : {}),
            }),
          })
        );
      expect((await setPassword(false)).status).toBe(400);
      expect((await setPassword(true)).status).toBe(200);
      const context = {
        user: { ...user, email: "claimed@example.test" },
        actor: createServiceActor({ userId: user.id, userRole: "user" }),
        experience: f.registry.get("radar"),
      };
      const status = await f.auth.getMyAccountClaimStatus(input, context);
      expect(status.isOk() && status.value?.id).toBe(first.value.id);
      expect(status.isOk() && status.value?.hasPassword).toBe(true);
      expect(
        (
          await f.auth.acceptMyAccountClaim(input, {
            ...context,
            experience: f.registry.get("horeka"),
          })
        ).isErr()
      ).toBe(true);
      expect((await f.auth.acceptMyAccountClaim(input, context)).isOk()).toBe(true);
      const claims = await f.auth.listAccountClaims(undefined, admin);
      expect(claims.isOk() && claims.value.find((row) => row.id === first.value.id)?.status).toBe(
        "ACCEPTED"
      );
      expect(claims.isOk() && claims.value.find((row) => row.id === second.value.id)?.status).toBe(
        "INVITED"
      );
      expect(
        (
          await f.betterAuth.handler(new Request(magic, { headers: { host: magic.host } }))
        ).headers.get("set-cookie") ?? ""
      ).not.toContain("session_token");
    } finally {
      transport.mockRestore();
      await f.close();
    }
  });

  it("issues protected canonical share links for existing invitations and owned waitlist codes", async () => {
    const f = await fixture();
    try {
      const invitation = await f.auth.inviteOrganizationMember(
        { email: "copy@example.test", role: "member" },
        f.ownerContext("radar")
      );
      const code = await f.auth.createWaitlistCode({ name: "Share" }, f.ownerContext("horeka"));
      if (invitation.isErr() || code.isErr()) throw new Error("Expected shareable resources");
      const inviteLink = await f.auth.createOrganizationInvitationLink(
        { id: invitation.value.invitation.id },
        f.ownerContext("radar")
      );
      const codeLink = await f.auth.createWaitlistLink(
        { id: code.value.id },
        f.ownerContext("horeka")
      );
      expect(inviteLink.isOk() && new URL(inviteLink.value.url).origin).toBe(
        "https://radar.example.test"
      );
      if (codeLink.isErr()) throw codeLink.error;
      const shared = new URL(codeLink.value.url);
      expect(shared.origin).toBe("https://horeka.example.test");
      expect(shared.searchParams.get("experienceFlow")).toMatch(/\S+\.\S+/);
      expect(
        (
          await f.auth.createWaitlistLink(
            { id: code.value.id },
            {
              ...f.ownerContext("horeka"),
              actor: createServiceActor({ userId: "other", userRole: "user" }),
            }
          )
        ).isErr()
      ).toBe(true);
      await f.auth.cancelOrganizationInvitation(
        { invitationId: invitation.value.invitation.id },
        f.ownerContext("radar")
      );
      expect(
        (
          await f.auth.createOrganizationInvitationLink(
            { id: invitation.value.invitation.id },
            f.ownerContext("radar")
          )
        ).isErr()
      ).toBe(true);
    } finally {
      await f.close();
    }
  });

  it.each([false, true])(
    "completes invited social signup on its bound shared API (no Origin: %s)",
    async (noOrigin) => {
      const f = await fixture({
        sharedApi: true,
        socialEmail: "social-invite@example.test",
      });
      const { tokenBodies, transport } = mockGoogleTokenEndpoint();
      try {
        const issued = await f.auth.inviteOrganizationMember(
          { email: "social-invite@example.test", role: "member" },
          f.ownerContext("horeka")
        );
        if (issued.isErr()) throw issued.error;
        const mail = await f.email.findLatestStoredEmail({
          to: "social-invite@example.test",
        });
        const proof = new URL(String(mail?.props.url)).searchParams.get("experienceFlow")!;
        const start = await f.betterAuth.handler(
          new Request("https://api.example.test/api/auth/sign-in/social", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              host: "api.example.test",
              origin: "https://horeka.example.test",
            },
            body: JSON.stringify({
              provider: "google",
              requestSignUp: true,
              callbackURL: "https://horeka.example.test/complete",
              additionalData: {
                organizationInvitationCode: issued.value.invitation.id,
                experienceFlow: proof,
                experienceId: "radar",
              },
            }),
          })
        );
        expect(start.status).toBe(200);
        const provider = new URL((await start.json()).url);
        const cookie = requestCookies(start);
        const response = await f.betterAuth.handler(
          new Request(
            `https://api.example.test/api/auth/callback/google?${new URLSearchParams({ state: provider.searchParams.get("state")!, code: "recorded-code" })}`,
            {
              headers: {
                host: "api.example.test",
                cookie,
                ...(!noOrigin ? { origin: "https://horeka.example.test" } : {}),
              },
            }
          )
        );
        expect(response.status).toBe(302);
        expect(response.headers.get("location")).toBe("https://horeka.example.test/complete");
        const sessionCookies = requestCookies(response);
        const session = await f.betterAuth.api.getSession({
          headers: new Headers({
            host: "api.example.test",
            origin: "https://horeka.example.test",
            cookie: sessionCookies,
          }),
        });
        expect(session?.user.email).toBe("social-invite@example.test");
        expect(session?.user.locale).toBe("en_GB");
        const members = await f.auth.listOrganizationMembers(undefined, f.ownerContext("horeka"));
        expect(
          members.isOk() && members.value.find((row) => row.id === issued.value.member.id)?.userId
        ).toBe(session?.user.id);
        expect(tokenBodies).toHaveLength(1);
        expect(tokenBodies[0].get("redirect_uri")).toBe(
          "https://api.example.test/api/auth/callback/google"
        );
        expect(tokenBodies[0].get("code_verifier")).toMatch(/\S+/);
      } finally {
        transport.mockRestore();
        await f.close();
      }
    }
  );

  it("admits only pre-cutover raw resources under an explicit bounded legacy policy and refuses a rotated waitlist code", async () => {
    const issuedBefore = new Date(Date.now() - 60_000);
    const f = await fixture({
      legacyPolicy: {
        experience: "radar",
        issuedBefore,
        acceptUntil: new Date(Date.now() + 60_000),
      },
    });
    try {
      const invitation = await f.auth.inviteOrganizationMember(
        { email: "old@example.test", role: "member" },
        f.ownerContext("radar")
      );
      if (invitation.isErr()) throw invitation.error;
      await f.orm
        .update(schema.invitations)
        .set({ createdAt: new Date(issuedBefore.getTime() - 1000) })
        .where(eq(schema.invitations.id, invitation.value.invitation.id));
      const pub = (id: string) => ({
        experience: f.registry.get(id),
        actor: null,
        user: null,
      });
      expect(
        (await f.auth.readInvitation({ id: invitation.value.invitation.id }, pub("radar"))).isOk()
      ).toBe(true);
      expect(
        (await f.auth.readInvitation({ id: invitation.value.invitation.id }, pub("horeka"))).isErr()
      ).toBe(true);
      const [oldCode] = await f.orm
        .insert(schema.waitlist)
        .values({
          code: "old-code",
          email: "old-code@example.test",
          userId: "owner",
          status: "INVITED",
          createdAt: new Date(issuedBefore.getTime() - 1000),
          expiresAt: new Date(Date.now() + 600_000),
        })
        .returning();
      const old = await f.auth.validateWaitlistCode({ code: "old-code" }, pub("radar"));
      expect(old.isOk() && old.value.status).toBe("VALID");
      const admin = {
        ...f.ownerContext("radar"),
        actor: createServiceActor({ userId: "owner", userRole: "admin" }),
      };
      const rotated = await f.auth.inviteFromWaitlist({ id: oldCode.id }, admin);
      if (rotated.isErr()) throw rotated.error;
      const mail = await f.email.findLatestStoredEmail({
        to: "old-code@example.test",
      });
      const link = new URL(String(mail?.props.url));
      expect(
        (
          await f.auth.validateWaitlistCode({ code: link.searchParams.get("code")! }, pub("radar"))
        ).isErr()
      ).toBe(true);
      const signed = await f.auth.validateWaitlistCode(
        {
          code: link.searchParams.get("code")!,
          experienceFlow: link.searchParams.get("experienceFlow")!,
        },
        pub("radar")
      );
      expect(signed.isOk() && signed.value.status).toBe("VALID");
      expect(
        (
          await f.auth.readInvitation(
            { id: invitation.value.invitation.id, experienceFlow: "invalid" },
            pub("radar")
          )
        ).isErr()
      ).toBe(true);
      const signup = (proof?: string) =>
        f.betterAuth.api.signUpEmail({
          headers: new Headers({
            host: "radar.example.test",
            origin: "https://radar.example.test",
            "organization-invitation-code": invitation.value.invitation.id,
            ...(proof !== undefined ? { "X-M5kdev-Experience-Flow": proof } : {}),
          }),
          body: {
            name: "Legacy invited User",
            email: "old@example.test",
            password: "Legacy-Password-123",
          },
        });
      await expect(signup("")).rejects.toMatchObject({ status: "BAD_REQUEST" });
      expect((await signup()).user.email).toBe("old@example.test");
    } finally {
      await f.close();
    }
  });

  it("keeps raw outstanding invitations and waitlist codes valid in the single-Experience shorthand", async () => {
    const f = await fixture({ legacy: true });
    try {
      const invitation = await f.auth.inviteOrganizationMember(
        { email: "legacy@example.test", role: "member" },
        f.ownerContext("radar")
      );
      if (invitation.isErr()) throw invitation.error;
      const mail = await f.email.findLatestStoredEmail({
        to: "legacy@example.test",
      });
      expect(new URL(String(mail?.props.url)).searchParams.has("experienceFlow")).toBe(false);
      expect(
        (
          await f.auth.readInvitation(
            { id: invitation.value.invitation.id },
            { user: null, actor: null }
          )
        ).isOk()
      ).toBe(true);
      const code = await f.auth.inviteToWaitlist(
        { email: "legacy-friend@example.test" },
        f.ownerContext("radar")
      );
      if (code.isErr()) throw code.error;
      const raw = await f.auth.validateWaitlistCode(
        { code: code.value.code! },
        { user: null, actor: null }
      );
      expect(raw.isOk() && raw.value.status).toBe("VALID");
    } finally {
      await f.close();
    }
  });

  it("refuses old claim magic links after email changes instead of authenticating a different User at the recycled email", async () => {
    const f = await fixture();
    const transport = mockInProcessFetch(f);
    try {
      const [user] = await f.orm
        .insert(schema.users)
        .values({
          id: "claim-owner",
          email: "placeholder@example.test",
          name: "Owner",
          emailVerified: false,
          role: "user",
        })
        .returning();
      const admin = {
        ...f.ownerContext("radar"),
        actor: createServiceActor({ userId: "owner", userRole: "admin" }),
      };
      const claim = await f.auth.createAccountClaimCode({ userId: user.id }, admin);
      if (claim.isErr()) throw claim.error;
      const old = await f.auth.generateAccountClaimMagicLink(
        { claimId: claim.value.id, email: "original-claim@example.test" },
        admin
      );
      if (old.isErr()) throw old.error;
      const callback = new URL(new URL(old.value.url).searchParams.get("callbackURL")!);
      const context = {
        experience: f.registry.get("radar"),
        user,
        actor: createServiceActor({ userId: user.id, userRole: "user" }),
      };
      expect(
        (
          await f.auth.setMyAccountClaimEmail(
            {
              claimId: claim.value.id,
              experienceFlow: callback.searchParams.get("claimFlow")!,
              email: "changed-claim@example.test",
            },
            context
          )
        ).isOk()
      ).toBe(true);
      await f.orm.insert(schema.users).values({
        id: "different-person",
        email: "original-claim@example.test",
        name: "Different",
        emailVerified: true,
        role: "user",
      });
      const oldResponse = await f.betterAuth.handler(
        new Request(old.value.url, { headers: { host: "radar.example.test" } })
      );
      expect(oldResponse.status).toBe(400);
      expect(oldResponse.headers.get("set-cookie") ?? "").not.toContain("session_token");
      const fresh = await f.auth.generateAccountClaimMagicLink({ claimId: claim.value.id }, admin);
      if (fresh.isErr()) throw fresh.error;
      expect(fresh.value.id).not.toBe(old.value.id);
      const signedIn = await f.betterAuth.handler(
        new Request(fresh.value.url, {
          headers: { host: "radar.example.test" },
        })
      );
      expect(signedIn.status).toBe(302);
      const cookie = requestCookies(signedIn);
      const session = await f.betterAuth.api.getSession({
        headers: new Headers({ host: "radar.example.test", cookie }),
      });
      expect(session?.user.id).toBe(user.id);
      expect(session?.user.email).toBe("changed-claim@example.test");
    } finally {
      transport.mockRestore();
      await f.close();
    }
  });

  it("rejects revoked and expired invitation and waitlist resources even with previously valid proofs", async () => {
    const f = await fixture();
    try {
      const context = f.ownerContext("radar");
      const pub = { experience: context.experience, user: null, actor: null };
      const issued = await f.auth.inviteOrganizationMember(
        { email: "revoked@example.test", role: "member" },
        context
      );
      if (issued.isErr()) throw issued.error;
      const email = await f.email.findLatestStoredEmail({
        to: "revoked@example.test",
      });
      const proof = new URL(String(email?.props.url)).searchParams.get("experienceFlow")!;
      const input = { id: issued.value.invitation.id, experienceFlow: proof };
      await f.auth.cancelOrganizationInvitation({ invitationId: input.id }, context);
      expect((await f.auth.readInvitation(input, pub)).isErr()).toBe(true);
      const expired = await f.auth.inviteOrganizationMember(
        { email: "expired@example.test", role: "member" },
        context
      );
      if (expired.isErr()) throw expired.error;
      const expiredMail = await f.email.findLatestStoredEmail({ to: "expired@example.test" });
      const expiredProof = new URL(String(expiredMail?.props.url)).searchParams.get(
        "experienceFlow"
      );
      if (!expiredProof) throw new Error("Missing invitation proof");
      const expiredInput = {
        id: expired.value.invitation.id,
        experienceFlow: expiredProof,
      };
      expect((await f.auth.readInvitation(expiredInput, pub)).isOk()).toBe(true);
      await f.orm
        .update(schema.invitations)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(schema.invitations.id, expired.value.invitation.id));
      expect((await f.auth.readInvitation(expiredInput, pub)).isErr()).toBe(true);
      const code = await f.auth.createWaitlistCode({}, context);
      if (code.isErr()) throw code.error;
      const share = await f.auth.createWaitlistLink({ id: code.value.id }, context);
      if (share.isErr()) throw share.error;
      const params = new URL(share.value.url).searchParams;
      const codeInput = {
        code: params.get("code")!,
        experienceFlow: params.get("experienceFlow")!,
      };
      await f.orm
        .update(schema.waitlist)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(schema.waitlist.id, code.value.id));
      const expiredCode = await f.auth.validateWaitlistCode(codeInput, pub);
      expect(expiredCode.isOk() && expiredCode.value.status).toBe("EXPIRED");
      const admin = {
        ...context,
        actor: createServiceActor({ userId: "owner", userRole: "admin" }),
      };
      await f.auth.removeFromWaitlist({ id: code.value.id }, admin);
      await f.orm
        .update(schema.waitlist)
        .set({ expiresAt: new Date(Date.now() + 60_000) })
        .where(eq(schema.waitlist.id, code.value.id));
      const revokedCode = await f.auth.validateWaitlistCode(codeInput, pub);
      expect(revokedCode.isOk() && revokedCode.value.status).toBe("INVALID");
    } finally {
      await f.close();
    }
  });

  it.each(["expired", "revoked"])(
    "denies a %s claim before the magic token can create a session",
    async (state) => {
      const f = await fixture();
      const transport = mockInProcessFetch(f);
      try {
        await f.orm.insert(schema.users).values({
          id: "stale-claim",
          email: "stale@example.test",
          name: "Stale",
          emailVerified: false,
          role: "user",
        });
        const admin = {
          ...f.ownerContext("radar"),
          actor: createServiceActor({ userId: "owner", userRole: "admin" }),
        };
        const claim = await f.auth.createAccountClaimCode({ userId: "stale-claim" }, admin);
        if (claim.isErr()) throw claim.error;
        const link = await f.auth.generateAccountClaimMagicLink(
          { claimId: claim.value.id, email: "stale-real@example.test" },
          admin
        );
        if (link.isErr()) throw link.error;
        await f.orm
          .update(schema.accountClaims)
          .set(
            state === "expired" ? { expiresAt: new Date(Date.now() - 1000) } : { status: "REVOKED" }
          )
          .where(eq(schema.accountClaims.id, claim.value.id));
        const response = await f.betterAuth.handler(
          new Request(link.value.url, {
            headers: { host: "radar.example.test" },
          })
        );
        expect(response.status).toBe(400);
        expect(response.headers.get("set-cookie") ?? "").not.toContain("session_token");
      } finally {
        transport.mockRestore();
        await f.close();
      }
    }
  );

  it("does not admit an old raw invitation after the explicit legacy acceptance deadline", async () => {
    const issuedBefore = new Date(Date.now() - 120_000);
    const f = await fixture({
      legacyPolicy: {
        experience: "radar",
        issuedBefore,
        acceptUntil: new Date(Date.now() - 60_000),
      },
    });
    try {
      const invite = await f.auth.inviteOrganizationMember(
        { email: "deadline@example.test", role: "member" },
        f.ownerContext("radar")
      );
      if (invite.isErr()) throw invite.error;
      await f.orm
        .update(schema.invitations)
        .set({ createdAt: new Date(issuedBefore.getTime() - 1000) })
        .where(eq(schema.invitations.id, invite.value.invitation.id));
      expect(
        (
          await f.auth.readInvitation(
            { id: invite.value.invitation.id },
            { experience: f.registry.get("radar"), user: null, actor: null }
          )
        ).isErr()
      ).toBe(true);
    } finally {
      await f.close();
    }
  });

  it("uses explicit request presentation for both waitlist confirmations and profile-specific system notifications", async () => {
    const f = await fixture();
    try {
      for (const id of ["radar", "horeka"]) {
        const joined = await f.auth.joinWaitlist(
          { email: `${id}-join@example.test` },
          { experience: f.registry.get(id), user: null, actor: null }
        );
        expect(joined.isOk()).toBe(true);
        const confirmation = await f.email.findLatestStoredEmail({
          to: `${id}-join@example.test`,
        });
        const system = await f.email.findLatestStoredEmail({
          to: `ops-${id}@example.test`,
        });
        expect(confirmation?.props.brand).toEqual(f.registry.get(id).brand);
        expect(system?.props.brand).toEqual(f.registry.get(id).brand);
        expect(system?.from).toBe(confirmation?.from);
        expect(system?.props.url).toBe(`https://${id}.example.test/admin/waitlist`);
      }
    } finally {
      await f.close();
    }
  });
  it("fails direct branded issuance before creating Membership when flow signing was omitted from composition", async () => {
    const f = await fixture();
    try {
      const direct = new AuthService(
        f.built.modules.auth.repositories as never,
        { email: f.email },
        defaultAuthGrants,
        f.built.serverEvents,
        f.built.config.app.urls,
        undefined,
        f.built.config.app.locales,
        f.built.config.i18n,
        f.built.config.app.roles,
        30,
        { registry: f.registry }
      );
      const issued = await direct.inviteOrganizationMember(
        { email: "missing-signer@example.test", role: "member" },
        f.ownerContext("radar")
      );
      expect(issued.isErr()).toBe(true);
      const members = await f.auth.listOrganizationMembers(undefined, f.ownerContext("radar"));
      expect(members.isOk() && members.value.map((row) => row.id)).toEqual(["owner-member"]);
    } finally {
      await f.close();
    }
  });
  it("keeps a custom local acceptance query and fragment while setting exactly one authoritative invitation id", async () => {
    const f = await fixture();
    try {
      const invitation = await f.auth.inviteOrganizationMember(
        { email: "custom@example.test", role: "member" },
        f.ownerContext("radar")
      );
      if (invitation.isErr()) throw invitation.error;
      const shared = await f.auth.createOrganizationInvitationLink(
        {
          id: invitation.value.invitation.id,
          path: "/custom-accept?mode=join&id=wrong#section",
        },
        f.ownerContext("radar")
      );
      if (shared.isErr()) throw shared.error;
      const link = new URL(shared.value.url);
      expect(link.origin).toBe("https://radar.example.test");
      expect(link.pathname).toBe("/custom-accept");
      expect(link.searchParams.getAll("id")).toEqual([invitation.value.invitation.id]);
      expect(link.searchParams.get("mode")).toBe("join");
      expect(link.hash).toBe("#section");
      expect(
        (
          await f.auth.readInvitation(
            {
              id: invitation.value.invitation.id,
              experienceFlow: link.searchParams.get("experienceFlow")!,
            },
            { experience: f.registry.get("radar"), user: null, actor: null }
          )
        ).isOk()
      ).toBe(true);
      expect(
        (
          await f.auth.createOrganizationInvitationLink(
            {
              id: invitation.value.invitation.id,
              path: "https://horeka.example.test/custom-accept",
            },
            f.ownerContext("radar")
          )
        ).isErr()
      ).toBe(true);
    } finally {
      await f.close();
    }
  });
  it("requires the original claim reference in strict mode even when multiple old claims are eligible for legacy admission", async () => {
    const issuedBefore = new Date(Date.now() - 60_000);
    const f = await fixture({
      legacyPolicy: {
        experience: "radar",
        issuedBefore,
        acceptUntil: new Date(Date.now() + 60_000),
      },
    });
    try {
      const [user] = await f.orm
        .insert(schema.users)
        .values({
          id: "old-claims-owner",
          name: "Old claims",
          email: "old-claims@example.test",
          emailVerified: true,
          role: "user",
        })
        .returning();
      const admin = {
        ...f.ownerContext("radar"),
        actor: createServiceActor({ userId: "owner", userRole: "admin" }),
      };
      const first = await f.auth.createAccountClaimCode({ userId: user.id }, admin);
      const second = await f.auth.createAccountClaimCode({ userId: user.id }, admin);
      if (first.isErr() || second.isErr()) throw new Error("Expected old pending claims");
      await f.orm
        .update(schema.accountClaims)
        .set({ createdAt: new Date(issuedBefore.getTime() - 1000) })
        .where(eq(schema.accountClaims.claimUserId, user.id));
      const context = {
        user,
        actor: createServiceActor({ userId: user.id, userRole: "user" }),
        experience: f.registry.get("radar"),
      };
      expect((await f.auth.getMyAccountClaimStatus(undefined, context)).isErr()).toBe(true);
      expect((await f.auth.acceptMyAccountClaim(undefined, context)).isErr()).toBe(true);
      const exact = await f.auth.getMyAccountClaimStatus({ claimId: first.value.id }, context);
      expect(exact.isOk() && exact.value?.id).toBe(first.value.id);
      expect((await f.auth.acceptMyAccountClaim({ claimId: first.value.id }, context)).isOk()).toBe(
        true
      );
      const claims = await f.auth.listAccountClaims(undefined, admin);
      expect(
        claims.isOk() && claims.value.find((claim) => claim.id === second.value.id)?.status
      ).toBe("INVITED");
    } finally {
      await f.close();
    }
  });
  it("keeps owned raw code creation presentation-neutral and requires context only when issuing its share link", async () => {
    const f = await fixture();
    try {
      const neutral = { ...f.ownerContext("radar"), experience: undefined };
      const code = await f.auth.createWaitlistCode({ name: "API-created code" }, neutral);
      if (code.isErr()) throw code.error;
      expect((await f.auth.createWaitlistLink({ id: code.value.id }, neutral)).isErr()).toBe(true);
      const link = await f.auth.createWaitlistLink({ id: code.value.id }, f.ownerContext("horeka"));
      expect(link.isOk() && new URL(link.value.url).origin).toBe("https://horeka.example.test");
    } finally {
      await f.close();
    }
  });

  it("admits an actually issued old raw claim magic link once during strict adoption and rejects newer unsigned issuance", async () => {
    const f = await fixture({ legacy: true });
    const transport = mockInProcessFetch(f);
    try {
      await f.orm.insert(schema.users).values({
        id: "legacy-claim-user",
        name: "Legacy Claim",
        email: "legacy-placeholder@example.test",
        emailVerified: false,
        role: "user",
      });
      const admin = {
        ...f.ownerContext("radar"),
        actor: createServiceActor({ userId: "owner", userRole: "admin" }),
      };
      const { claimId, oldUrl } = await issueBeforeCutover(async () => {
        const claim = await f.auth.createAccountClaimCode({ userId: "legacy-claim-user" }, admin);
        if (claim.isErr()) throw claim.error;
        const old = await f.auth.generateAccountClaimMagicLink(
          { claimId: claim.value.id, email: "legacy-real@example.test" },
          admin
        );
        if (old.isErr()) throw old.error;
        return { claimId: claim.value.id, oldUrl: old.value.url };
      });
      expect(
        new URL(new URL(oldUrl).searchParams.get("callbackURL")!).searchParams.has("experienceFlow")
      ).toBe(false);
      const issuedBefore = new Date(Date.now() - 5000);
      const registry = new ExperienceRegistry(experienceConfig);
      const strict = createBetterAuth({
        orm: f.orm,
        schema,
        services: { email: f.email },
        app: { ...f.built.config.app, experienceRegistry: registry },
        experienceFlows: new ExperienceFlowSigner(registry, SECRET, {
          legacyPolicy: {
            experience: "radar",
            issuedBefore,
            acceptUntil: new Date(Date.now() + 60_000),
          },
        }),
        options: { secret: SECRET, rateLimit: { enabled: false } },
      });
      const request = (url: string) =>
        new Request(url, { headers: { host: "radar.example.test" } });
      const accepted = await strict.handler(request(oldUrl));
      expect(accepted.status).toBe(302);
      expect(new URL(accepted.headers.get("location")!).origin).toBe("https://radar.example.test");
      expect(accepted.headers.getSetCookie().join(";")).toContain("session_token");
      expect((await strict.handler(request(oldUrl))).status).toBe(400);
      const fresh = await f.auth.generateAccountClaimMagicLink({ claimId }, admin);
      if (fresh.isErr()) throw fresh.error;
      const rejected = await strict.handler(request(fresh.value.url));
      expect(rejected.status).toBe(400);
      expect(rejected.headers.get("set-cookie") ?? "").not.toContain("session_token");
      expect((await f.betterAuth.handler(request(fresh.value.url))).status).toBe(302);
    } finally {
      transport.mockRestore();
      await f.close();
    }
  });

  it.each(["split", "shared"])(
    "validates signed service continuations against the actual HTTP API pair (%s topology)",
    async (topology) => {
      const f = await fixture(topology === "split" ? { splitApi: true } : { sharedApi: true });
      let server: Server | undefined;
      try {
        const [user] = await f.orm
          .insert(schema.users)
          .values({
            id: "http-user",
            name: "HTTP User",
            email: "http-user@example.test",
            emailVerified: true,
            role: "user",
          })
          .returning();
        const issued = await f.auth.inviteOrganizationMember(
          { email: user.email, role: "member" },
          f.ownerContext("radar")
        );
        if (issued.isErr()) throw issued.error;
        const mail = await f.email.findLatestStoredEmail({ to: user.email });
        const invitationInput = {
          id: issued.value.invitation.id,
          experienceFlow: new URL(String(mail?.props.url)).searchParams.get("experienceFlow")!,
        };
        const code = await f.auth.createWaitlistCode(
          {},
          { ...f.ownerContext("radar"), experience: undefined }
        );
        if (code.isErr()) throw code.error;
        const share = await f.auth.createWaitlistLink(
          { id: code.value.id },
          f.ownerContext("radar")
        );
        if (share.isErr()) throw share.error;
        const codeParams = new URL(share.value.url).searchParams;
        const waitlistInput = {
          code: codeParams.get("code")!,
          experienceFlow: codeParams.get("experienceFlow")!,
        };
        const admin = {
          ...f.ownerContext("radar"),
          actor: createServiceActor({ userId: "owner", userRole: "admin" }),
        };
        const claim = await f.auth.createAccountClaimCode({ userId: user.id }, admin);
        if (claim.isErr()) throw claim.error;
        const experience = f.registry.get("radar");
        const claimProof = new ExperienceFlowSigner(f.registry, SECRET).sign({
          purpose: "account-claim",
          token: JSON.stringify([claim.value.id, user.id]),
          experience,
          destination: f.registry.destination(
            experience,
            `/claim-account?${new URLSearchParams({ claim: claim.value.id })}`
          ),
          expiresAt: claim.value.expiresAt!.getTime(),
        });
        const claimInput = {
          claimId: claim.value.id,
          experienceFlow: claimProof,
        };
        const seen: Array<string | undefined> = [];
        f.built.express.app.post("/bound/:operation", async (req, res) => {
          seen.push((req as ExperienceRequest).experience?.id);
          const ctx = {
            user,
            actor: createServiceActor({ userId: user.id, userRole: "user" }),
            req,
            experience: (req as ExperienceRequest).experience,
          };
          const response =
            req.params.operation === "read"
              ? await f.auth.readInvitation(req.body, ctx)
              : req.params.operation === "waitlist"
                ? await f.auth.validateWaitlistCode(req.body, ctx)
                : req.params.operation === "claim"
                  ? await f.auth.getMyAccountClaimStatus(req.body, ctx)
                  : req.params.operation === "claim-email"
                    ? await f.auth.setMyAccountClaimEmail(req.body, ctx)
                    : await f.auth.acceptOrganizationInvitation(req.body, ctx);
          res
            .status(response.isErr() ? 400 : 200)
            .json(response.isErr() ? { message: response.error.message } : response.value);
        });
        server = await new Promise<Server>((resolve) => {
          const listening = f.built.express.app.listen(0, "127.0.0.1", () => resolve(listening));
        });
        const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
        const post = (host: string, operation: string, input: unknown) =>
          new Promise<{ status: number; data: Record<string, unknown> }>((resolve, reject) => {
            const request = httpRequest(
              `${base}/bound/${operation}`,
              {
                method: "POST",
                headers: { host, "content-type": "application/json" },
              },
              (response) => {
                const chunks: Buffer[] = [];
                response.on("data", (chunk) => chunks.push(chunk));
                response.on("end", () =>
                  resolve({
                    status: response.statusCode!,
                    data: JSON.parse(Buffer.concat(chunks).toString()),
                  })
                );
              }
            );
            request.on("error", reject);
            request.end(JSON.stringify(input));
          });
        if (topology === "split") {
          expect((await post("bc-api.example.test", "accept", invitationInput)).status).toBe(400);
          expect((await post("bc-api.example.test", "read", invitationInput)).status).toBe(400);
          expect((await post("bc-api.example.test", "waitlist", waitlistInput)).status).toBe(400);
          expect((await post("bc-api.example.test", "claim", claimInput)).status).toBe(400);
          expect(
            (
              await post("bc-api.example.test", "claim-email", {
                ...claimInput,
                email: "wrong-pair@example.test",
              })
            ).status
          ).toBe(400);
          expect(seen).toStrictEqual([undefined, undefined, undefined, undefined, undefined]);
          const members = await f.auth.listOrganizationMembers(undefined, f.ownerContext("radar"));
          expect(
            members.isOk() && members.value.find((row) => row.id === issued.value.member.id)?.userId
          ).toBeNull();
        }
        const host = topology === "split" ? "a-api.example.test" : "api.example.test";
        expect((await post(host, "read", invitationInput)).status).toBe(200);
        expect((await post(host, "waitlist", waitlistInput)).data.status).toBe("VALID");
        const status = await post(host, "claim", claimInput);
        expect(status.status).toBe(200);
        expect(status.data.id).toBe(claim.value.id);
        expect(status.data.claimedEmail).toBeNull();
        const accepted = await post(host, "accept", invitationInput);
        expect(accepted.status).toBe(200);
        expect(accepted.data.memberId).toBe(issued.value.member.id);
        if (topology === "shared") expect(seen.every((value) => value === undefined)).toBe(true);
      } finally {
        if (server)
          await new Promise<void>((resolve, reject) =>
            server!.close((error) => (error ? reject(error) : resolve()))
          );
        await f.close();
      }
    }
  );
  it.each([
    { sharedApi: false, basePath: "/api/auth", discoverInvitation: false },
    { sharedApi: true, basePath: "/api/auth", discoverInvitation: false },
    { sharedApi: true, basePath: "/identity", discoverInvitation: false },
    { sharedApi: false, basePath: "/api/auth", discoverInvitation: true },
  ])(
    "completes omitted-callback OAuth on canonical web root using configured auth path %j",
    async (config) => {
      const f = await fixture({
        ...config,
        socialEmail: "default-callback@example.test",
        waitlist: !config.discoverInvitation,
      });
      const { tokenBodies, transport } = mockGoogleTokenEndpoint();
      try {
        const issued = await f.auth.inviteOrganizationMember(
          { email: "default-callback@example.test", role: "member" },
          f.ownerContext("horeka")
        );
        if (issued.isErr()) throw issued.error;
        const mail = await f.email.findLatestStoredEmail({
          to: "default-callback@example.test",
        });
        const proof = new URL(String(mail?.props.url)).searchParams.get("experienceFlow")!;
        const api = config.sharedApi ? "https://api.example.test" : "https://horeka.example.test";
        const start = await f.betterAuth.handler(
          new Request(`${api}${config.basePath}/sign-in/social`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              host: new URL(api).host,
              origin: "https://horeka.example.test",
            },
            body: JSON.stringify({
              provider: "google",
              requestSignUp: true,
              additionalData: config.discoverInvitation
                ? {}
                : {
                    organizationInvitationCode: issued.value.invitation.id,
                    experienceFlow: proof,
                  },
            }),
          })
        );
        expect(start.status).toBe(200);
        const provider = new URL((await start.json()).url);
        expect(provider.searchParams.get("redirect_uri")).toBe(
          `${api}${config.basePath}/callback/google`
        );
        const cookie = requestCookies(start);
        const done = await f.betterAuth.handler(
          new Request(
            `${api}${config.basePath}/callback/google?state=${provider.searchParams.get("state")}&code=recorded`,
            { headers: { host: new URL(api).host, cookie } }
          )
        );
        expect(done.status).toBe(302);
        expect(done.headers.get("location")).toBe("https://horeka.example.test/");
        expect(tokenBodies[0].get("redirect_uri")).toBe(`${api}${config.basePath}/callback/google`);
        expect(await f.orm.select().from(schema.organizations)).toHaveLength(1);
        const [seat] = await f.orm
          .select()
          .from(schema.members)
          .where(eq(schema.members.id, issued.value.member.id));
        if (config.discoverInvitation) {
          expect(seat.userId).toBeNull();
          const [user] = await f.orm
            .select()
            .from(schema.users)
            .where(eq(schema.users.email, "default-callback@example.test"));
          const options = await f.auth.getOrganizationSignupOptions(undefined, {
            experience: f.registry.get("horeka"),
            actor: createServiceActor({ userId: user.id, userRole: "user" }),
          });
          if (options.isErr()) throw options.error;
          expect(options.value.invitations).toHaveLength(1);
        } else {
          expect(seat.userId).not.toBeNull();
        }
      } finally {
        transport.mockRestore();
        await f.close();
      }
    }
  );
  it("rejects alias OAuth initiation before minting a host-only state cookie", async () => {
    const f = await fixture();
    try {
      const response = await f.betterAuth.handler(
        new Request("https://alias-radar.example.test/api/auth/sign-in/social", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            host: "alias-radar.example.test",
            origin: "https://alias-radar.example.test",
          },
          body: JSON.stringify({
            provider: "google",
            callbackURL: "https://radar.example.test/",
          }),
        })
      );
      expect(response.status).toBe(400);
      expect(response.headers.get("set-cookie")).toBeNull();
      await expect(
        f.betterAuth.api.signInSocial({
          headers: new Headers({
            host: "alias-radar.example.test",
            origin: "https://alias-radar.example.test",
          }),
          body: {
            provider: "google",
            callbackURL: "https://radar.example.test/",
          },
        })
      ).rejects.toMatchObject({ status: "BAD_REQUEST" });
    } finally {
      await f.close();
    }
  });
});

describe("Public Email waitlist helpers", () => {
  it("requires a producer-issued continuation for strict links instead of delivering an unusable raw code", async () => {
    const f = await fixture();
    try {
      const experience = f.registry.get("horeka");
      for (const send of [
        () =>
          f.email.sendWaitlistInvite("raw@example.test", "unbound", {
            experience,
          }),
        () =>
          f.email.sendWaitlistUserInvite("raw-user@example.test", "unbound", "Owner", undefined, {
            experience,
          }),
      ]) {
        expect((await send()).isErr()).toBe(true);
      }
      for (const to of ["raw@example.test", "raw-user@example.test"]) {
        expect(await f.email.findLatestStoredEmail({ to })).toBeNull();
      }
    } finally {
      await f.close();
    }
  });
});

describe("Producer-issued Email waitlist continuation", () => {
  it("delivers the Auth-issued strict continuation and keeps raw shorthand helpers working", async () => {
    for (const legacy of [false, true]) {
      const f = await fixture({ legacy });
      try {
        const experience = legacy ? f.registry.defaultExperience : f.registry.get("horeka");
        if (legacy) {
          const raw = "legacy-helper@example.test";
          const user = "legacy-helper-user@example.test";
          expect((await f.email.sendWaitlistInvite(raw, "raw-code", { experience })).isOk()).toBe(
            true
          );
          expect(
            (
              await f.email.sendWaitlistUserInvite(user, "raw-code", "Owner", undefined, {
                experience,
              })
            ).isOk()
          ).toBe(true);
          for (const to of [raw, user]) {
            const email = await f.email.findLatestStoredEmail({ to });
            const params = new URL(String(email?.props.url)).searchParams;
            expect(params.get("code")).toBe("raw-code");
            expect(params.get("email")).toBe(to);
          }
        } else {
          const issued = await f.auth.inviteToWaitlist(
            { email: "helper@example.test", name: "Friend" },
            f.ownerContext("horeka")
          );
          expect(issued.isOk()).toBe(true);
          const original = await f.email.findLatestStoredEmail({
            to: "helper@example.test",
          });
          const link = new URL(String(original?.props.url));
          for (const send of [
            () =>
              f.email.sendWaitlistInvite(
                "helper-copy@example.test",
                link.searchParams.get("code")!,
                { experience, linkPaths: { url: link.href } }
              ),
            () =>
              f.email.sendWaitlistUserInvite(
                "helper-user-copy@example.test",
                link.searchParams.get("code")!,
                "Owner",
                undefined,
                { experience, linkPaths: { url: link.href } }
              ),
          ])
            expect((await send()).isOk()).toBe(true);
          for (const to of ["helper-copy@example.test", "helper-user-copy@example.test"]) {
            const copy = await f.email.findLatestStoredEmail({ to });
            expect(copy?.props.url).toBe(link.href);
            const params = new URL(String(copy?.props.url)).searchParams;
            const code = params.get("code");
            const experienceFlow = params.get("experienceFlow");
            if (!code || !experienceFlow) throw new Error("Missing signed Waitlist code");
            const valid = await f.auth.validateWaitlistCode(
              { code, experienceFlow },
              { experience, user: null, actor: null }
            );
            expect(valid.isOk() && valid.value.status).toBe("VALID");
          }
        }
      } finally {
        await f.close();
      }
    }
  });
});

describe("Public claim-link request privacy", () => {
  it.each([false, true])(
    "does not reveal registered emails for missing or invalid claims (legacy=%s)",
    async (legacy) => {
      const f = await fixture({ legacy });
      try {
        const send = async (email: string, metadata?: Record<string, unknown>) => {
          const response = await f.betterAuth.handler(
            new Request("https://radar.example.test/api/auth/sign-in/magic-link", {
              method: "POST",
              headers: {
                "content-type": "application/json",
                host: "radar.example.test",
                origin: "https://radar.example.test",
              },
              body: JSON.stringify({
                email,
                callbackURL: "https://radar.example.test/claim-account",
                ...(metadata ? { metadata } : {}),
              }),
            })
          );
          return { status: response.status, body: await response.json() };
        };
        const unknown = await send("unknown@example.test");
        expect(unknown.status).toBe(200);
        expect(await send("owner@example.test")).toEqual(unknown);
        expect(await send("owner@example.test", { claimId: "missing-claim" })).toEqual(unknown);
        expect(await f.email.listStoredEmails()).toEqual([]);
      } finally {
        await f.close();
      }
    }
  );
});

describe("Expired invitation cleanup", () => {
  it("cancels the trusted expired pending Membership before rejecting an invalid presentation proof", async () => {
    const f = await fixture();
    try {
      const issued = await f.auth.inviteOrganizationMember(
        { email: "expired-cleanup@example.test", role: "member" },
        f.ownerContext("radar")
      );
      if (issued.isErr()) throw issued.error;
      await f.orm
        .update(schema.invitations)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(schema.invitations.id, issued.value.invitation.id));
      const result = await f.auth.acceptOrganizationInvitation(
        { id: issued.value.invitation.id, experienceFlow: "invalid" },
        {
          experience: f.registry.get("radar"),
          actor: createServiceActor({ userId: "owner", userRole: "user" }),
          user: { id: "owner", name: "Owner", email: "owner@example.test" },
        }
      );
      expect(result.isErr()).toBe(true);
      const invitation = await f.orm.query.invitations.findFirst({
        where: eq(schema.invitations.id, issued.value.invitation.id),
      });
      expect(invitation?.status).toBe("canceled");
      const member = await f.orm.query.members.findFirst({
        where: eq(schema.members.id, issued.value.member.id),
      });
      expect(member?.userId).toBeNull();
      expect(member?.deletedAt).toBeInstanceOf(Date);
    } finally {
      await f.close();
    }
  });
});

describe("Committed waitlist registration", () => {
  it("returns one committed registration after real Email store failure and reuses it on concurrent retry", async () => {
    const f = await fixture();
    try {
      await fs.rm(f.directory, { recursive: true, force: true });
      await fs.writeFile(f.directory, "blocked email store");
      const context = { experience: f.registry.get("radar"), user: null, actor: null };
      const first = await f.auth.joinWaitlist({ email: "Retry@Example.test" }, context);
      if (first.isErr()) throw first.error;
      await fs.rm(f.directory, { force: true });
      await fs.mkdir(f.directory);
      const retries = await Promise.all(
        Array.from({ length: 3 }, () =>
          f.auth.joinWaitlist({ email: "retry@example.test" }, context)
        )
      );
      expect(retries.map((result) => result.isOk() && result.value.id)).toEqual([
        first.value.id,
        first.value.id,
        first.value.id,
      ]);
      const rows = await f.orm.select().from(schema.waitlist);
      expect(rows).toHaveLength(1);
      expect(rows[0].email).toBe("retry@example.test");
      expect(await f.email.listStoredEmails()).toEqual([]);
      const normal = await f.auth.joinWaitlist({ email: "healthy@example.test" }, context);
      expect(normal.isOk()).toBe(true);
      expect(await f.email.findLatestStoredEmail({ to: "healthy@example.test" })).toMatchObject({
        to: "healthy@example.test",
      });
    } finally {
      await f.close();
    }
  });
});

describe("Standalone invitation destinations", () => {
  it("rejects foreign and protocol-relative share paths without a registry while preserving local query values", async () => {
    const f = await fixture();
    try {
      const issued = await f.auth.inviteOrganizationMember(
        { email: "local-invite@example.test", role: "member" },
        f.ownerContext("radar")
      );
      if (issued.isErr()) throw issued.error;
      const direct = new AuthService(
        f.built.modules.auth.repositories as never,
        { email: f.email },
        defaultAuthGrants,
        f.built.serverEvents,
        { web: "https://radar.example.test/" }
      );
      const context = { ...f.ownerContext("radar"), experience: undefined };
      for (const path of [
        "//unregistered.example/continue",
        "https://unregistered.example/continue",
        " //radar.example.test/continue",
      ]) {
        const result = await direct.createOrganizationInvitationLink(
          { id: issued.value.invitation.id, path },
          context
        );
        expect(result.isErr()).toBe(true);
      }
      const local = await direct.createOrganizationInvitationLink(
        { id: issued.value.invitation.id, path: "/continue?label=~&plus=%2B" },
        context
      );
      if (local.isErr()) throw local.error;
      const url = new URL(local.value.url);
      expect(url.origin).toBe("https://radar.example.test");
      expect(url.searchParams.get("label")).toBe("~");
      expect(url.searchParams.get("plus")).toBe("+");
    } finally {
      await f.close();
    }
  });
});
