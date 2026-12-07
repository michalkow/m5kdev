import { createHash } from "node:crypto";
import type { supportManifestSchema } from "@m5kdev/commons/modules/support/support.schema";
import { drizzle } from "drizzle-orm/node-postgres";
import type { z } from "zod";
import { createServiceActor } from "../../../base/base.actor";
import { prepareExperienceTables } from "../../../test/experience.fixtures";
import { createTestPool } from "../../../test/postgresql";
import { users } from "../../auth/auth.db";
import { taggings, tags } from "../../tag/tag.db";
import * as tables from "../support.db";
import { SupportRepository } from "../support.repository";
import { SupportService } from "../support.service";

it("retries a failed index only when an administrator restages that release", async () => {
  const pool = createTestPool();
  const schema = { users, tags, taggings, ...tables };
  await prepareExperienceTables(pool, schema);
  const orm = drizzle(pool, { schema });
  const staff = { actor: createServiceActor({ userId: "staff", userRole: "admin" }) };
  let unavailable = true;
  const index = jest.fn(async () => {
    if (unavailable) throw new Error("Synthetic embedding interruption");
  });
  const support = new SupportService(
    { support: new SupportRepository({ orm, schema }) },
    {},
    undefined,
    {
      documentation: {
        applicationVersion: "release",
        allowedOrigins: ["https://help.local"],
        search: { index, search: async () => [] },
      },
    }
  );
  const text = "Dodaj pracownika.";
  const manifest: z.infer<typeof supportManifestSchema> = {
    schemaVersion: 1,
    version: "docs",
    applicationVersion: "release",
    generatedAt: new Date().toISOString(),
    entries: [
      {
        id: "team",
        title: "Zespół",
        text,
        locale: "pl",
        experience: "default",
        url: "https://help.local/team",
        sha256: createHash("sha256").update(text).digest("hex"),
      },
    ],
  };
  try {
    await orm
      .insert(users)
      .values({
        id: "staff",
        name: "Staff",
        email: "staff@fixture.test",
        emailVerified: true,
        role: "admin",
      });
    (await support.stageDocumentation({ manifest }, staff))._unsafeUnwrap();
    (await support.processDocumentation())._unsafeUnwrap();
    expect((await support.getDocumentation({}, staff))._unsafeUnwrap()[0]).toMatchObject({
      state: "failed",
      error: "semantic-index-unavailable",
    });
    unavailable = false;
    (await support.processDocumentation())._unsafeUnwrap();
    expect(index).toHaveBeenCalledTimes(1);
    expect((await support.stageDocumentation({ manifest }, staff))._unsafeUnwrap()[0].state).toBe(
      "pending"
    );
    (await support.processDocumentation())._unsafeUnwrap();
    expect(index).toHaveBeenCalledTimes(2);
    expect((await support.getDocumentation({}, staff))._unsafeUnwrap()[0].state).toBe("active");
    (await support.withdrawDocumentation({ version: "docs" }, staff))._unsafeUnwrap();
    expect((await support.stageDocumentation({ manifest }, staff))._unsafeUnwrap()[0].state).toBe(
      "withdrawn"
    );
  } finally {
    await pool.end();
  }
});
