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

it.each([
  {
    question: "Jak dodać pracowników?",
    query: "zaproszenie pracownika",
    title: "Zespół",
    text: "Otwórz Pracownicy i wybierz Dodaj pracownika.",
    daily: 5,
    invalidCitation: false,
  },
  {
    question: "Jak mogę dodać kategorię w kosztach zmiennych?",
    query: "konfiguracja kategorii kosztów",
    title: "Koszty",
    text: "Otwórz Konfiguracja i dodaj kategorię kosztów.",
    daily: 5,
    invalidCitation: false,
  },
  {
    question: "Jak dodać pracowników?",
    query: "zaproszenie pracownika",
    title: "Zespół",
    text: "Dodaj pracownika.",
    daily: 1,
    invalidCitation: false,
  },
  {
    question: "Jak dodać pracowników?",
    query: "zaproszenie pracownika",
    title: "Zespół",
    text: "Dodaj pracownika.",
    daily: 5,
    invalidCitation: true,
  },
])(
  "searches before answering $question (daily=$daily, invalid citation=$invalidCitation)",
  async (scenario) => {
    const pool = createTestPool();
    const schema = { users, tags, taggings, ...tables };
    await prepareExperienceTables(pool, schema);
    const orm = drizzle(pool, { schema });
    const ctx = (userId: string, userRole = "user") => ({
      actor: createServiceActor({ userId, userRole }),
    });
    const staff = ctx("staff", "admin");
    const searched: string[] = [];
    const support = new SupportService(
      { support: new SupportRepository({ orm, schema }) },
      {},
      undefined,
      {
        locales: ["pl", "en"],
        documentation: {
          applicationVersion: "release",
          allowedOrigins: ["https://help.local"],
          search: {
            index: async () => {},
            search: async ({ query, documents }) => {
              searched.push(query);
              const document = documents.find((doc) => doc.title === scenario.title);
              return query === scenario.query && document
                ? [{ documentId: document.id, excerpt: document.text }]
                : [];
            },
          },
        },
        assistant: {
          id: "synthetic-agent",
          answer: async ({ question, documentation, reserveStep }) => {
            expect(await documentation.search(question)).toEqual([]);
            await reserveStep();
            const [result] = await documentation.search(scenario.query);
            const doc = await documentation.read(result.documentId);
            expect(doc?.text).toBe(scenario.text);
            return {
              supported: true,
              text: scenario.text,
              citations: [scenario.invalidCitation ? "https://foreign.local/secret" : result.url],
            };
          },
        },
      }
    );
    try {
      await orm.insert(users).values([
        { id: "user", name: "Customer", email: "customer@fixture.test", emailVerified: true },
        {
          id: "staff",
          name: "Staff",
          email: "staff@fixture.test",
          role: "admin",
          emailVerified: true,
        },
      ]);
      const text = scenario.text;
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
                  id: "team",
                  title: scenario.title,
                  text,
                  locale: "pl",
                  experience: "default",
                  url: "https://help.local/team",
                  sha256: createHash("sha256").update(text).digest("hex"),
                },
              ],
            },
          },
          staff
        )
      )._unsafeUnwrap();
      (await support.processDocumentation())._unsafeUnwrap();
      (
        await support.saveSettings(
          {
            expectedVersion: 0,
            nativeLocales: ["pl"],
            fallbackLocale: "en",
            translation: { enabled: false },
            ai: {
              enabled: true,
              budget: {
                monthlyCalls: 5,
                dailyUserCalls: scenario.daily,
                concurrency: 1,
                attempts: 1,
                timeoutMs: 5000,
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
          { clientId: "employee", body: scenario.question, uiLocale: "pl" },
          ctx("user")
        )
      )._unsafeUnwrap();
      (await support.processWork())._unsafeUnwrap();
      const view = (await support.getCase({ id: request.id }, ctx("user")))._unsafeUnwrap();
      if (scenario.daily === 1 || scenario.invalidCitation) {
        expect(view.case.handling).toBe("human");
        expect(view.messages).toHaveLength(1);
        (
          await support.sendMessage(
            { id: request.id, clientId: "nudge", body: "Pomożesz mi?" },
            ctx("user")
          )
        )._unsafeUnwrap();
        (await support.processWork())._unsafeUnwrap();
        expect(
          (await support.getCase({ id: request.id }, ctx("user")))._unsafeUnwrap().messages
        ).toHaveLength(2);
      } else {
        expect(view.case.handling).toBe("ai");
        expect(view.messages[1]).toMatchObject({
          authorKind: "ai",
          citations: ["https://help.local/team"],
        });
      }
      expect(searched).toEqual(
        scenario.daily === 1 ? [scenario.question] : [scenario.question, scenario.query]
      );
    } finally {
      await pool.end();
    }
  }
);
