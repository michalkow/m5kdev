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
const staff = ctx("staff", "admin");
const customer = ctx("user");

it.each([
  {
    name: "regional template",
    locale: "en-GB",
    messages: { en: "English handoff", "en-GB": "British handoff" },
    expected: "British handoff",
    authoredLocale: "en-GB",
  },
  {
    name: "language template",
    locale: "en-GB",
    messages: { en: "English handoff" },
    expected: "English handoff",
    authoredLocale: "en",
  },
  {
    name: "fallback template",
    locale: "pl",
    messages: { en: "English handoff" },
    expected: "English handoff",
    authoredLocale: "en",
  },
  {
    name: "built-in English",
    locale: "en-GB",
    messages: {},
    expected:
      "I’m unable to help with this question. A member of our support team will contact you here.",
    authoredLocale: "en",
  },
  {
    name: "unknown locale matching an inherited property",
    locale: "constructor",
    messages: {},
    expected:
      "I’m unable to help with this question. A member of our support team will contact you here.",
    authoredLocale: "en",
  },
  {
    name: "built-in Polish",
    locale: "pl",
    messages: {},
    expected:
      "Nie mogę pomóc w tej sprawie. Członek naszego zespołu wsparcia skontaktuje się z Tobą tutaj.",
    authoredLocale: "pl",
  },
  {
    name: "selected support language",
    locale: "en-GB",
    supportLocale: "pl",
    messages: { pl: "Nie mogę pomóc. Skontaktuje się z Tobą człowiek." },
    expected: "Nie mogę pomóc. Skontaktuje się z Tobą człowiek.",
    authoredLocale: "pl",
  },
  ...["unsupported", "provider-error"].map((failure) => ({
    name: failure,
    failure,
    locale: "en-GB",
    messages: { "en-GB": "British handoff" },
    expected: "British handoff",
    authoredLocale: "en-GB",
  })),
])("publishes one $name notice without counting it as an answer", async (scenario) => {
  const pool = createTestPool();
  const schema = { users, tags, taggings, ...tables };
  await prepareExperienceTables(pool, schema);
  const orm = drizzle(pool, { schema });
  let providerCalls = 0;
  const support = new SupportService(
    { support: new SupportRepository({ orm, schema }) },
    {},
    undefined,
    {
      locales: ["en", "en-GB", "pl"],
      assistant: {
        id: "synthetic",
        answer: async () => {
          providerCalls++;
          if (scenario.failure === "provider-error") throw new Error("Synthetic provider failure");
          return { supported: false, text: "Untrusted generated fallback", citations: [] };
        },
      },
      documentation: { applicationVersion: "release", allowedOrigins: ["https://help.local"] },
    }
  );
  try {
    await orm.insert(users).values([
      { id: "user", name: "Customer", email: "customer@fixture.test", emailVerified: true },
      {
        id: "staff",
        name: "Staff",
        email: "staff@fixture.test",
        emailVerified: true,
        role: "admin",
      },
    ]);
    const templates = {
      aiHandoffMessages: scenario.messages,
    };
    const saved = (
      await support.saveSettings(
        {
          expectedVersion: 0,
          nativeLocales: ["en"],
          fallbackLocale: "en",
          translation: { enabled: false },
          ai: {
            enabled: true,
            budget: {
              monthlyCalls: 5,
              dailyUserCalls: 5,
              concurrency: 1,
              attempts: 1,
              timeoutMs: 1000,
              maxInputCharacters: 10000,
              maxOutputCharacters: 10000,
            },
          },
          ...templates,
        },
        staff
      )
    )._unsafeUnwrap();
    expect(saved).toMatchObject(templates);
    const legacy = { ...saved, expectedVersion: saved.version, aiHandoffMessages: undefined };
    const preserved = (await support.saveSettings(legacy, staff))._unsafeUnwrap();
    expect(preserved.aiHandoffMessages).toEqual(templates.aiHandoffMessages);
    expect((await support.getSettings({}, staff))._unsafeUnwrap().aiHandoffMessages).toEqual(
      templates.aiHandoffMessages
    );
    for (const invalid of [{ fr: "Unsupported locale" }, { en: " " }, { en: "a".repeat(2001) }]) {
      const rejected = await support.saveSettings(
        { ...legacy, expectedVersion: preserved.version, aiHandoffMessages: invalid },
        staff
      );
      expect(rejected.isErr()).toBe(true);
    }
    if (scenario.failure) {
      const text = "Only password resets are documented.";
      (
        await support.stageDocumentation(
          {
            manifest: {
              schemaVersion: 1,
              version: "docs",
              applicationVersion: "release",
              generatedAt: new Date().toISOString(),
              entries: [
                {
                  id: "password",
                  title: "Password",
                  text,
                  locale: "en-GB",
                  experience: "default",
                  url: "https://help.local/password",
                  sha256: createHash("sha256").update(text).digest("hex"),
                },
              ],
            },
          },
          staff
        )
      )._unsafeUnwrap();
      (await support.processDocumentation())._unsafeUnwrap();
    }
    const request = (
      await support.createCase(
        {
          clientId: "missing-docs",
          body: "Can you answer this?",
          uiLocale: scenario.locale,
        },
        customer
      )
    )._unsafeUnwrap();
    if (scenario.supportLocale)
      (
        await support.setLanguage({ id: request.id, locale: scenario.supportLocale }, staff)
      )._unsafeUnwrap();
    const initial = (await support.sync({ id: request.id }, customer))._unsafeUnwrap();
    (await support.processWork())._unsafeUnwrap();
    (await support.processWork())._unsafeUnwrap();
    const view = (await support.getCase({ id: request.id }, customer))._unsafeUnwrap();
    expect(providerCalls).toBe(scenario.failure ? 1 : 0);
    expect(view.case).toMatchObject({ handling: "human", status: "open", waitingOn: "support" });
    expect(view.messages).toHaveLength(2);
    expect(view.messages[1]).toMatchObject({
      authorKind: "system",
      visibility: "public",
      body: scenario.expected,
      publishedBody: scenario.expected,
      authoredLocale: scenario.authoredLocale,
      citations: [],
      aiProvenance: null,
    });
    const changes = (
      await support.sync({ id: request.id, cursor: initial.cursor }, customer)
    )._unsafeUnwrap();
    expect(changes.messages).toEqual([view.messages[1]]);
    const metrics = (await support.getCaseMetrics({ id: request.id }, staff))._unsafeUnwrap();
    expect(metrics.firstResponseMs).toBeNull();
    expect(metrics.outstandingSince).not.toBeNull();
    (
      await support.sendMessage({ id: request.id, clientId: "follow-up", body: "Thanks" }, customer)
    )._unsafeUnwrap();
    (await support.processWork())._unsafeUnwrap();
    expect(
      (await support.getCase({ id: request.id }, customer))._unsafeUnwrap().messages
    ).toHaveLength(3);
  } finally {
    await pool.end();
  }
});

