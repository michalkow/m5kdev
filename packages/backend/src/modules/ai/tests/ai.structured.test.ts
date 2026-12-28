import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { z } from "zod";
import { ManagedModels } from "../ai.runtime";
import { validateOutput } from "../ai.structured";

it("repairs only a safe object failing an essential local URL check", async () => {
  const bodies: string[] = [];
  const models = new ManagedModels(
    createOpenRouter({
      apiKey: "test",
      fetch: async (_url, init) => {
        bodies.push(String(init?.body));
        if (bodies.length === 1)
          return Response.json({ error: { code: 503, message: "offline" } }, { status: 503 });
        return Response.json({
          id: "g",
          model: "m",
          choices: [
            {
              message: { role: "assistant", content: '{"url":"https://example.test"}' },
              finish_reason: "stop",
            },
          ],
        });
      },
    }),
    { async start() {}, async finish() {} },
    { modelFailureThreshold: 1 }
  );
  const safeSchema = z.object({ url: z.string() });
  const strictSchema = z.object({ url: z.url() });
  const repair = (adjustForHealth: boolean) =>
    models.operation({ kind: "platform" }, "link", () =>
      validateOutput<typeof strictSchema>(
        models,
        {
          task: "structured",
          safeSchema,
          strictSchema,
          repairBudget: 1,
          repairModels: ["repair", "fallback"],
          adjustForHealth,
        },
        "Find the source",
        { url: "broken" }
      )
    );
  await expect(repair(true)).rejects.toThrow("strict validation");
  await expect(repair(true)).resolves.toEqual({ url: "https://example.test" });
  await expect(repair(false)).resolves.toEqual({ url: "https://example.test" });
  expect(bodies.map((body) => JSON.parse(body).model)).toEqual(["repair", "fallback", "repair"]);
  expect(bodies[2]).toContain("Find the source");
  expect(bodies[2]).toContain("invalid_format");
  expect(bodies[2]).toContain("broken");
});

it("reports strict failure without a repair and distinguishes malformed structure", async () => {
  const models = new ManagedModels(createOpenRouter({ apiKey: "test" }), {
    async start() {
      throw Error("unexpected dispatch");
    },
    async finish() {},
  });
  const schema = {
    task: "structured" as const,
    safeSchema: z.object({ url: z.string() }),
    strictSchema: z.object({ url: z.url() }),
  };
  await expect(validateOutput(models, schema, "source", { url: "broken" })).rejects.toThrow(
    "strict validation"
  );
  await expect(validateOutput(models, schema, "source", { url: 2 })).rejects.toThrow("safe schema");
});

it.each([0, 1])(
  "retains strict issues when the last repair returns 503 (primaryRetries=%i)",
  async (primaryRetries) => {
    const calls = jest.fn(async () =>
      Response.json({ error: { code: 503, message: "unavailable" } }, { status: 503 })
    );
    const models = new ManagedModels(createOpenRouter({ apiKey: "test", fetch: calls }), {
      async start() {},
      async finish() {},
    });
    await expect(
      models.operation({ kind: "platform" }, "link", () =>
        validateOutput(
          models,
          {
            task: "structured",
            models: ["repair"],
            primaryRetries,
            repairBudget: 1,
            safeSchema: z.object({ url: z.string() }),
            strictSchema: z.object({ url: z.url() }),
          },
          "Find a link",
          { url: "broken" }
        )
      )
    ).rejects.toMatchObject({ issues: [expect.objectContaining({ path: ["url"] })] });
    expect(calls).toHaveBeenCalledTimes(1);
  }
);

it.each(["authentication", "accounting", "cancellation"])(
  "preserves a terminal %s error on the last repair attempt",
  async (source) => {
    const controller = new AbortController();
    const accountingError = Object.assign(new Error("ledger offline"), { statusCode: 503 });
    const fetch = jest.fn(async () => {
      if (source === "cancellation") {
        controller.abort();
        throw controller.signal.reason;
      }
      return Response.json({ error: { code: 401, message: "invalid key" } }, { status: 401 });
    });
    const models = new ManagedModels(createOpenRouter({ apiKey: "test", fetch }), {
      async start() {
        if (source === "accounting") throw accountingError;
      },
      async finish() {},
    });
    const result = models.operation({ kind: "platform" }, "link", () =>
      validateOutput(
        models,
        {
          task: "structured",
          models: ["first", "second"],
          repairBudget: 1,
          safeSchema: z.string(),
          strictSchema: z.url(),
        },
        "Find a link",
        "broken",
        controller.signal
      )
    );
    if (source === "accounting") await expect(result).rejects.toBe(accountingError);
    else if (source === "authentication")
      await expect(result).rejects.toMatchObject({ statusCode: 401 });
    else await expect(result).rejects.toMatchObject({ name: "AbortError" });
    expect(fetch).toHaveBeenCalledTimes(source === "accounting" ? 0 : 1);
  }
);
