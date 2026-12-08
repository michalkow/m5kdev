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
    { async start() {}, async finish() {} }
  );
  const calls = jest.spyOn(models, "language");
  const safeSchema = z.object({ url: z.string() });
  const strictSchema = z.object({ url: z.url() });
  const value = await models.operation({ kind: "platform" }, "link", () =>
    validateOutput(
      models,
      {
        task: "structured",
        safeSchema,
        strictSchema,
        repairBudget: 1,
        repairModels: ["repair"],
        adjustForHealth: false,
      },
      "Find the source",
      { url: "broken" }
    )
  );
  expect(value).toEqual({ url: "https://example.test" });
  expect(calls.mock.calls[0]?.[0]).toMatchObject({ models: ["repair"], adjustForHealth: false });
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toContain("Find the source");
  expect(bodies[0]).toContain("invalid_format");
  expect(bodies[0]).toContain("broken");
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
