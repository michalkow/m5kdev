import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { ok } from "neverthrow";
import { z } from "zod";
import { AIAllowanceService } from "../ai.allowances";
import { classifyAIFailure } from "../ai.failure";
import { createExtractedObjectPromptParams } from "../ai.prompt";
import { AiUsageRepository } from "../ai.repository";
import type { AttemptStart } from "../ai.runtime";
import { AIService } from "../ai.service";

jest.mock("@mastra/rag", () => ({ MDocument: class {} }));
jest.mock("@mastra/ai-sdk", () => ({ toAISdkStream: jest.fn() }));

function generationFixture(responses: string[], finishReason = "stop") {
  const starts: AttemptStart[] = [];
  const requests: { model: string; messages: unknown[] }[] = [];
  const journal = Object.assign(Object.create(AiUsageRepository.prototype), {
    async start(row: AttemptStart) {
      starts.push(row);
    },
    async finish() {},
    async monthlyUsage() {
      return ok({ cost: starts.length });
    },
    async allowanceOverride() {
      return ok(undefined);
    },
  });
  const ai = new AIService(
    { aiUsage: journal },
    { allowances: new AIAllowanceService(journal, { platform: 1 }) },
    {
      openrouter: createOpenRouter({
        apiKey: "fake",
        fetch: async (_url, init) => {
          const body = JSON.parse(String(init?.body));
          requests.push(body);
          const content = responses[requests.length - 1];
          if (content === undefined) return new Response("No response", { status: 400 });
          return Response.json({
            id: "g",
            model: body.model,
            choices: [{ message: { role: "assistant", content }, finish_reason: finishReason }],
          });
        },
      }),
    },
    { taskModels: { research: ["researcher"], structured: ["parser"] } }
  );
  return { ai, starts, requests };
}

const createSourcesPrompt = createExtractedObjectPromptParams((notes: string) => ({
  main: { task: "research", system: "Compare evidence", prompt: notes },
  extractor: {
    task: "structured",
    system: "Copy cited links",
    safeSchema: z.object({ link: z.string() }),
    strictSchema: z.object({ link: z.url() }).transform(({ link }) => new URL(link).hostname),
  },
}));

it("extracts a typed result from the verbatim main answer under one attributed operation", async () => {
  const report = "Evidence — https://example.test";
  const { ai, starts, requests } = generationFixture([report, '{"link":"https://example.test"}']);
  const actor = { kind: "user" as const, userId: "alice", organizationId: "org" };
  const result = await ai.generateExtractedObject(createSourcesPrompt("Private notes"), actor);
  const host: string = result._unsafeUnwrap();
  expect(host).toBe("example.test");
  expect(requests).toMatchObject([
    {
      model: "researcher",
      messages: [
        { role: "system", content: [{ text: "Compare evidence" }] },
        { role: "user", content: "Private notes" },
      ],
    },
    {
      model: "parser",
      messages: [
        { role: "system", content: [{ text: "Copy cited links" }] },
        { role: "user", content: report },
      ],
    },
  ]);
  expect(starts.map((row) => row.attribution)).toEqual([actor, actor]);
  expect(starts[1].operationId).toBe(starts[0].operationId);
  expect(starts[1].executionId).not.toBe(starts[0].executionId);
});

it.each([
  [{ repairBudget: -1 }, "Invalid repair budget"],
  [{ primaryRetries: -1 }, "Invalid primary retry count"],
  [{ models: [] }, "Specify at least one valid model ID"],
  [{ repairBudget: 1, repairModels: [""] }, "Specify at least one valid model ID"],
] as const)(
  "rejects an invalid extractor %j before spending on research",
  async (options, message) => {
    const { ai, requests } = generationFixture(["report"]);
    const { main, extractor } = createSourcesPrompt("notes");
    const result = await ai.generateExtractedObject(
      { main, extractor: { ...extractor, ...options } },
      { kind: "platform" }
    );
    expect(result._unsafeUnwrapErr().message).toContain(message);
    expect(requests).toEqual([]);
  }
);

it.each([
  ["length", "output_truncated"],
  ["content_filter", "content_filtered"],
])("rejects %s before recording or extracting research", async (finish, kind) => {
  const { ai, requests } = generationFixture(["incomplete"], finish);
  const save = jest.fn();
  const result = await ai.generateExtractedObject(
    createSourcesPrompt("input"),
    { kind: "platform" },
    { onTextGenerated: save, onObjectGenerated: save }
  );
  expect(requests.map((r) => r.model)).toEqual(["researcher"]);
  expect(save).not.toHaveBeenCalled();
  expect(classifyAIFailure(result._unsafeUnwrapErr())).toBe(kind);
});

