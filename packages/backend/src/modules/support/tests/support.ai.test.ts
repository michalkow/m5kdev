import { createHash } from "node:crypto";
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
it("answers from applicable released docs and suppresses an answer after a human request", async () => {
  const pool = createTestPool();
  const schema = { users, tags, taggings, ...tables };
  await prepareExperienceTables(pool, schema);
  const orm = drizzle(pool, { schema });
  await orm.insert(users).values([
    { id: "user", name: "User", email: "user@local.test", emailVerified: true },
    { id: "staff", name: "Staff", email: "staff@local.test", emailVerified: true, role: "admin" },
  ]);
  let release: (value: { supported: boolean; text: string; citations: string[] }) => void =
    () => {};
  let entered: () => void = () => {};
  let gate = false;
  let suppliedHistory: string[] = [];
  const subjects: Array<[string | null, string | null]> = [];
  const support = new SupportService(
    { support: new SupportRepository({ orm, schema }) },
    {},
    undefined,
    {
      locales: ["en"],
      documentation: { applicationVersion: "local-v1", allowedOrigins: ["https://help.local"] },
      assistant: {
        id: "local-grounded",
        answer: async ({ documentation, history, userId, organizationId }) => {
          subjects.push([userId, organizationId]);
          const matches = await documentation.search("Reset password");
          const sources = await Promise.all(
            matches.map((match) => documentation.read(match.documentId))
          );
          const source = sources[0];
          if (!source) return { supported: false, text: "", citations: [] };
          suppliedHistory = history.map((message) => message.content);
          if (gate) {
            entered();
            return new Promise((resolve) => {
              release = resolve;
            });
          }
          return {
            supported: true,
            text: "Open Settings and choose Reset password.",
            citations: [source.url],
          };
        },
      },
    }
  );
  try {
    const text =
      "To reset a password, open Settings and choose Reset password. Select Okay to confirm.";
    const staged = await support.stageDocumentation(
      {
        manifest: {
          schemaVersion: 1,
          version: "release-1",
          applicationVersion: "local-v1",
          generatedAt: new Date().toISOString(),
          entries: [
            {
              id: "password",
              locale: "en",
              experience: "default",
              url: "https://help.local/password/",
              title: "Reset password",
              text,
              sha256: createHash("sha256").update(text).digest("hex"),
            },
          ],
        },
      },
      ctx("staff", "admin")
    );
    if (staged.isErr()) throw staged.error;
    const indexed = await support.processDocumentation();
    if (indexed.isErr()) throw indexed.error;
    const settings = await support.saveSettings(
      {
        expectedVersion: 0,
        nativeLocales: ["en"],
        fallbackLocale: "en",
        translation: { enabled: false },
        ai: {
          enabled: true,
          budget: {
            monthlyCalls: 6,
            dailyUserCalls: 5,
            maxInputCharacters: 20000,
            maxOutputCharacters: 20000,
            concurrency: 1,
            attempts: 1,
            timeoutMs: 5000,
          },
        },
      },
      ctx("staff", "admin")
    );
    if (settings.isErr()) throw settings.error;
    const created = await support.createCase(
      { clientId: "ai", subject: "Password", body: "How do I reset a password?" },
      {
        actor: createServiceActor({
          userId: "user",
          userRole: "user",
          organizationId: "acme",
          organizationRole: "owner",
        }),
      }
    );
    if (created.isErr()) throw created.error;
    (await support.processWork())._unsafeUnwrap();
    expect(subjects).toEqual([["user", "acme"]]);
    const view = await support.getCase({ id: created.value.id }, ctx("user"));
    if (view.isErr()) throw view.error;
    expect(view.value.messages[1].authorKind).toBe("ai");
    expect(view.value.messages[1].source).toBe("ai");
    expect(view.value.messages[1].citations).toEqual(["https://help.local/password/"]);
    expect(view.value.case.status).toBe("open");
    expect(view.value.messages[1].body).toContain("reply OK to close");
    (
      await support.sendMessage(
        {
          id: created.value.id,
          clientId: "follow-up",
          body: "Okay, but how do I reset my password?",
        },
        ctx("user")
      )
    )._unsafeUnwrap();
    expect(
      (await support.getCase({ id: created.value.id }, ctx("user")))._unsafeUnwrap().case.status
    ).toBe("open");
    (await support.processWork())._unsafeUnwrap();
    const consent = { id: created.value.id, clientId: "consent", body: "Okay!" };
    for (let attempt = 0; attempt < 2; attempt++)
      (await support.sendMessage(consent, ctx("user")))._unsafeUnwrap();
    const resolved = (await support.getCase({ id: created.value.id }, ctx("user")))._unsafeUnwrap();
    expect(resolved.case.status).toBe("resolved");
    expect(resolved.messages).toHaveLength(5);
    const staff = ctx("staff", "admin");
    const metrics = (await support.getCaseMetrics({ id: created.value.id }, staff))._unsafeUnwrap();
    expect(metrics.outstandingSince).toBeNull();
    const ownCase = (
      await support.createCase({ clientId: "admin-widget", body: "Reset password" }, staff)
    )._unsafeUnwrap();
    expect(ownCase.handling).toBe("ai");
    (await support.processWork())._unsafeUnwrap();
    const ownReply = (
      await support.sendMessage({ id: ownCase.id, clientId: "admin-consent", body: "OK" }, staff)
    )._unsafeUnwrap();
    expect(ownReply.authorKind).toBe("user");
    expect((await support.getCase({ id: ownCase.id }, staff))._unsafeUnwrap().case.status).toBe(
      "resolved"
    );
    const invalid = await support.stageDocumentation(
      {
        manifest: {
          schemaVersion: 1,
          version: "bad-release",
          applicationVersion: "local-v1",
          generatedAt: new Date().toISOString(),
          entries: [
            {
              id: "bad",
              locale: "en",
              experience: "default",
              url: "https://help.local/password/",
              title: "Bad",
              text: "Changed",
              sha256: "0".repeat(64),
            },
          ],
        },
      },
      ctx("staff", "admin")
    );
    if (invalid.isErr()) throw invalid.error;
    await support.processDocumentation();
    const versions = await support.getDocumentation({}, ctx("staff", "admin"));
    if (versions.isErr()) throw versions.error;
    expect(versions.value.find((version) => version.version === "release-1")?.state).toBe("active");
    expect(versions.value.find((version) => version.version === "bad-release")?.state).toBe(
      "failed"
    );
    gate = true;
    const redactionStarted = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const redactionQuestion = await support.sendMessage(
      { id: created.value.id, clientId: "before-redaction", body: "Reset password" },
      ctx("user")
    );
    if (redactionQuestion.isErr()) throw redactionQuestion.error;
    const reopenedMetrics = (
      await support.getCaseMetrics({ id: created.value.id }, staff)
    )._unsafeUnwrap();
    expect(reopenedMetrics.outstandingSince).toEqual(redactionQuestion.value.publishedAt);
    const overview = (await support.overview({}, staff))._unsafeUnwrap();
    expect(overview.oldestUnanswered.find((row) => row.id === created.value.id)?.since).toEqual(
      redactionQuestion.value.publishedAt
    );
    const redactionWork = support.processWork();
    await redactionStarted;
    expect(suppliedHistory).toContain("How do I reset a password?");
    const redacted = await support.redactMessage(
      { id: created.value.id, messageId: view.value.messages[0].id, reason: "Private old context" },
      ctx("staff", "admin")
    );
    if (redacted.isErr()) throw redacted.error;
    release({
      supported: true,
      text: "Repeats redacted context",
      citations: ["https://help.local/password/"],
    });
    (await redactionWork)._unsafeUnwrap();
    const redactedView = await support.getCase({ id: created.value.id }, ctx("user"));
    if (redactedView.isErr()) throw redactedView.error;
    for (const message of redactedView.value.messages)
      expect(message.body).not.toContain("Repeats redacted context");
    expect(redactedView.value.case.handling).toBe("human");
    const takeoverCase = await support.createCase(
      { clientId: "takeover-race", subject: "Password", body: "Reset password" },
      ctx("user")
    );
    if (takeoverCase.isErr()) throw takeoverCase.error;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const running = support.processWork();
    await started;
    const handoff = await support.requestHuman({ id: takeoverCase.value.id }, ctx("user"));
    if (handoff.isErr()) throw handoff.error;
    release({ supported: true, text: "Stale answer", citations: ["https://help.local/password/"] });
    (await running)._unsafeUnwrap();
    const final = await support.getCase({ id: takeoverCase.value.id }, ctx("user"));
    if (final.isErr()) throw final.error;
    expect(final.value.case.handling).toBe("human");
    for (const message of final.value.messages) expect(message.body).not.toContain("Stale answer");
    gate = false;
    const callsBeforeWithdrawal = subjects.length;
    (await support.withdrawDocumentation({ version: "release-1" }, staff))._unsafeUnwrap();
    const unsupported = await support.createCase(
      { clientId: "withdrawn", subject: "No docs", body: "Reset password" },
      ctx("user")
    );
    if (unsupported.isErr()) throw unsupported.error;
    (await support.processWork())._unsafeUnwrap();
    expect(subjects).toHaveLength(callsBeforeWithdrawal);
    const handedOff = await support.getCase({ id: unsupported.value.id }, ctx("user"));
    if (handedOff.isErr()) throw handedOff.error;
    expect(handedOff.value.case.handling).toBe("human");
    expect(handedOff.value.messages).toHaveLength(2);
    expect(handedOff.value.messages[1]).toMatchObject({
      authorKind: "system",
      body: "I’m unable to help with this question. A member of our support team will contact you here.",
    });
  } finally {
    await pool.end();
  }
});
