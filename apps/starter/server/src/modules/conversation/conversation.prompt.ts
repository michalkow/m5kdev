import { defineAgentPrompt } from "@m5kdev/backend/modules/ai/ai.prompt";

export const createConversationPrompt = defineAgentPrompt(() => ({
  task: "chat",
  observation: { task: "chat" as const },
  reflection: { task: "chat" as const },
  instructions: "You are a helpful assistant for this starter app. Keep answers concise.",
}));
