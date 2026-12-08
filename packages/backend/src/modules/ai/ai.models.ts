export type AITask = "chat" | "structured" | "research";
export type TaskModelLists = Partial<Record<AITask, readonly string[]>>;

export const defaultTaskModels = {
  chat: ["openai/gpt-6-luna", "z-ai/glm-5.3"],
  structured: ["deepseek/deepseek-v4.1-flash-1017", "z-ai/glm-5.3-flash"],
  research: ["moonshotai/kimi-k3.1-pro", "z-ai/glm-5.4"],
} as const satisfies Record<AITask, readonly string[]>;

export type ModelSelection = {
  task: AITask;
  models?: readonly string[];
  primaryRetries?: number;
  adjustForHealth?: boolean;
};

export function resolveTaskModels(
  selection: ModelSelection,
  defaults: TaskModelLists = {}
): string[] {
  const models = selection.models ?? defaults[selection.task] ?? defaultTaskModels[selection.task];
  if (!models.length || models.some((id) => !id.trim()))
    throw new Error("Specify at least one valid model ID");
  return [...new Set(models)];
}
