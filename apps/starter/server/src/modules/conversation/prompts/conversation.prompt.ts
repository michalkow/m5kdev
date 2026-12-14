import { defineAgentPrompt } from "@m5kdev/backend/modules/ai/ai.prompt";

export const createConversationPrompt = defineAgentPrompt(() => ({
  task: "chat",
  observation: {
    task: "chat" as const,
    instruction: "Preserve preferences and decisions the user explicitly states.",
  },
  reflection: {
    task: "chat" as const,
    instruction: "Keep the latest decision when the user corrects an earlier one.",
  },
  instructions: "You are a helpful assistant for this starter app. Keep answers concise.",
}));
