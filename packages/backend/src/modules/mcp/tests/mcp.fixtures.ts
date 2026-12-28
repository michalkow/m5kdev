import { drizzle } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import { prepareExperienceTables } from "../../../test/experience.fixtures";
import * as authTables from "../../auth/auth.db";
import { AuthOrganizationRepository, AuthUserRepository } from "../../auth/auth.repository";
import { mcpAllowlistEntries } from "../mcp.db";
import { McpRepository } from "../mcp.repository";
import { McpService } from "../mcp.service";

export const MCP_USER_ID = "user-1";
export const MCP_USER_ROLE = "user";
export const MCP_ORG_A = "org-a";
export const MCP_ORG_B = "org-b";
export const MCP_ORG_C = "org-c";
export const MCP_MEMBER_A = "member-a";
export const MCP_MEMBER_B = "member-b";
export const MCP_CLIENT_CURSOR = "oauth-cursor";
export const MCP_CLIENT_CLAUDE = "oauth-claude";

export const mcpTestSchema = {
  ...authTables,
  mcpAllowlistEntries,
};

export async function createMcpTables(client: Pool): Promise<void> {
  const namespace = await prepareExperienceTables(client, {
    users: authTables.users,
    organizations: authTables.organizations,
    members: authTables.members,
    invitations: authTables.invitations,
    mcpAllowlistEntries,
  });
  await client.query(`
    ALTER TABLE "${namespace}".members
      ADD FOREIGN KEY (organization_id) REFERENCES "${namespace}".organizations(id),
      ADD FOREIGN KEY (user_id) REFERENCES "${namespace}".users(id);
    ALTER TABLE "${namespace}".mcp_allowlist_entries
      ADD FOREIGN KEY (user_id) REFERENCES "${namespace}".users(id),
      ADD FOREIGN KEY (organization_id) REFERENCES "${namespace}".organizations(id),
      ADD UNIQUE (oauth_client_id, user_id, organization_id);
  `);
}

export async function seedMcpFixture(client: Pool): Promise<void> {
  const orm = drizzle(client, { schema: mcpTestSchema });
  await orm.insert(authTables.users).values({
    id: MCP_USER_ID,
    name: "Ada",
    email: "ada@example.com",
    emailVerified: true,
    role: MCP_USER_ROLE,
  });
  await orm.insert(authTables.users).values({
    id: "admin-1",
    name: "Root",
    email: "root@example.com",
    emailVerified: true,
    role: "admin",
  });
  await orm.insert(authTables.organizations).values([
    { id: MCP_ORG_A, name: "Acme", slug: "acme" },
    { id: MCP_ORG_B, name: "Beta", slug: "beta" },
    { id: MCP_ORG_C, name: "Closed", slug: "closed" },
  ]);
  await orm.insert(authTables.members).values([
    {
      id: MCP_MEMBER_A,
      organizationId: MCP_ORG_A,
      userId: MCP_USER_ID,
      name: "Ada",
      role: "owner",
    },
    {
      id: MCP_MEMBER_B,
      organizationId: MCP_ORG_B,
      userId: MCP_USER_ID,
      name: "Ada",
      role: "member",
    },
    {
      id: "member-invited",
      organizationId: MCP_ORG_C,
      userId: null,
      name: "Invited",
      email: "invitee@example.com",
      role: "member",
    },
    {
      id: "member-deleted",
      organizationId: MCP_ORG_C,
      userId: MCP_USER_ID,
      name: "Ada",
      role: "member",
      deletedAt: new Date("2020-01-01T00:00:00.000Z"),
    },
    {
      id: "member-admin-a",
      organizationId: MCP_ORG_A,
      userId: "admin-1",
      name: "Root",
      role: "owner",
    },
  ]);
}

export function createMcpService(client: Pool): {
  mcp: McpService;
  organizations: AuthOrganizationRepository;
} {
  const orm = drizzle(client, { schema: mcpTestSchema });
  const mcpRepository = new McpRepository({
    orm,
    schema: { mcpAllowlistEntries },
    table: mcpAllowlistEntries,
  });
  const organizationRepository = new AuthOrganizationRepository({
    orm,
    schema: authTables,
    table: authTables.organizations,
  });
  const userRepository = new AuthUserRepository({
    orm,
    schema: authTables,
    table: authTables.users,
  });
  return {
    mcp: new McpService(mcpRepository, organizationRepository, userRepository),
    organizations: organizationRepository,
  };
}

export { createTestPool as createMcpTestPool } from "../../../test/postgresql";
