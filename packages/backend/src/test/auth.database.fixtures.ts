import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import * as schema from "../modules/auth/auth.db";
import { defaultAuthGrants } from "../modules/auth/auth.grants";
import { oauthAccessTokens, oauthRefreshTokens } from "../modules/auth/auth.oauth.db";
import {
  AuthAccountClaimRepository,
  AuthInvitationRepository,
  AuthOrganizationRepository,
  AuthUserRepository,
  AuthWaitlistRepository,
} from "../modules/auth/auth.repository";
import { AuthService } from "../modules/auth/auth.service";
import type { EmailService } from "../modules/email/email.service";
import { createFakeBus } from "./auth.fixtures";
import { prepareExperienceTables } from "./experience.fixtures";
import { createTestPool } from "./postgresql";

async function authDatabase(pool: Pool) {
  await prepareExperienceTables(pool, { ...schema, oauthAccessTokens, oauthRefreshTokens });
  const orm = drizzle(pool, { schema });
  const db = { orm, schema };
  const organization = new AuthOrganizationRepository({ ...db, table: schema.organizations });
  const user = new AuthUserRepository({ ...db, table: schema.users });
  const invitation = new AuthInvitationRepository({ ...db, table: schema.invitations });
  const auth = new AuthService(
    {
      organization,
      user,
      invitation,
      accountClaim: new AuthAccountClaimRepository({ ...db, table: schema.accountClaims }),
      waitlist: new AuthWaitlistRepository({ ...db, table: schema.waitlist }),
    },
    { email: {} as EmailService },
    defaultAuthGrants,
    createFakeBus()
  );

  async function seedOrganization() {
    await orm.insert(schema.users).values([
      { id: "user-1", name: "Pat", email: "pat@example.com", role: "user", emailVerified: true },
      {
        id: "user-2",
        name: "Alex",
        email: "active@example.com",
        role: "user",
        emailVerified: true,
      },
    ]);
    await orm.insert(schema.organizations).values({ id: "org-1", name: "Acme", slug: "acme" });
    await orm.insert(schema.members).values({
      id: "member-owner",
      organizationId: "org-1",
      userId: "user-1",
      role: "owner",
      name: "Pat",
      email: "pat@example.com",
    });
  }
  return { auth, orm, schema, organization, user, invitation, seedOrganization };
}

export async function withAuthDatabase(
  run: (fixture: Awaited<ReturnType<typeof authDatabase>>) => Promise<void>
) {
  const pool = createTestPool();
  try {
    await run(await authDatabase(pool));
  } finally {
    await pool.end();
  }
}
