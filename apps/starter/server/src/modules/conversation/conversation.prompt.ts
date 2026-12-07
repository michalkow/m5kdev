import { defineAgentPrompt } from "@m5kdev/backend/modules/ai/ai.prompt";

export const createConversationPrompt = defineAgentPrompt((_input: void) => ({
  task: "chat",
  observation: { task: "chat" as const },
  reflection: { task: "chat" as const },
  instructions: "You are a helpful assistant for this starter app. Keep answers concise.",
}));
