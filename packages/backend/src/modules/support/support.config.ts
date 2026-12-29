import { z } from "zod";
import type { SupportGuestConfig } from "./support.types";

export const supportAnswerVersion = "support-answer-v3";

const instructionText = z.string().regex(/\S/, "Support instructions must contain text");
export const supportInstructionsSchema = z.union([
  instructionText,
  z.strictObject({ override: instructionText }),
]);
export type SupportInstructions = z.infer<typeof supportInstructionsSchema>;

/** Configuration boundary; provider secrets remain in the owning AI/app composition. */
export const supportConfigSchema = z.object({
  guest: z
    .object({
      products: z.record(
        z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/),
        z.object({
          experienceId: z.string().min(1).max(100),
          allowedOrigins: z
            .array(z.url().refine((value) => new URL(value).origin === value))
            .min(1),
        })
      ),
      sessionDays: z.number().int().min(1).max(365).optional(),
      maxSessionsPerHour: z.number().int().min(1).max(10000).optional(),
      maxSessionsPerClientHour: z.number().int().min(1).max(100).optional(),
    })
    .optional(),
  maxAttachments: z.number().int().min(1).max(50).optional(),
  maxFileBytes: z
    .number()
    .int()
    .min(1)
    .max(50 * 1024 * 1024)
    .optional(),
  retentionDays: z.number().int().min(1).max(36500).optional(),
  locales: z.array(z.string().min(2).max(35)).min(1).optional(),
  translation: z
    .object({
      id: z.string().min(1),
      languages: z.array(z.string().min(2).max(35)).min(1),
      translate: z.custom((value) => typeof value === "function"),
      detect: z.custom((value) => typeof value === "function").optional(),
    })
    .optional(),
  assistant: z
    .object({
      id: z.string().min(1),
      instructionMetadata: z
        .object({ version: z.string().min(1), characters: z.number().int().positive() })
        .optional(),
      answer: z.custom((value) => typeof value === "function"),
    })
    .optional(),
  documentation: z
    .object({
      applicationVersion: z.string().min(1).max(100),
      allowedOrigins: z
        .array(
          z
            .url()
            .refine(
              (value) => new URL(value).origin === value,
              "Use a canonical origin without a path or trailing slash"
            )
        )
        .min(1),
      manifestPath: z.string().min(1).optional(),
      search: z
        .object({
          index: z.custom((value) => typeof value === "function"),
          search: z.custom((value) => typeof value === "function"),
        })
        .optional(),
    })
    .optional(),
  models: z
    .object({
      assistant: z
        .object({
          model: z.string().trim().min(1),
          instructions: supportInstructionsSchema.optional(),
          maxSteps: z.number().int().min(2).max(10).optional(),
          search: z.object({
            embeddingModel: z.string().trim().min(1),
            indexName: z.string().regex(/^mastra_[a-z0-9_]+$/),
            maxNewChunks: z.number().int().min(1).max(4096),
          }),
        })
        .optional(),
      translation: z
        .object({ model: z.string().trim().min(1), languages: z.array(z.string().min(2)).min(1) })
        .optional(),
    })
    .optional(),
});

/** Product names come from requests; inherited Object members are never configured intakes. */
export function getSupportGuestProduct({
  config,
  product,
}: {
  readonly config?: SupportGuestConfig;
  readonly product: string;
}): SupportGuestConfig["products"][string] | undefined {
  return config && Object.hasOwn(config.products, product) ? config.products[product] : undefined;
}
