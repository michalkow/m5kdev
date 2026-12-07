export type AITask = "chat" | "structured" | "research";
export type TaskModelLists = Partial<Record<AITask, readonly string[]>>;

export const defaultTaskModels = {
  chat: ["openai/gpt-4.1-mini", "google/gemini-omni-1.2-flash"],
  structured: ["openai/gpt-4.1-mini", "google/gemini-omni-1.2-flash"],
  research: ["perplexity/sonar-pro", "perplexity/sonar"],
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
