import { z } from "zod";
import { createGeneratePromptParams, Prompt } from "../ai.prompt";

it("keeps context, generation schema and strict rule together in a synchronous factory", () => {
  const safeSchema = z.object({ link: z.string() });
  const createLinkPrompt = createGeneratePromptParams((topic: string) => ({
    task: "structured",
    safeSchema,
    strictSchema: safeSchema.extend({ link: z.url() }),
    prompt: new Prompt<{ topic: string }>(" Find {{topic}} ").compile({ topic }),
  }));
  const options = createLinkPrompt("sources");
  expect(options.prompt).toBe("Find sources");
  expect(options.safeSchema.safeParse({ link: "missing" }).success).toBe(true);
  expect(options.strictSchema.safeParse({ link: "missing" }).success).toBe(false);
});
