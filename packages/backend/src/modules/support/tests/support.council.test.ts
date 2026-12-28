import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { createServiceActor } from "../../../base/base.actor";
import type { ResourceGrant } from "../../../base/base.grants";
import { prepareExperienceTables } from "../../../test/experience.fixtures";
import { createTestPool } from "../../../test/postgresql";
import { AIAllowanceExceededError } from "../../ai/ai.allowances";
import { users } from "../../auth/auth.db";
import { taggings, tags } from "../../tag/tag.db";
import * as tables from "../support.db";
import { defaultSupportGrants } from "../support.grants";
import { SupportRepository } from "../support.repository";
import { SupportService } from "../support.service";
import type { SupportAssistantProvider, SupportConfig } from "../support.types";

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
  return { pool, orm, repository, support: makeService(), makeService };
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
      (await support.processWork())._unsafeUnwrap();
      expect(calls).toBe(1);
      if (cleanup !== "purge") {
        await orm
          .update(tables.supportCases)
          .set({ status: "resolved", resolvedAt: new Date(Date.now() - 2 * 86400000) })
          .where(eq(tables.supportCases.id, first.id));
        expect((await support.cleanupRetention())._unsafeUnwrap()).toBe(1);
      } else {
        const result = await support.purgeUserData("user");
        if (result.isErr()) throw result.error;
        await orm.delete(users).where(eq(users.id, "user"));
      }
      expect(
        await orm.select().from(tables.supportCases).where(eq(tables.supportCases.id, first.id))
      ).toEqual([]);
      const next = await support.createCase(
        { clientId: "next", subject: "Next", body: "Question", uiLocale: "pl" },
        ctx(cleanup === "daily retention" ? "user" : "other")
      );
      if (next.isErr()) throw next.error;
      const second = (
        await support.sendMessage({ id: next.value.id, clientId: "reply", body: "Answer" }, staff)
      )._unsafeUnwrap();
      (await support.processWork())._unsafeUnwrap();
      const work = await orm
        .select()
        .from(tables.supportWork)
        .where(eq(tables.supportWork.messageId, second.id));
      expect(work).toEqual([
        expect.objectContaining({ purpose: "outbound", state: "failed", error: "usage-limit" }),
      ]);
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
    answer: async ({ documentation }: Parameters<SupportAssistantProvider["answer"]>[0]) => {
      await documentation.search("Reset password");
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
  let calls = 0;
  const { pool, support } = await fixture({
    documentation: { applicationVersion: "v1", allowedOrigins: ["https://old.help.local"] },
    assistant: {
      id: "redaction",
      answer: async ({ documentation }: Parameters<SupportAssistantProvider["answer"]>[0]) => {
        calls++;
        await documentation.search("Reset password");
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
    (await support.processWork())._unsafeUnwrap();
    expect(calls).toBe(0);
    const after = await support.getCase({ id: row.id }, ctx());
    if (after.isErr()) throw after.error;
    expect(after.value.case.handling).toBe("human");
    expect(after.value.messages).toHaveLength(2);
    expect(after.value.messages[1].authorKind).toBe("system");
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
      answer: async ({ documentation }: Parameters<SupportAssistantProvider["answer"]>[0]) => {
        await documentation.search("Reset password");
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
    answer: async ({ documentation }: Parameters<SupportAssistantProvider["answer"]>[0]) => {
      await documentation.search("Reset password");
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
    expect(view.value.messages).toHaveLength(2);
    expect(view.value.messages[1].authorKind).toBe("system");
    expect(view.value.case.handling).toBe("human");
  } finally {
    release();
    await pool.end();
  }
});

it("retains a Case reopened after retention selection while deleting still-expired history", async () => {
  const { pool, orm, repository, support } = await fixture({ retentionDays: 1 });
  let selected = () => {};
  let release = () => {};
  const scanned = new Promise<void>((resolve) => {
    selected = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const expiredCases = repository.expiredCases.bind(repository);
  try {
    const reopened = await create(support, "reopen-race");
    const expired = await create(support, "still-expired");
    for (const row of [reopened, expired]) {
      const resolved = await support.updateCase(
        { id: row.id, expectedVersion: row.version, status: "resolved" },
        staff
      );
      if (resolved.isErr()) throw resolved.error;
      await orm
        .update(tables.supportCases)
        .set({ resolvedAt: new Date(Date.now() - 2 * 86400000) })
        .where(eq(tables.supportCases.id, row.id));
    }
    const selectionGate = jest
      .spyOn(repository, "expiredCases")
      .mockImplementation(async (before) => {
        const result = await expiredCases(before);
        selected();
        await gate;
        return result;
      });
    const cleanup = support.cleanupRetention();
    await scanned;
    const followup = await support.sendMessage(
      { id: reopened.id, clientId: "reopened", body: "Still need help" },
      ctx()
    );
    if (followup.isErr()) throw followup.error;
    release();
    const completed = await cleanup;
    selectionGate.mockRestore();
    if (completed.isErr()) throw completed.error;
    expect(completed.value).toBe(1);
    const retained = await support.getCase({ id: reopened.id }, ctx());
    if (retained.isErr()) throw retained.error;
    expect(retained.value.case.status).toBe("open");
    expect(retained.value.case.cycle).toBe(2);
    expect(retained.value.messages.map((message) => message.body)).toEqual([
      "Reset password",
      "Still need help",
    ]);
    const missing = await support.getCase({ id: expired.id }, staff);
    expect(missing.isErr() && missing.error.code).toBe("NOT_FOUND");
  } finally {
    release();
    jest.restoreAllMocks();
    await pool.end();
  }
});

it.each(["queued", "in-flight", "same-locale"])(
  "blocks outbound publication after configured grants are revoked (%s)",
  async (phase) => {
    let calls = 0;
    let block = false;
    let entered = () => {};
    let release = () => {};
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const config: SupportConfig = {
      translation: {
        id: "grant-fence",
        languages: ["en", "pl"],
        translate: async () => {
          calls++;
          if (block) {
            entered();
            await gate;
          }
          return { text: "Odpowiedź" };
        },
      },
    };
    const { pool, repository, support } = await fixture(config);
    try {
      await settings(support, true);
      const row = await create(support, `grants-${phase}`);
      const positive = await support.sendMessage(
        { id: row.id, clientId: "allowed", body: "Allowed reply" },
        staff
      );
      if (positive.isErr()) throw positive.error;
      await support.processWork();
      const before = await support.getCase({ id: row.id }, ctx());
      if (before.isErr()) throw before.error;
      expect(before.value.messages.map((message) => message.id)).toContain(positive.value.id);
      expect(calls).toBe(1);
      const held = await support.sendMessage(
        { id: row.id, clientId: "revoked", body: "Revoked reply" },
        staff
      );
      if (held.isErr()) throw held.error;
      expect(held.value.publishedAt).toBeNull();
      if (phase === "in-flight") {
        block = true;
        const running = support.processWork();
        await started;
        support.grants = [];
        release();
        const completed = await running;
        if (completed.isErr()) throw completed.error;
      } else {
        if (phase === "same-locale") {
          const language = await support.setLanguage({ id: row.id, locale: "en" }, staff);
          if (language.isErr()) throw language.error;
        }
        const worker = new SupportService({ support: repository }, {}, [], config);
        const direct = await worker.sendMessage(
          { id: row.id, clientId: "direct-denied", body: "Denied" },
          staff
        );
        expect(direct.isErr() && direct.error.code).toBe("FORBIDDEN");
        const completed = await worker.processWork();
        if (completed.isErr()) throw completed.error;
      }
      const customer = new SupportService({ support: repository }, {}, undefined, config);
      const after = await customer.getCase({ id: row.id }, ctx());
      if (after.isErr()) throw after.error;
      expect(after.value.messages.map((message) => message.id)).not.toContain(held.value.id);
      expect(calls).toBe(phase === "in-flight" ? 2 : 1);
    } finally {
      release();
      await pool.end();
    }
  }
);

it("erases staff redaction reasons while preserving the retained Case's tombstone", async () => {
  const { pool, orm, support } = await fixture();
  const otherStaff = ctx("staff2", "admin");
  const secret = "passport 123, agent Smith";
  try {
    const row = await create(support, "redaction-actor-only");
    const before = await support.getCase({ id: row.id }, ctx());
    if (before.isErr()) throw before.error;
    const redacted = await support.redactMessage(
      { id: row.id, messageId: before.value.messages[0].id, reason: secret },
      staff
    );
    if (redacted.isErr()) throw redacted.error;
    const audited = await support.sync({ id: row.id }, otherStaff);
    if (audited.isErr()) throw audited.error;
    expect(JSON.stringify(audited.value.changes)).toContain(secret);
    const purged = await support.purgeUserData("staff");
    if (purged.isErr()) throw purged.error;
    await orm.delete(users).where(eq(users.id, "staff"));
    const retained = await support.sync({ id: row.id }, otherStaff);
    if (retained.isErr()) throw retained.error;
    expect(JSON.stringify(retained.value.changes)).not.toContain(secret);
    expect(retained.value.changes.some((change) => change.type === "message.redacted")).toBe(true);
    const notice = await support.sync({ id: row.id, cursor: audited.value.cursor }, otherStaff);
    if (notice.isErr()) throw notice.error;
    expect(notice.value.changes.some((change) => change.type === "case.identity-erased")).toBe(
      true
    );
    const customer = await support.getCase({ id: row.id }, ctx());
    if (customer.isErr()) throw customer.error;
    expect(customer.value.messages[0].body).toBe("");
    expect(customer.value.messages[0].redactedAt).not.toBeNull();
  } finally {
    await pool.end();
  }
});

it.each(["queued", "in-flight"])(
  "hands off pending AI answers when requester Support grants are revoked (%s)",
  async (phase) => {
    let calls = 0;
    let block = false;
    let entered = () => {};
    let release = () => {};
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const config: SupportConfig = {
      documentation: { applicationVersion: "v1", allowedOrigins: ["https://old.help.local"] },
      assistant: {
        id: "ai-grant-fence",
        answer: async ({ documentation }: Parameters<SupportAssistantProvider["answer"]>[0]) => {
          await documentation.search("Reset password");
          calls++;
          if (block) {
            entered();
            await gate;
          }
          return {
            supported: true,
            text: "Answer",
            citations: ["https://old.help.local/password"],
          };
        },
      },
    };
    const { pool, repository, support } = await fixture(config);
    try {
      await settings(support, false, true);
      await stage(support);
      const positive = await create(support, "ai-grants-positive");
      await support.processWork();
      const answered = await support.getCase({ id: positive.id }, ctx());
      if (answered.isErr()) throw answered.error;
      expect(answered.value.messages[1].authorKind).toBe("ai");
      expect(calls).toBe(1);
      const row = await create(support, `ai-grants-${phase}`);
      if (phase === "in-flight") {
        block = true;
        const running = support.processWork();
        await started;
        support.grants = [];
        release();
        const completed = await running;
        if (completed.isErr()) throw completed.error;
      } else {
        const worker = new SupportService({ support: repository }, {}, [], config);
        const completed = await worker.processWork();
        if (completed.isErr()) throw completed.error;
      }
      const reader = new SupportService({ support: repository }, {}, undefined, config);
      const after = await reader.getCase({ id: row.id }, ctx());
      if (after.isErr()) throw after.error;
      expect(after.value.messages).toHaveLength(1);
      expect(after.value.case.handling).toBe("human");
      expect(calls).toBe(phase === "in-flight" ? 2 : 1);
    } finally {
      release();
      await pool.end();
    }
  }
);

it.each(["retry", "send-original", "publish-preview"] as const)(
  "rejects held-message control when the author's write grant was revoked (%s)",
  async (action) => {
    const { pool, repository, support } = await fixture({
      translation: {
        id: "manual-grants",
        languages: ["en", "pl"],
        translate: async () => ({ text: "Odpowiedź" }),
      },
    });
    try {
      await settings(support, true);
      const row = await create(support, "manual-grants");
      const held = await support.sendMessage(
        { id: row.id, clientId: "preview", body: "Answer", preview: true },
        staff
      );
      if (held.isErr()) throw held.error;
      await support.processWork();
      const ready = await support.getCase({ id: row.id }, staff);
      if (ready.isErr()) throw ready.error;
      expect(ready.value.messages[1].translationState).toBe("ready");
      expect(ready.value.messages[1].publishedAt).toBeNull();
      support.grants = defaultSupportGrants.filter((grant) => grant.action !== "write");
      const denied = await support.controlMessage(
        { id: row.id, messageId: held.value.id, action },
        staff
      );
      expect(denied.isErr() && denied.error.code).toBe("FORBIDDEN");
      const reader = new SupportService({ support: repository }, {});
      const after = await reader.getCase({ id: row.id }, ctx());
      if (after.isErr()) throw after.error;
      expect(after.value.messages).toHaveLength(1);
    } finally {
      await pool.end();
    }
  }
);

it("keeps newer unanswered demand in both reports after an older translated reply publishes", async () => {
  const { pool, support } = await fixture({
    translation: {
      id: "late-report",
      languages: ["en", "pl"],
      translate: async () => ({ text: "Odpowiedź" }),
    },
  });
  try {
    await settings(support, true);
    const row = await create(support, "late-report");
    const held = await support.sendMessage(
      { id: row.id, clientId: "older-reply", body: "Answer to first question" },
      staff
    );
    if (held.isErr()) throw held.error;
    expect(held.value.publishedAt).toBeNull();
    const newer = await support.sendMessage(
      { id: row.id, clientId: "newer-demand", body: "A different question" },
      ctx()
    );
    if (newer.isErr()) throw newer.error;
    const consecutive = await support.sendMessage(
      { id: row.id, clientId: "more-demand", body: "More details" },
      ctx()
    );
    if (consecutive.isErr()) throw consecutive.error;
    const before = await support.getCaseMetrics({ id: row.id }, staff);
    if (before.isErr()) throw before.error;
    const first = await support.getCase({ id: row.id }, ctx());
    if (first.isErr()) throw first.error;
    expect(before.value.outstandingSince).toEqual(first.value.messages[0].publishedAt);
    const completed = await support.processWork();
    if (completed.isErr()) throw completed.error;
    const metrics = await support.getCaseMetrics({ id: row.id }, staff);
    if (metrics.isErr()) throw metrics.error;
    const overview = await support.overview({}, staff);
    if (overview.isErr()) throw overview.error;
    expect(metrics.value.outstandingSince).toEqual(newer.value.publishedAt);
    expect(overview.value.oldestUnanswered).toEqual([
      { id: row.id, subject: row.subject, since: newer.value.publishedAt },
    ]);
    const delivered = await support.getCase({ id: row.id }, ctx());
    if (delivered.isErr()) throw delivered.error;
    expect(delivered.value.case.waitingOn).toBe("support");
    expect(
      delivered.value.messages.find((message) => message.id === held.value.id)?.publishedAt
    ).not.toBeNull();
    const answered = await support.sendMessage(
      { id: row.id, clientId: "current-reply", body: "Odpowiedź na nowe pytanie", locale: "pl" },
      staff
    );
    if (answered.isErr()) throw answered.error;
    const cleared = await support.getCaseMetrics({ id: row.id }, staff);
    if (cleared.isErr()) throw cleared.error;
    const clearedOverview = await support.overview({}, staff);
    if (clearedOverview.isErr()) throw clearedOverview.error;
    expect(cleared.value.outstandingSince).toBeNull();
    expect(clearedOverview.value.oldestUnanswered).toEqual([]);
  } finally {
    await pool.end();
  }
});

it("does not count a delayed admin opening as a response to a newer customer question", async () => {
  const { pool, support } = await fixture({
    translation: {
      id: "opening-report",
      languages: ["en", "pl"],
      translate: async () => ({ text: "Witaj" }),
    },
  });
  try {
    await settings(support, true);
    const opened = await support.createCase(
      {
        userId: "user",
        clientId: "opening-report",
        subject: "Welcome",
        body: "Hello",
        uiLocale: "en",
      },
      staff
    );
    if (opened.isErr()) throw opened.error;
    const question = await support.sendMessage(
      { id: opened.value.id, clientId: "question", body: "I need help" },
      ctx()
    );
    if (question.isErr()) throw question.error;
    const completed = await support.processWork();
    if (completed.isErr()) throw completed.error;
    const metrics = await support.getCaseMetrics({ id: opened.value.id }, staff);
    if (metrics.isErr()) throw metrics.error;
    expect(metrics.value.firstResponseMs).toBeNull();
    expect(metrics.value.firstHumanResponseMs).toBeNull();
    expect(metrics.value.outstandingSince).toEqual(question.value.publishedAt);
    const reply = await support.sendMessage(
      { id: opened.value.id, clientId: "answer", body: "Pomoc", locale: "pl" },
      staff
    );
    if (reply.isErr()) throw reply.error;
    const answered = await support.getCaseMetrics({ id: opened.value.id }, staff);
    if (answered.isErr()) throw answered.error;
    if (!reply.value.publishedAt || !question.value.publishedAt)
      throw new Error("Expected visible public messages");
    const responseTime = reply.value.publishedAt.getTime() - question.value.publishedAt.getTime();
    expect(answered.value.firstResponseMs).toBe(responseTime);
    expect(answered.value.firstHumanResponseMs).toBe(responseTime);
    expect(answered.value.outstandingSince).toBeNull();
  } finally {
    await pool.end();
  }
});

it("limits an admin's unread badge to Cases allowed by its configured read grant", async () => {
  const { pool, support } = await fixture();
  const otherStaff = ctx("staff2", "admin");
  try {
    const mine = await support.createCase(
      { userId: "staff", clientId: "my-case", subject: "My account", body: "Question" },
      staff
    );
    if (mine.isErr()) throw mine.error;
    const other = await create(support, "other-customer");
    for (const row of [mine.value, other]) {
      const reply = await support.sendMessage(
        { id: row.id, clientId: "reply", body: "Public answer" },
        otherStaff
      );
      if (reply.isErr()) throw reply.error;
      const note = await support.sendMessage(
        { id: row.id, clientId: "note", body: "Private staff note", visibility: "internal" },
        otherStaff
      );
      if (note.isErr()) throw note.error;
    }
    const global = await support.getUnreadCount({}, staff);
    if (global.isErr()) throw global.error;
    expect(global.value.count).toBe(5);
    support.grants = defaultSupportGrants.map<ResourceGrant>((grant) =>
      grant.role === "admin" && grant.action === "read" ? { ...grant, access: "own" } : grant
    );
    const list = await support.listCases({}, staff);
    if (list.isErr()) throw list.error;
    expect(list.value.items.map((row) => row.id)).toEqual([mine.value.id]);
    const restricted = await support.getUnreadCount({}, staff);
    if (restricted.isErr()) throw restricted.error;
    expect(restricted.value.count).toBe(2);
  } finally {
    await pool.end();
  }
});

it.each(["answer", "detect", "outbound"] as const)(
  "stops %s work on its first monthly USD denial",
  async (purpose) => {
    const reject = jest.fn(async () => {
      throw new AIAllowanceExceededError("user");
    });
    const { pool, orm, support } = await fixture({
      assistant: { id: "blocked", answer: reject },
      translation: { id: "blocked", languages: ["en", "pl"], detect: reject, translate: reject },
      documentation: { applicationVersion: "v1", allowedOrigins: ["https://old.help.local"] },
    });
    try {
      await settings(support, purpose !== "answer", purpose === "answer", {
        ...budget,
        attempts: 3,
      });
      if (purpose === "answer") await stage(support);
      const current =
        purpose === "outbound"
          ? (
              await support.createCase(
                { userId: "user", clientId: "outbound", body: "Hello", uiLocale: "en" },
                staff
              )
            )._unsafeUnwrap()
          : await create(support, purpose);
      (await support.processWork())._unsafeUnwrap();
      const work = await orm
        .select()
        .from(tables.supportWork)
        .where(eq(tables.supportWork.caseId, current.id));
      expect(work).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ purpose, state: "failed", error: "usage-limit", attempts: 1 }),
        ])
      );
      expect(reject).toHaveBeenCalledTimes(1);
      if (purpose === "answer")
        expect(
          (await support.getCase({ id: current.id }, ctx()))._unsafeUnwrap().case.handling
        ).toBe("human");
    } finally {
      await pool.end();
    }
  }
);
