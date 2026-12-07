import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { z } from "zod";
import { AiUsageRepository } from "../ai.repository";
import type { AttemptStart } from "../ai.runtime";
import { AIService } from "../ai.service";

jest.mock("@mastra/rag", () => ({ MDocument: class {} }));
jest.mock("@mastra/ai-sdk", () => ({ toAISdkStream: jest.fn() }));

it("attributes direct object generation and its tool-free repair to the same operation", async () => {
  const starts: AttemptStart[] = [];
  const journal = Object.assign(Object.create(AiUsageRepository.prototype), {
    async start(row: AttemptStart) {
      starts.push(row);
    },
    async finish() {},
  });
  const calls: string[] = [];
  const service = new AIService(
    { aiUsage: journal },
    {},
    {
      openrouter: createOpenRouter({
        apiKey: "fake",
        fetch: async (_url, init) => {
          const body = JSON.parse(String(init?.body));
          calls.push(body.model);
          return Response.json({
            id: "g",
            model: body.model,
            choices: [
              {
                message: {
                  role: "assistant",
                  content: JSON.stringify({
                    link: body.model === "repair" ? "https://example.test" : "invalid",
                  }),
                },
                finish_reason: "stop",
              },
            ],
          });
        },
      }),
    }
  );
  const result = await service.generateObject(
    {
      task: "structured",
      models: ["primary"],
      repairModels: ["repair"],
      repairBudget: 1,
      prompt: "Find a link",
      safeSchema: z.object({ link: z.string() }),
      strictSchema: z.object({ link: z.url() }),
    },
    { kind: "user", userId: "alice" }
  );
  expect(result._unsafeUnwrap()).toEqual({ link: "https://example.test" });
  expect(calls).toEqual(["primary", "repair"]);
  expect(new Set(starts.map((row) => row.operationId)).size).toBe(1);
  expect(starts.map((row) => row.attribution)).toEqual([
    { kind: "user", userId: "alice" },
    { kind: "user", userId: "alice" },
  ]);
});
