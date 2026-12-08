import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { z } from "zod";
import { AiUsageRepository } from "../ai.repository";
import type { AttemptStart } from "../ai.runtime";
import { AIService } from "../ai.service";

jest.mock("@mastra/rag", () => ({ MDocument: class {} }));
jest.mock("@mastra/ai-sdk", () => ({ toAISdkStream: jest.fn() }));

it.each([true, false])(
  "preserves the strict failure through malformed repair output (recover=%s)",
  async (recover) => {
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
                    content:
                      body.model === "primary"
                        ? '{"link":"invalid"}'
                        : recover && calls.length === 3
                          ? '{"link":"https://example.test"}'
                          : "broken JSON",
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
        repairBudget: 2,
        prompt: "Find a link",
        safeSchema: z.object({ link: z.string() }),
        strictSchema: z.object({ link: z.url() }),
      },
      { kind: "user", userId: "alice" }
    );
    if (recover) expect(result._unsafeUnwrap()).toEqual({ link: "https://example.test" });
    else expect(result._unsafeUnwrapErr()).toMatchObject({ context: { stage: "strict" } });
    expect(calls).toEqual(["primary", "repair", "repair"]);
    expect(new Set(starts.map((row) => row.operationId)).size).toBe(1);
    expect(starts.map((row) => row.attribution)).toEqual([
      { kind: "user", userId: "alice" },
      { kind: "user", userId: "alice" },
      { kind: "user", userId: "alice" },
    ]);
  }
);
