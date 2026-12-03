import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(new URL("../packages/backend/package.json", import.meta.url));
const { drizzle } = require("drizzle-orm/node-postgres");
const { Pool } = require("pg");
const { prepareExperienceTables } = require("./src/test/experience.fixtures.ts");

/** Verify the distributable Support services against disposable local storage. */
async function main() {
  const connectionString = process.env.SUPPORT_VERIFICATION_DATABASE_URL;
  if (!connectionString) throw new Error("SUPPORT_VERIFICATION_DATABASE_URL is required");
  const target = new URL(connectionString);
  if (
    !["127.0.0.1", "localhost"].includes(target.hostname) ||
    !target.pathname.startsWith("/support_") ||
    target.search
  )
    throw new Error("Use an explicit loopback support_ database without connection overrides");
  const namespace = `test_${randomUUID().replaceAll("-", "")}`;
  process.env.DATABASE_SCHEMA = namespace;
  process.env.APP_ENV = "local";
  process.env.APP_SLUG = "support-handoff-verification";
  process.env.OTEL_SDK_DISABLED = "true";
  process.env.LOG_LEVEL = "error";
  const [
    { createServiceActor },
    { users },
    { tags, taggings },
    tables,
    { SupportRepository },
    { SupportService },
  ] = await Promise.all([
    import("../packages/backend/dist/src/base/base.actor.mjs"),
    import("../packages/backend/dist/src/modules/auth/auth.db.mjs"),
    import("../packages/backend/dist/src/modules/tag/tag.db.mjs"),
    import("../packages/backend/dist/src/modules/support/support.db.mjs"),
    import("../packages/backend/dist/src/modules/support/support.repository.mjs"),
    import("../packages/backend/dist/src/modules/support/support.service.mjs"),
  ]);
  const pool = new Pool({ connectionString, max: 2, statement_timeout: 5000 });
  const timeout = setTimeout(() => {
    throw new Error("Verification exceeded 60 seconds");
  }, 60000);
  try {
    const schema = { users, tags, taggings, ...tables };
    await prepareExperienceTables(pool, schema);
    const orm = drizzle(pool, { schema });
    await orm.insert(users).values([
      { id: "customer", name: "Customer", email: "customer@fixture.test", emailVerified: true },
      {
        id: "staff",
        name: "Staff",
        email: "staff@fixture.test",
        role: "admin",
        emailVerified: true,
      },
    ]);
    let providerCalls = 0;
    const support = new SupportService(
      { support: new SupportRepository({ orm, schema }) },
      {},
      undefined,
      {
        locales: ["en", "en-GB"],
        documentation: { applicationVersion: "fixture", allowedOrigins: ["https://help.local"] },
        assistant: {
          id: "synthetic",
          answer: async () => {
            providerCalls++;
            return { supported: false, text: "", citations: [] };
          },
        },
      }
    );
    const staff = { actor: createServiceActor({ userId: "staff", userRole: "admin" }) };
    const customer = { actor: createServiceActor({ userId: "customer", userRole: "user" }) };
    const body = "I cannot answer this question. Our support team will contact you here.";
    (
      await support.saveSettings(
        {
          expectedVersion: 0,
          nativeLocales: ["en"],
          fallbackLocale: "en",
          translation: { enabled: false },
          ai: {
            enabled: true,
            budget: {
              monthlyCalls: 1,
              dailyUserCalls: 1,
              concurrency: 1,
              attempts: 1,
              timeoutMs: 1000,
              maxInputCharacters: 10000,
              maxOutputCharacters: 10000,
            },
          },
          aiHandoffMessages: { "en-GB": body },
        },
        staff
      )
    )._unsafeUnwrap();
    const request = (
      await support.createCase(
        { clientId: "fallback", body: "Help me", uiLocale: "en-GB" },
        customer
      )
    )._unsafeUnwrap();
    const initial = (await support.sync({ id: request.id }, customer))._unsafeUnwrap();
    (await support.processWork())._unsafeUnwrap();
    (await support.processWork())._unsafeUnwrap();
    const view = (await support.getCase({ id: request.id }, customer))._unsafeUnwrap();
    assert.equal(providerCalls, 0);
    assert.equal(view.case.handling, "human");
    assert.equal(view.case.waitingOn, "support");
    assert.equal(view.case.status, "open");
    assert.equal(view.messages.length, 2);
    assert.equal(view.messages[1].authorKind, "system");
    assert.equal(view.messages[1].publishedBody, body);
    const changes = (
      await support.sync({ id: request.id, cursor: initial.cursor }, customer)
    )._unsafeUnwrap();
    assert.deepEqual(changes.messages, [view.messages[1]]);
    const metrics = (await support.getCaseMetrics({ id: request.id }, staff))._unsafeUnwrap();
    assert.equal(metrics.firstResponseMs, null);
    assert.ok(metrics.outstandingSince);
    console.log(
      JSON.stringify(
        {
          artifact: "built Support services",
          handling: view.case.handling,
          waitingOn: view.case.waitingOn,
          publicMessages: view.messages.length,
          notice: view.messages[1].publishedBody,
          changedMessages: changes.messages.length,
          firstResponseMs: metrics.firstResponseMs,
          unanswered: Boolean(metrics.outstandingSince),
          providerCalls,
          hostedCalls: 0,
        },
        null,
        2
      )
    );
  } finally {
    clearTimeout(timeout);
    await pool.query(`DROP SCHEMA IF EXISTS "${namespace}" CASCADE`);
    await pool.end();
  }
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
