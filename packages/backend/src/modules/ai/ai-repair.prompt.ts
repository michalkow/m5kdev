import type { ModelSelection } from "./ai.models";
import { defineAgentPrompt } from "./ai.prompt";

export const createRepairPrompt = defineAgentPrompt(
  (input: {
    selection: ModelSelection;
    taskContext: unknown;
    safeValue: unknown;
    issues: unknown;
  }) => ({
    ...input.selection,
    instructions:
      "Correct the supplied value. The generation schema describes its structure. The application also validates additional strict requirements that were not supplied in that schema. Use the validation issues to satisfy those requirements and return the corrected value.",
    prompt: JSON.stringify({
      originalTask: input.taskContext,
      value: input.safeValue,
      validationIssues: input.issues,
    }),
  })
);