it("honors caller cancellation between the main answer and extraction", async () => {
  const { ai, requests } = generationFixture(["report", '{"link":"https://example.test"}']);
  const controller = new AbortController();
  const { main, extractor } = createSourcesPrompt("notes");
  const result = await ai.generateExtractedObject(
    {
      main: { ...main, onEnd: () => controller.abort() },
      extractor,
      abortSignal: controller.signal,
    },
    { kind: "platform" }
  );
  expect(result.isErr()).toBe(true);
  expect(requests.map((request) => request.model)).toEqual(["researcher"]);
});

it("stops before extraction when the main request fails", async () => {
  const { ai, requests } = generationFixture([]);
  const result = await ai.generateExtractedObject(createSourcesPrompt("notes"), {
    kind: "platform",
  });
  expect(result.isErr()).toBe(true);
  expect(requests.map((request) => request.model)).toEqual(["researcher"]);
});

it.each([
  ["broken JSON", "safe"],
  ['{"link":"missing"}', "strict"],
])("reports %s at the %s extraction stage without automatic repairs", async (output, stage) => {
  const { ai, requests } = generationFixture(["report", output]);
  const result = await ai.generateExtractedObject(createSourcesPrompt("notes"), {
    kind: "platform",
  });
  expect(result._unsafeUnwrapErr()).toMatchObject({ code: "BAD_GATEWAY", context: { stage } });
  expect(requests.map((request) => request.model)).toEqual(["researcher", "parser"]);
});

it("finishes extraction and repair after crossing the allowance, then blocks new work", async () => {
  const { ai, starts } = generationFixture([
    "report",
    '{"link":"missing"}',
    '{"link":"https://example.test"}',
  ]);
  const { main, extractor } = createSourcesPrompt("notes");
  const prompt = {
    main: { ...main, models: ["analyst"] },
    extractor: { ...extractor, models: ["small"], repairModels: ["repair"], repairBudget: 1 },
  };
  const result = await ai.generateExtractedObject(prompt, { kind: "platform" });
  expect(result._unsafeUnwrap()).toBe("example.test");
  const blocked = await ai.generateExtractedObject(prompt, { kind: "platform" });
  expect(classifyAIFailure(blocked._unsafeUnwrapErr())).toBe("allowance_exceeded");
  expect(blocked._unsafeUnwrapErr().code).toBe("TOO_MANY_REQUESTS");
  expect(starts.map((row) => row.model)).toEqual(["analyst", "small", "repair"]);
  expect(new Set(starts.map((row) => row.operationId)).size).toBe(1);
});

it("infers safe-only results and keeps fallback local to extraction", async () => {
  const { ai, requests } = generationFixture(["report", "broken JSON", '{"links":[]}']);
  const result = await ai.generateExtractedObject(
    {
      main: { task: "research", messages: [{ role: "user", content: "Compare evidence" }] },
      extractor: {
        task: "structured",
        models: ["small", "backup"],
        system: "Copy links",
        safeSchema: z.object({ links: z.array(z.string()) }),
      },
    },
    { kind: "platform" }
  );
  const links: string[] = result._unsafeUnwrap().links;
  expect(links).toEqual([]);
  expect(requests.map((request) => request.model)).toEqual(["researcher", "small", "backup"]);
});

it.each([true, false])(
  "preserves the strict failure through malformed repair output (recover=%s)",
  async (recover) => {
    const { ai, requests, starts } = generationFixture([
      '{"link":"invalid"}',
      "broken JSON",
      recover ? '{"link":"https://example.test"}' : "broken JSON",
    ]);
    const result = await ai.generateObject(
      {
        task: "structured",
        models: ["primary"],
        repairModels: ["repair"],
        repairBudget: 2,
        prompt: "Find a link",
        safeSchema: z.object({ link: z.string() }),
        strictSchema: z.object({ link: z.url() }),
      },
      { kind: "user", userId: "alice" }
    );
    if (recover) expect(result._unsafeUnwrap()).toEqual({ link: "https://example.test" });
    else expect(result._unsafeUnwrapErr()).toMatchObject({ context: { stage: "strict" } });
    expect(requests.map((request) => request.model)).toEqual(["primary", "repair", "repair"]);
    expect(new Set(starts.map((row) => row.operationId)).size).toBe(1);
    expect(starts.map((row) => row.attribution)).toEqual([
      { kind: "user", userId: "alice" },
      { kind: "user", userId: "alice" },
      { kind: "user", userId: "alice" },
    ]);
  }
);

