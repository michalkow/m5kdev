import { generateText, Output } from "ai";
import { type ZodType, z } from "zod";
import type { ModelSelection } from "./ai.models";
import { type ManagedModels, SafeOutputError } from "./ai.runtime";
import { createRepairPrompt } from "./ai-repair.prompt";

export type OutputPolicy<T extends ZodType> = (
  | { safeSchema: T; strictSchema?: never }
  | { safeSchema: ZodType; strictSchema: T }
) & { repairBudget?: number; repairModels?: readonly string[] };

function safeOnly<T extends ZodType>(
  policy: OutputPolicy<T>
): policy is Extract<OutputPolicy<T>, { safeSchema: T; strictSchema?: never }> {
  return policy.strictSchema === undefined;
}
export class StrictOutputError extends Error {
  constructor(public readonly issues: z.core.$ZodIssue[]) {
    super("AI output passed the safe schema and failed strict validation");
  }
}

export function repairBudget(value = 0): number {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Invalid repair budget");
  return value;
}

export async function validateOutput<T extends ZodType>(
  runtime: ManagedModels,
  policy: ModelSelection & OutputPolicy<T>,
  taskContext: unknown,
  initial: unknown,
  abortSignal?: AbortSignal
): Promise<z.output<T>> {
  let remaining = repairBudget(policy.repairBudget);
  let value = initial;
  let repairOrder: Set<string> | undefined;
  for (;;) {
    if (safeOnly<T>(policy)) {
      try {
        return await z.parseAsync<T>(policy.safeSchema, value);
      } catch (error) {
        throw new SafeOutputError(error);
      }
    }
    const safe = await policy.safeSchema.safeParseAsync(value);
    if (!safe.success) throw new SafeOutputError(safe.error);
    const strict = await policy.strictSchema.safeParseAsync(safe.data);
    if (strict.success) return strict.data;
    const failure = new StrictOutputError(strict.error.issues);
    if (!remaining) throw failure;
    repairOrder ??= new Set(
      runtime.resolveSelection({ ...policy, models: policy.repairModels ?? policy.models }).baseline
    );
    const models = repairOrder;
    const prompt = createRepairPrompt({
      selection: {
        task: policy.task,
        models: [...models],
        primaryRetries: policy.primaryRetries,
        adjustForHealth: policy.adjustForHealth,
      },
      taskContext,
      safeValue: safe.data,
      issues: strict.error.issues,
    });
    try {
      const result = await generateText({
        model: runtime.language(
          prompt,
          {
            safeSchema: policy.safeSchema,
            spendRepairAttempt(model) {
              // Keep transport retries and fallbacks in this dispatch. Rotate only the next prompt.
              models.delete(model);
              models.add(model);
              remaining--;
              return remaining === 0 ? failure : undefined;
            },
          },
          runtime.current(),
          "structured.repair"
        ),
        system: prompt.system,
        prompt: prompt.prompt,
        output: Output.object({ schema: policy.safeSchema }),
        maxRetries: 0,
        abortSignal,
      });
      value = result.output;
    } catch (error) {
      if (error instanceof SafeOutputError && remaining > 0) continue;
      throw error;
    }
  }
}
