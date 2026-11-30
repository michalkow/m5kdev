import { drizzle } from "drizzle-orm/node-postgres";
import { createServiceActor } from "../../../base/base.actor";
import { prepareExperienceTables } from "../../../test/experience.fixtures";
import { createTestPool } from "../../../test/postgresql";
import { users } from "../../auth/auth.db";
import { taggings, tags } from "../../tag/tag.db";
import * as tables from "../support.db";
import { SupportRepository } from "../support.repository";
import { SupportService } from "../support.service";

const ctx = (userId: string, userRole = "user") => ({
  actor: createServiceActor({ userId, userRole }),
});
it("retains each message's client source across history, sync and retries without changing its authenticated author", async () => {
  const pool = createTestPool();
  const schema = { users, tags, taggings, ...tables };
  await prepareExperienceTables(pool, schema);
  const orm = drizzle(pool, { schema });
  await orm.insert(users).values([
    { id: "user", name: "User", email: "user@local.test", emailVerified: true },
    { id: "staff", name: "Staff", email: "staff@local.test", emailVerified: true, role: "admin" },
  ]);
  const support = new SupportService({ support: new SupportRepository({ orm, schema }) }, {});
  try {
    const opening = {
      clientId: "source-case",
      body: "From mobile",
      source: "react-native",
    };
    const created = await support.createCase(opening, ctx("user"));
    if (created.isErr()) throw created.error;
    const before = await support.getCase({ id: created.value.id }, ctx("user"));
    if (before.isErr()) throw before.error;
    expect(before.value.messages[0].source).toBe("react-native");
    const retry = await support.createCase(opening, ctx("user"));
    if (retry.isErr()) throw retry.error;
    expect(retry.value.id).toBe(created.value.id);
    const changedOpening = await support.createCase({ ...opening, source: "web" }, ctx("user"));
    expect(changedOpening.isErr() && changedOpening.error.code).toBe("CONFLICT");
    const listed = await support.listCases({}, ctx("staff", "admin"));
    if (listed.isErr()) throw listed.error;
    expect(listed.value.items[0]).toMatchObject({
      subject: "",
      requesterName: "User",
      preview: "From mobile",
    });
    const privateNote = await support.sendMessage(
      {
        id: created.value.id,
        clientId: "private-preview",
        visibility: "internal",
        body: "Staff eyes only",
      },
      ctx("staff", "admin")
    );
    if (privateNote.isErr()) throw privateNote.error;
    const historyList = await support.listCases({}, ctx("user"));
    if (historyList.isErr()) throw historyList.error;
    expect(historyList.value.items[0].preview).toBe("From mobile");
    const command = {
      id: created.value.id,
      clientId: "source-message",
      body: "From another device",
      source: "web",
    };
    const sent = await support.sendMessage(command, ctx("user"));
    if (sent.isErr()) throw sent.error;
    expect(sent.value.source).toBe("web");
    const retried = await support.sendMessage(command, ctx("user"));
    if (retried.isErr()) throw retried.error;
    expect(retried.value.id).toBe(sent.value.id);
    const collision = await support.sendMessage({ ...command, source: "ios" }, ctx("user"));
    expect(collision.isErr() && collision.error.code).toBe("CONFLICT");
    const legacy = await support.sendMessage(
      { id: created.value.id, clientId: "legacy", body: "No source" },
      ctx("user")
    );
    if (legacy.isErr()) throw legacy.error;
    expect(legacy.value.source).toBe("unknown");
    const selfReported = await support.sendMessage(
      { id: created.value.id, clientId: "claimed", body: "A user message", source: "ai" },
      ctx("user")
    );
    if (selfReported.isErr()) throw selfReported.error;
    expect(selfReported.value.authorKind).toBe("user");
    expect(selfReported.value.authorUserId).toBe("user");
    const changes = await support.sync(
      { id: created.value.id, cursor: before.value.cursor },
      ctx("user")
    );
    if (changes.isErr()) throw changes.error;
    expect(changes.value.messages.map((message) => message.source)).toEqual([
      "web",
      "unknown",
      "ai",
    ]);
    const invalid = await support.sendMessage(
      { id: created.value.id, clientId: "oversized", body: "Question", source: "x".repeat(65) },
      ctx("user")
    );
    expect(invalid.isErr() && invalid.error.code).toBe("BAD_REQUEST");
    const redacted = await support.redactMessage(
      { id: created.value.id, messageId: sent.value.id, reason: "Remove metadata too" },
      ctx("staff", "admin")
    );
    if (redacted.isErr()) throw redacted.error;
    const after = await support.getCase({ id: created.value.id }, ctx("user"));
    if (after.isErr()) throw after.error;
    expect(after.value.messages.find((message) => message.id === sent.value.id)?.source).toBe(
      "unknown"
    );
    const staffReply = await support.sendMessage(
      {
        id: created.value.id,
        clientId: "staff-source",
        body: "Retained reply",
        source: "staff-client",
      },
      ctx("staff", "admin")
    );
    if (staffReply.isErr()) throw staffReply.error;
    const purged = await support.purgeUserData("staff");
    if (purged.isErr()) throw purged.error;
    const retained = await support.getCase({ id: created.value.id }, ctx("user"));
    if (retained.isErr()) throw retained.error;
    expect(
      retained.value.messages.find((message) => message.id === staffReply.value.id)
    ).toMatchObject({ body: "Retained reply", source: "unknown", authorUserId: null });
  } finally {
    await pool.end();
  }
});
