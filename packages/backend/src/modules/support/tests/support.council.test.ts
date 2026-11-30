import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { createServiceActor } from "../../../base/base.actor";
import { prepareExperienceTables } from "../../../test/experience.fixtures";
import { createTestPool } from "../../../test/postgresql";
import { users } from "../../auth/auth.db";
import { taggings, tags } from "../../tag/tag.db";
import * as tables from "../support.db";
import { SupportRepository } from "../support.repository";
import { SupportService } from "../support.service";
import type { SupportConfig } from "../support.types";

const ctx = (userId = "user", userRole = "user") => ({
  actor: createServiceActor({ userId, userRole }),
});
const staff = ctx("staff", "admin");
const budget = {
  monthlyCalls: 200,
  dailyUserCalls: 200,
  maxInputCharacters: 20000,
  maxOutputCharacters: 20000,
  concurrency: 1,
  attempts: 1,
  timeoutMs: 5000,
};
async function fixture(config: SupportConfig = {}) {
  const pool = createTestPool();
  const schema = { users, tags, taggings, ...tables };
  await prepareExperienceTables(pool, schema);
  const orm = drizzle(pool, { schema });
  await orm.insert(users).values([
    { id: "user", name: "User", email: "user@local.test", emailVerified: true, locale: "pl" },
    { id: "other", name: "Other", email: "other@local.test", emailVerified: true },
    { id: "staff", name: "Staff", email: "staff@local.test", emailVerified: true, role: "admin" },
    {
      id: "staff2",
      name: "Staff 2",
      email: "staff2@local.test",
      emailVerified: true,
      role: "admin",
    },
  ]);
  const repository = new SupportRepository({ orm, schema });
  const makeService = (next = config) =>
    new SupportService({ support: repository }, {}, undefined, { locales: ["en", "pl"], ...next });
  return { pool, orm, support: makeService(), makeService };
}
async function settings(support: SupportService, translation = false, ai = false, caps = budget) {
  const saved = await support.saveSettings(
    {
      expectedVersion: 0,
      nativeLocales: ["en", "pl"],
      fallbackLocale: "en",
      translation: { enabled: translation, ...(translation ? { budget: caps } : {}) },
      ai: { enabled: ai, ...(ai ? { budget: caps } : {}) },
    },
    staff
  );
  if (saved.isErr()) throw saved.error;
}
async function create(support: SupportService, clientId: string) {
  const result = await support.createCase(
    { clientId, subject: "Password", body: "Reset password", uiLocale: "pl" },
    ctx()
  );
  if (result.isErr()) throw result.error;
  return result.value;
}
async function stage(support: SupportService) {
  const text = "Reset password in Settings";
  const result = await support.stageDocumentation(
    {
      manifest: {
        schemaVersion: 1,
        version: "docs-v1",
        applicationVersion: "v1",
        generatedAt: new Date().toISOString(),
        entries: [
          {
            id: "password",
            locale: "pl",
            experience: "default",
            url: "https://old.help.local/password",
            title: "Reset password",
            text,
            sha256: createHash("sha256").update(text).digest("hex"),
          },
        ],
      },
    },
    staff
  );
  if (result.isErr()) throw result.error;
  const indexed = await support.processDocumentation();
  if (indexed.isErr()) throw indexed.error;
}

it.each(["retention", "purge", "daily retention"])(
  "does not refund monthly provider consumption after %s",
  async (cleanup) => {
    let calls = 0;
    const { pool, orm, support } = await fixture({
      retentionDays: 1,
      translation: {
        id: "quota",
        languages: ["en", "pl"],
        translate: async () => {
          calls++;
          return { text: "Odpowiedź" };
        },
      },
    });
    try {
      await settings(support, true, false, {
        ...budget,
        ...(cleanup === "daily retention" ? { dailyUserCalls: 1 } : { monthlyCalls: 1 }),
      });
      const first = await create(support, "first");
      const reply = await support.sendMessage(
        { id: first.id, clientId: "reply", body: "Answer" },
        staff
      );
      if (reply.isErr()) throw reply.error;
      await support.processWork();
      expect(calls).toBe(1);
      if (cleanup !== "purge") {
        await orm
          .update(tables.supportCases)
          .set({ status: "resolved", resolvedAt: new Date(Date.now() - 2 * 86400000) })
          .where(eq(tables.supportCases.id, first.id));
        const result = await support.cleanupRetention();
        if (result.isErr()) throw result.error;
      } else {
        const result = await support.purgeUserData("user");
        if (result.isErr()) throw result.error;
        await orm.delete(users).where(eq(users.id, "user"));
      }
      const next = await support.createCase(
        { clientId: "next", subject: "Next", body: "Question", uiLocale: "pl" },
        ctx(cleanup === "daily retention" ? "user" : "other")
      );
      if (next.isErr()) throw next.error;
      await support.sendMessage({ id: next.value.id, clientId: "reply", body: "Answer" }, staff);
      await support.processWork();
      expect(calls).toBe(1);
      const view = await support.getCase(
        { id: next.value.id },
        ctx(cleanup === "daily retention" ? "user" : "other")
      );
      if (view.isErr()) throw view.error;
      expect(view.value.messages).toHaveLength(1);
    } finally {
      await pool.end();
    }
  }
);

