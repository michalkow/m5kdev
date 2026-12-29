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
    text: "Dodaj pracownika. ".repeat(200),
    daily: 5,
    invalidCitation: false,
    toolFailure: true,
  },
  ...["takeover", "redaction", "withdrawal"].map((invalidate) => ({
    question: "Jak dodać pracowników?",
    query: "zaproszenie pracownika",
    title: "Zespół",
    text: "Dodaj pracownika.",
    daily: 5,
    invalidCitation: false,
    invalidate,
  })),
  {
    question: "Jak dodać pracowników?",
    query: "zaproszenie pracownika",
    title: "Zespół",
    text: "Otwórz Pracownicy i wybierz Dodaj pracownika.",
    daily: 5,
    invalidCitation: false,
    instructionMetadata: { version: "fixture-override", characters: 4000 },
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
    let caseId = "";
    const toolFailure = "toolFailure" in scenario && scenario.toolFailure;
    const instructionMetadata =
      "instructionMetadata" in scenario ? scenario.instructionMetadata : undefined;
    const invalidate = "invalidate" in scenario ? scenario.invalidate : undefined;
    const initialSearchSizes: number[] = [];
    const reads: string[] = [];
    let firstReservationError: unknown;
    const reservations: string[] = [];
    let returnedAnswer = false;
    let payloadCharacters = 0;
    const support: SupportService = new SupportService(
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
          instructionMetadata,
          answer: async ({ question, history, locale, documentation, reserveStep }) => {
            payloadCharacters = JSON.stringify({ question, history, locale }).length;
            initialSearchSizes.push((await documentation.search(question)).length);
            try {
              await reserveStep();
            } catch (error) {
              firstReservationError = error;
              throw error;
            }
            const [result] = await documentation.search(scenario.query);
            const doc = await documentation.read(result.documentId).catch((error) => {
              if (!toolFailure) throw error;
              reads.push(error instanceof Error ? error.message : "unknown failure");
              return null;
            });
            if (doc) reads.push(doc.text);
            if (invalidate === "takeover")
              (await support.requestHuman({ id: caseId }, ctx("user")))._unsafeUnwrap();
            if (invalidate === "redaction") {
              const view = (await support.getCase({ id: caseId }, ctx("user")))._unsafeUnwrap();
              (
                await support.redactMessage(
                  { id: caseId, messageId: view.messages[0].id, reason: "Private" },
                  staff
                )
              )._unsafeUnwrap();
            }
            if (invalidate === "withdrawal")
              (await support.withdrawDocumentation({ version: "docs" }, staff))._unsafeUnwrap();
            if (invalidate || toolFailure) {
              reservations.push("attempted");
              try {
                await reserveStep();
                reservations.push("accepted");
              } catch (error) {
                reservations.push(error instanceof Error ? error.message : "unknown failure");
              }
            }
            returnedAnswer = true;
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
                maxInputCharacters: toolFailure ? 2500 : 10000,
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
      caseId = request.id;
      (await support.processWork())._unsafeUnwrap();
      const view = (await support.getCase({ id: request.id }, ctx("user")))._unsafeUnwrap();
      expect(initialSearchSizes).toEqual([0]);
      if (scenario.daily === 1)
        expect(firstReservationError).toMatchObject({ reason: "usage-limit" });
      else expect(firstReservationError).toBeUndefined();
      expect(returnedAnswer).toBe(scenario.daily !== 1);
      if (toolFailure) expect(reads).toEqual(["ai-input-too-large"]);
      else expect(reads).toEqual(scenario.daily === 1 ? [] : [scenario.text]);
      if (invalidate || toolFailure)
        expect(reservations).toEqual([
          "attempted",
          toolFailure ? "ai-input-too-large" : "Support answer context changed",
        ]);
      if (scenario.daily === 1 || scenario.invalidCitation || invalidate || toolFailure) {
        expect(view.case.handling).toBe("human");
        expect(view.messages).toHaveLength(2);
        expect(view.messages[1]).toMatchObject({
          authorKind: "system",
          body:
            invalidate === "takeover"
              ? "Ktoś z naszego zespołu skontaktuje się z Tobą tutaj tak szybko, jak to możliwe."
              : "Nie mogę pomóc w tej sprawie. Członek naszego zespołu wsparcia skontaktuje się z Tobą tutaj.",
          citations: [],
        });
        (
          await support.sendMessage(
            { id: request.id, clientId: "nudge", body: "Pomożesz mi?" },
            ctx("user")
          )
        )._unsafeUnwrap();
        (await support.processWork())._unsafeUnwrap();
        expect(
          (await support.getCase({ id: request.id }, ctx("user")))._unsafeUnwrap().messages
        ).toHaveLength(3);
      } else {
        expect(view.case.handling).toBe("ai");
        expect(view.messages[1]).toMatchObject({
          authorKind: "ai",
          citations: ["https://help.local/team"],
        });
        const messages = await orm.select().from(tables.supportMessages);
        expect(
          messages.find((message) => message.authorKind === "ai")?.aiProvenance?.promptVersion
        ).toBe(instructionMetadata?.version ?? "support-answer-v3");
        const usage = await orm.select().from(tables.supportUsage);
        const expected = payloadCharacters + 1000 + (instructionMetadata?.characters ?? 0);
        expect(usage.map((step) => step.inputCharacters)).toEqual([expected, expected]);
      }
      expect(searched).toEqual(
        scenario.daily === 1 ? [scenario.question] : [scenario.question, scenario.query]
      );
    } finally {
      await pool.end();
    }
  }
);