it.each([
  { locale: "en", expected: "A member of our team will contact you here as soon as possible." },
  {
    locale: "pl-PL",
    expected: "Ktoś z naszego zespołu skontaktuje się z Tobą tutaj tak szybko, jak to możliwe.",
  },
])(
  "confirms a person's explicit request once in $locale, including concurrent retries",
  async ({ locale, expected }): Promise<void> => {
    const pool = createTestPool();
    const schema = { users, tags, taggings, ...tables };
    await prepareExperienceTables(pool, schema);
    const orm = drizzle(pool, { schema });
    const support = new SupportService(
      { support: new SupportRepository({ orm, schema }) },
      {},
      undefined,
      {
        locales: ["en", "pl", "pl-PL"],
        assistant: {
          id: "synthetic",
          answer: async () => ({ supported: false, text: "", citations: [] }),
        },
        documentation: { applicationVersion: "release", allowedOrigins: ["https://help.local"] },
      }
    );
    try {
      await orm.insert(users).values([
        { id: "user", name: "Customer", email: "customer@fixture.test", emailVerified: true },
        {
          id: "staff",
          name: "Staff",
          email: "staff@fixture.test",
          emailVerified: true,
          role: "admin",
        },
      ]);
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
                monthlyCalls: 5,
                dailyUserCalls: 5,
                concurrency: 1,
                attempts: 1,
                timeoutMs: 1000,
                maxInputCharacters: 10000,
                maxOutputCharacters: 10000,
              },
            },
          },
          staff
        )
      )._unsafeUnwrap();
      const request = (
        await support.createCase(
          { clientId: "explicit", body: "Please help", uiLocale: locale },
          customer
        )
      )._unsafeUnwrap();
      const before = (await support.sync({ id: request.id }, customer))._unsafeUnwrap();
      const responses = await Promise.all([
        support.requestHuman({ id: request.id }, customer),
        support.requestHuman({ id: request.id }, customer),
      ]);
      const view = (await support.getCase({ id: request.id }, customer))._unsafeUnwrap();
      expect(view.case).toMatchObject({ handling: "human", status: "open", waitingOn: "support" });
      expect(view.messages).toHaveLength(2);
      expect(view.messages[1]).toMatchObject({
        authorKind: "system",
        visibility: "public",
        body: expected,
        publishedBody: expected,
        source: "system",
        aiProvenance: null,
      });
      for (const response of responses)
        expect(response._unsafeUnwrap()).toMatchObject({
          version: view.case.version,
          lastSequence: view.case.lastSequence,
        });
      const changes = (
        await support.sync({ id: request.id, cursor: before.cursor }, customer)
      )._unsafeUnwrap();
      expect(changes.messages).toEqual([view.messages[1]]);
      const events = await orm.select().from(tables.supportEvents);
      expect(events.filter((event) => event.type === "handoff.requested")).toHaveLength(1);
      expect(events.find((event) => event.type === "handoff.requested")).toMatchObject({
        actorKind: "user",
        actorUserId: "user",
      });
      const metrics = (await support.getCaseMetrics({ id: request.id }, staff))._unsafeUnwrap();
      expect(metrics.firstResponseMs).toBeNull();
      (await support.processWork())._unsafeUnwrap();
      expect(
        (await support.getCase({ id: request.id }, customer))._unsafeUnwrap().messages
      ).toHaveLength(2);
    } finally {
      await pool.end();
    }
  }
);
