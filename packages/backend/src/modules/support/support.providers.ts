import { createHash } from "node:crypto";
import type { Mastra } from "@mastra/core";
import { createTool } from "@mastra/core/tools";
import type { PgVector } from "@mastra/pg";
import { embedMany } from "ai";
import { z } from "zod";
import { createManagedAgent } from "../ai/ai.mastra";
import type { AIAttribution } from "../ai/ai.runtime";
import type { AIService } from "../ai/ai.service";
import {
  type SupportInstructions,
  supportAnswerVersion,
  supportInstructionsSchema,
} from "./support.config";
import { PgSupportDocumentationSearch, type SupportSearchConfig } from "./support.search";
import type { SupportConfig, SupportUsageOwner } from "./support.types";
import { createSupportAnswerPrompt } from "./support-answer.prompt";
import { createSupportDetectionPrompt } from "./support-detection.prompt";
import { createSupportTranslationPrompt } from "./support-translation.prompt";
export interface SupportModels {
  translation?: { model: string; languages: readonly string[] };
  assistant?: {
    model: string;
    search: SupportSearchConfig;
    maxSteps?: number;
    /** A string extends the built-in system prompt. Use { override: text } to replace it. */
    instructions?: SupportInstructions;
  };
}

function instructionMetadata(instructions?: SupportInstructions) {
  if (instructions === undefined) return undefined;
  const append = typeof instructions === "string";
  const text = append ? instructions : instructions.override;
  const version = append ? `${supportAnswerVersion}+append` : "support-answer-override";
  const digest = createHash("sha256").update(text).digest("hex");
  return { version: `${version}:${digest}`, characters: text.length };
}

function supportAttribution({ userId, organizationId }: SupportUsageOwner): AIAttribution {
  if (userId) return { kind: "user", userId, organizationId };
  return organizationId ? { kind: "organization", organizationId } : { kind: "platform" };
}
/** Support reserves case work and tool steps. The AI service meters provider dispatches. */
export function createSupportProviders({
  ai,
  models,
  vectors,
}: {
  ai: Pick<AIService<Mastra>, "generateObject" | "agentObject" | "models">;
  models: SupportModels;
  vectors?: PgVector;
}): Pick<SupportConfig, "translation" | "assistant"> & { search?: PgSupportDocumentationSearch } {
  const translation = models.translation;
  const assistant = models.assistant;
  const instructions = supportInstructionsSchema.optional().parse(assistant?.instructions);
  if (assistant && !vectors)
    throw new Error(
      "Support semantic search requires AIModule.vectorStore and a provisioned documentation index"
    );
  return {
    ...(assistant && vectors
      ? {
          search: new PgSupportDocumentationSearch({
            ...assistant.search,
            vectors,
            embed: async (input) => {
              const { texts, signal, purpose } = input;
              const feature = "support.documentation." + purpose;
              const dispatch = async () =>
                (
                  await embedMany({
                    model: ai.models.embedding(assistant.search.embeddingModel, feature),
                    values: [...texts],
                    abortSignal: signal,
                    maxRetries: 0,
                    maxParallelCalls: 1,
                  })
                ).embeddings;
              return ai.models.operation(
                input.purpose === "query" ? supportAttribution(input.owner) : { kind: "platform" },
                feature,
                dispatch
              );
            },
          }),
        }
      : {}),
    ...(translation
      ? {
          translation: {
            id: translation.model,
            languages: translation.languages,
            translate: async (input) => {
              const result = await ai.generateObject(
                createSupportTranslationPrompt(input, translation.model),
                supportAttribution(input)
              );
              if (result.isErr()) throw result.error;
              return result.value;
            },
            detect: async (input) => {
              const result = await ai.generateObject(
                createSupportDetectionPrompt(
                  { ...input, languages: translation.languages },
                  translation.model
                ),
                supportAttribution(input)
              );
              if (result.isErr()) throw result.error;
              return result.value;
            },
          },
        }
      : {}),
    ...(assistant
      ? {
          assistant: {
            id: assistant.model,
            instructionMetadata: instructionMetadata(instructions),
            answer: async (input) => {
              const prompt = createSupportAnswerPrompt(input, assistant.model, instructions);
              const agent = createManagedAgent(
                ai.models,
                {
                  id: "support.answer",
                  name: "Support documentation assistant",
                  tools: {
                    searchDocumentation: createTool({
                      id: "searchDocumentation",
                      description: prompt.toolDescriptions.searchDocumentation,
                      inputSchema: z.object({ query: z.string().trim().min(1).max(1000) }),
                      execute: ({ query }) => input.documentation.search(query),
                    }),
                    readDocumentation: createTool({
                      id: "readDocumentation",
                      description: prompt.toolDescriptions.readDocumentation,
                      inputSchema: z.object({
                        documentId: z.string(),
                        offset: z.number().int().min(0).optional(),
                      }),
                      execute: ({ documentId, offset }) =>
                        input.documentation.read(documentId, offset),
                    }),
                  },
                },
                prompt
              );
              const result = await ai.agentObject(
                agent,
                prompt.prompt,
                supportAttribution(input),
                { safeSchema: prompt.safeSchema },
                {
                  abortSignal: input.signal,
                  maxSteps: assistant.maxSteps ?? 6,
                  beforeStep: async (stepNumber) => {
                    if (stepNumber > 0) await input.reserveStep();
                  },
                }
              );
              if (result.isErr()) throw result.error;
              return result.value;
            },
          },
        }
      : {}),
  };
}