it.each([
  { repairModels: undefined, expected: ["primary", "primary", "second", "third"] },
  { repairModels: ["second", "third"], expected: ["primary", "second", "third", "second"] },
])("advances strict repairs through $expected", async ({ repairModels, expected }) => {
  const { ai, requests, starts } = generationFixture([
    '{"link":"initial"}',
    '{"link":"first repair"}',
    '{"link":"second repair"}',
    '{"link":"https://example.test"}',
  ]);
  const result = await ai.generateObject(
    {
      task: "structured",
      models: ["primary", "second", "third"],
      repairModels,
      repairBudget: 3,
      prompt: "Find a link",
      safeSchema: z.object({ link: z.string() }),
      strictSchema: z.object({ link: z.url() }),
    },
    { kind: "platform" }
  );
  expect(result._unsafeUnwrap()).toEqual({ link: "https://example.test" });
  expect(requests.map((request) => request.model)).toEqual(expected);
  expect(JSON.stringify(requests[3].messages)).toContain("second repair");
  expect(new Set(starts.map((row) => row.operationId)).size).toBe(1);
});

it("continues after the model that returned a repair and charges its fallback to the budget", async () => {
  const { ai, requests } = generationFixture([
    "report",
    '{"link":"initial"}',
    "malformed",
    '{"link":"still invalid"}',
    '{"link":"last invalid"}',
    '{"link":"https://over-budget.test"}',
  ]);
  const { main, extractor } = createSourcesPrompt("notes");
  const result = await ai.generateExtractedObject(
    {
      main,
      extractor: {
        ...extractor,
        repairModels: ["first", "second", "third"],
        adjustForHealth: false,
        repairBudget: 3,
      },
    },
    { kind: "platform" }
  );
  expect(result._unsafeUnwrapErr()).toMatchObject({ context: { stage: "strict" } });
  expect(requests.map((request) => request.model)).toEqual([
    "researcher",
    "parser",
    "first",
    "second",
    "third",
  ]);
});

it("commits notes before dispatch and checkpoints the final validated object once", async () => {
  const { ai, requests } = generationFixture([
    "notes",
    '{"link":"bad"}',
    '{"link":"https://ok.test"}',
  ]);
  const { main, extractor } = createSourcesPrompt("input");
  const saves: string[] = [];
  const result = await ai.generateExtractedObject(
    { main, extractor: { ...extractor, repairBudget: 1 } },
    { kind: "platform" },
    {
      async onTextGenerated({ text, metadata }) {
        await Promise.resolve();
        expect(requests).toHaveLength(1);
        expect(metadata.attempts[0]?.model).toBe("researcher");
        saves.push(text);
      },
      async onObjectGenerated({ object, metadata }) {
        expect(metadata.attempts.map((a) => a.model)).toEqual(["parser", "parser"]);
        saves.push(object.toUpperCase());
      },
    }
  );
  expect(result._unsafeUnwrap()).toBe("ok.test");
  expect(saves).toEqual(["notes", "OK.TEST"]);
});

it("halts on a failed checkpoint and resumes after strict failure using saved text", async () => {
  const actor = { kind: "platform" } as const;
  const prompt = createSourcesPrompt("input");
  const failed = generationFixture(["notes"]);
  const failure = await failed.ai.generateExtractedObject(prompt, actor, {
    onTextGenerated() {
      throw new Error("storage");
    },
  });
  expect(failure.isErr()).toBe(true);
  expect(failed.requests).toHaveLength(1);
  const first = generationFixture(["saved", '{"link":"bad"}']);
  let saved = "";
  const result = await first.ai.generateExtractedObject(prompt, actor, {
    onTextGenerated({ text }) {
      saved = text;
    },
  });
  expect(classifyAIFailure(result._unsafeUnwrapErr())).toBe("strict_validation");
  const resume = generationFixture(['{"link":"https://ok.test"}']);
  expect(
    (await resume.ai.generateObject({ ...prompt.extractor, prompt: saved }, actor))._unsafeUnwrap()
  ).toBe("ok.test");
  expect([...first.requests, ...resume.requests].map((r) => r.model)).toEqual([
    "researcher",
    "parser",
    "parser",
  ]);
  expect(resume.requests[0].messages).toContainEqual({ role: "user", content: "saved" });
});
