import { drizzle } from "drizzle-orm/node-postgres";
import { prepareExperienceTables } from "../../../test/experience.fixtures";
import { createTestPool } from "../../../test/postgresql";
import * as schema from "../auth.db";
import { AuthOrganizationRepository, AuthUserRepository } from "../auth.repository";

it("renames only a live Membership in the requested Organization and its attached User", async () => {
  const client = createTestPool();
  try {
    await prepareExperienceTables(client, schema);
    const orm = drizzle(client, { schema });
    const organizations = new AuthOrganizationRepository({
      orm,
      schema,
      table: schema.organizations,
    });
    const users = new AuthUserRepository({ orm, schema, table: schema.users });
    const user = { id: "user", email: "pat@example.test", name: "Pat", emailVerified: true };
    await orm.insert(schema.users).values(user);
    await orm.insert(schema.organizations).values([
      { id: "org", name: "First", slug: "first" },
      { id: "other", name: "Second", slug: "second" },
    ]);
    const member = {
      id: "seat",
      userId: user.id,
      organizationId: "org",
      role: "member",
      name: user.name,
    };
    await orm.insert(schema.members).values(member);
    const rename = (organizationId: string, name: string) =>
      organizations.updateOrganizationMemberName({ organizationId, memberId: member.id, name });
    const readNames = async () => {
      const attached = await organizations.findAttachedMemberByUserId(member);
      const account = await users.findById(user.id);
      if (attached.isErr()) throw attached.error;
      if (account.isErr()) throw account.error;
      return [attached.value?.name, account.value?.name];
    };

    const wrongOrg = await rename("other", "Wrong");
    expect(wrongOrg.isErr() && wrongOrg.error.code).toBe("NOT_FOUND");
    expect(await readNames()).toEqual(["Pat", "Pat"]);

    const renamed = await rename("org", "Alex");
    expect(renamed.isOk() && renamed.value.name).toBe("Alex");
    expect(await readNames()).toEqual(["Alex", "Alex"]);

    const removed = await organizations.removeOrganizationMember({
      organizationId: "org",
      memberId: member.id,
    });
    expect(removed.isOk() && removed.value.id).toBe(member.id);
    const left = await rename("org", "Late");
    expect(left.isErr() && left.error.code).toBe("NOT_FOUND");
    expect(await readNames()).toEqual(["Alex", "Alex"]);
  } finally {
    await client.end();
  }
});