it("translates an admin opening message into the recipient's saved locale", async () => {
  const targets: string[] = [];
  const { pool, support } = await fixture({
    translation: {
      id: "opening",
      languages: ["en", "pl"],
      translate: async ({ targetLocale }) => {
        targets.push(targetLocale);
        return { text: "Witaj" };
      },
    },
  });
  try {
    await settings(support, true);
    const result = await support.createCase(
      { userId: "user", clientId: "contact", subject: "Welcome", body: "Hello", uiLocale: "en" },
      staff
    );
    if (result.isErr()) throw result.error;
    expect(result.value.uiLocale).toBe("pl");
    const before = await support.getCase({ id: result.value.id }, ctx());
    if (before.isErr()) throw before.error;
    expect(before.value.messages).toHaveLength(0);
    await support.processWork();
    expect(targets).toEqual(["pl"]);
    const after = await support.getCase({ id: result.value.id }, ctx());
    if (after.isErr()) throw after.error;
    expect(after.value.messages[0].publishedBody).toBe("Witaj");
    expect(after.value.case.handling).toBe("human");
  } finally {
    await pool.end();
  }
});

it("lets newer detection jobs progress past more than a full page of blocked replies", async () => {
  let detections = 0;
  let translations = 0;
  const { pool, orm, support } = await fixture({
    translation: {
      id: "queue",
      languages: ["en", "pl"],
      detect: async () => {
        detections++;
        return { locale: "pl" };
      },
      translate: async () => {
        translations++;
        return { text: "Odpowiedź" };
      },
    },
  });
  try {
    // No detection is queued until the reply backlog has been created.
    const cases = [];
    for (let i = 0; i < 21; i++) cases.push(await create(support, `case-${i}`));
    await settings(support, true);
    for (const row of cases)
      await support.sendMessage({ id: row.id, clientId: "reply", body: "Answer" }, staff);
    for (const row of cases)
      await support.sendMessage({ id: row.id, clientId: "followup", body: "Pytanie" }, ctx());
    for (let i = 0; i < 100; i++) {
      const result = await support.processWork();
      if (result.isErr()) throw result.error;
      // Advance durable deadlines without wall-clock sleeps.
      if (detections === 21)
        await orm.update(tables.supportWork).set({ nextAt: new Date(Date.now() - 1000) });
      if (detections === 21 && translations === 21) break;
    }
    expect(detections).toBe(21);
    expect(translations).toBe(21);
  } finally {
    await pool.end();
  }
}, 20000);

it("never sends revoked documentation origins to the assistant, even after a failed refresh", async () => {
  let calls = 0;
  const assistant = {
    id: "docs",
    answer: async () => {
      calls++;
      return { supported: true, text: "Answer", citations: ["https://old.help.local/password"] };
    },
  };
  const { pool, support, makeService } = await fixture({
    documentation: { applicationVersion: "v1", allowedOrigins: ["https://old.help.local"] },
    assistant,
  });
  try {
    await settings(support, false, true);
    await stage(support);
    await create(support, "positive-control");
    await support.processWork();
    expect(calls).toBe(1);
    const restricted = makeService({
      documentation: {
        applicationVersion: "v1",
        allowedOrigins: ["https://new.help.local"],
        manifestPath: "/nonexistent/support-manifest.json",
      },
      assistant,
    });
    await restricted.processDocumentation();
    const row = await create(restricted, "revoked");
    await restricted.processWork();
    expect(calls).toBe(1);
    const view = await restricted.getCase({ id: row.id }, ctx());
    if (view.isErr()) throw view.error;
    expect(view.value.case.handling).toBe("human");
  } finally {
    await pool.end();
  }
});

it("hands off when the queued AI question is redacted", async () => {
  const { pool, support } = await fixture({
    documentation: { applicationVersion: "v1", allowedOrigins: ["https://old.help.local"] },
    assistant: {
      id: "redaction",
      answer: async () => {
        throw new Error("Must not use redacted question");
      },
    },
  });
  try {
    await settings(support, false, true);
    await stage(support);
    const row = await create(support, "redacted");
    const before = await support.getCase({ id: row.id }, ctx());
    if (before.isErr()) throw before.error;
    const redacted = await support.redactMessage(
      { id: row.id, messageId: before.value.messages[0].id, reason: "Private" },
      staff
    );
    if (redacted.isErr()) throw redacted.error;
    await support.processWork();
    const after = await support.getCase({ id: row.id }, ctx());
    if (after.isErr()) throw after.error;
    expect(after.value.case.handling).toBe("human");
    expect(after.value.messages).toHaveLength(1);
  } finally {
    await pool.end();
  }
});

