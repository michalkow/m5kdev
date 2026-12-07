import { defineAgentPrompt } from "@m5kdev/backend/modules/ai/ai.prompt";

export const createConversationPrompt = defineAgentPrompt((_input: void) => ({
  task: "chat",
  instructions: "You are a helpful assistant for this starter app. Keep answers concise.",
}));
