import type { AIService } from "@m5kdev/backend/modules/ai/ai.service";
import type { Mastra } from "@mastra/core";
import { createExtractLinksPrompt } from "./modules/conversation/prompts/conversation.extract-links.prompt";

async function main() {
  const notes = process.argv.slice(2).join(" ").trim();
  if (!notes) throw new Error('Usage: pnpm ai:extract-links "notes containing links"');
  if (!process.env.OPENROUTER_API_KEY?.trim())
    throw new Error("Set OPENROUTER_API_KEY in apps/shared/.env");

  const { builtBackendApp } = await import("./app.js");
  try {
    const ai: AIService<Mastra> = builtBackendApp.modules.ai.services.ai;
    const result = await ai.generateObject(createExtractLinksPrompt(notes), { kind: "platform" });
    if (result.isErr()) throw result.error;
    console.log(JSON.stringify(result.value, null, 2));
  } finally {
    await builtBackendApp.shutdown();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