it("hands off a redacted follow-up even when an older question remains", async () => {
  let calls = 0;
  const { pool, support } = await fixture({
    documentation: { applicationVersion: "v1", allowedOrigins: ["https://old.help.local"] },
    assistant: {
      id: "followup",
      answer: async () => {
        calls++;
        return { supported: true, text: "Answer", citations: ["https://old.help.local/password"] };
      },
    },
  });
  try {
    await settings(support, false, true);
    await stage(support);
    const row = await create(support, "answered");
    await support.processWork();
    expect(calls).toBe(1);
    const followup = await support.sendMessage(
      { id: row.id, clientId: "followup", body: "Reset password again" },
      ctx()
    );
    if (followup.isErr()) throw followup.error;
    const redacted = await support.redactMessage(
      { id: row.id, messageId: followup.value.id, reason: "Private followup" },
      staff
    );
    if (redacted.isErr()) throw redacted.error;
    await support.processWork();
    const view = await support.getCase({ id: row.id }, ctx());
    if (view.isErr()) throw view.error;
    expect(calls).toBe(1);
    expect(view.value.case.handling).toBe("human");
  } finally {
    await pool.end();
  }
});

it("preserves another requester's transcript and resolution cycles when a staff account is purged", async () => {
  const { pool, orm, support } = await fixture();
  try {
    const saved = await support.saveSettings(
      {
        expectedVersion: 0,
        nativeLocales: ["en", "pl"],
        fallbackLocale: "en",
        translation: { enabled: false },
        ai: { enabled: false },
        csatEnabled: true,
      },
      staff
    );
    if (saved.isErr()) throw saved.error;
    const created = await support.createCase(
      {
        userId: "user",
        clientId: "staff-contact",
        subject: "Customer help",
        body: "Welcome",
        uiLocale: "pl",
      },
      staff
    );
    if (created.isErr()) throw created.error;
    const id = created.value.id;
    await support.sendMessage({ id, clientId: "question", body: "Question" }, ctx());
    await support.sendMessage({ id, clientId: "reply", body: "First answer" }, staff);
    let view = await support.getCase({ id }, staff);
    if (view.isErr()) throw view.error;
    await support.updateCase(
      { id, expectedVersion: view.value.case.version, status: "resolved" },
      staff
    );
    await support.sendMessage({ id, clientId: "reopen", body: "Another question" }, ctx());
    await support.sendMessage(
      { id, clientId: "reply2", body: "Second answer" },
      ctx("staff2", "admin")
    );
    view = await support.getCase({ id }, staff);
    if (view.isErr()) throw view.error;
    await support.updateCase(
      { id, expectedVersion: view.value.case.version, status: "resolved" },
      ctx("staff2", "admin")
    );
    const beforePurge = await support.sync({ id }, ctx());
    if (beforePurge.isErr()) throw beforePurge.error;
    const purged = await support.purgeUserData("staff");
    if (purged.isErr()) throw purged.error;
    await orm.delete(users).where(eq(users.id, "staff"));
    const retained = await support.getCase({ id }, ctx());
    if (retained.isErr()) throw retained.error;
    const recovered = await support.sync({ id, cursor: beforePurge.value.cursor }, ctx());
    if (recovered.isErr()) throw recovered.error;
    expect(
      recovered.value.messages.find((message) => message.body === "First answer")?.authorUserId
    ).toBeNull();
    expect(retained.value.case.subject).toBe("Customer help");
    expect(retained.value.messages.map((message) => message.body)).toContain("First answer");
    expect(retained.value.feedback.eligible).toBe(true);
    expect(retained.value.case.cycle).toBe(2);
    const events = await orm
      .select()
      .from(tables.supportEvents)
      .where(eq(tables.supportEvents.caseId, id));
    expect(
      events.filter((event) => event.type === "case.updated" && event.data.status === "resolved")
    ).toHaveLength(2);
    expect(JSON.stringify(events)).not.toContain('"staff"');
  } finally {
    await pool.end();
  }
});

it("suppresses in-flight output and hands off after the active documentation origin is revoked", async () => {
  let entered = () => {};
  let release = () => {};
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const assistant = {
    id: "gated-docs",
    answer: async () => {
      entered();
      await gate;
      return {
        supported: true,
        text: "Old source answer",
        citations: ["https://old.help.local/password"],
      };
    },
  };
  const { pool, support, makeService } = await fixture({
    documentation: { applicationVersion: "v1", allowedOrigins: ["https://old.help.local"] },
    assistant,
  });
  try {
    await settings(support, false, true);
    await stage(support);
    const row = await create(support, "in-flight-docs");
    const running = support.processWork();
    await started;
    const restricted = makeService({
      documentation: { applicationVersion: "v1", allowedOrigins: ["https://new.help.local"] },
      assistant,
    });
    const refreshed = await restricted.processDocumentation();
    if (refreshed.isErr()) throw refreshed.error;
    release();
    const completed = await running;
    if (completed.isErr()) throw completed.error;
    const view = await support.getCase({ id: row.id }, ctx());
    if (view.isErr()) throw view.error;
    expect(view.value.messages).toHaveLength(1);
    expect(view.value.case.handling).toBe("human");
  } finally {
    release();
    await pool.end();
  }
});
