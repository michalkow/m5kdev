import type { Mastra } from "@mastra/core";
import { Agent } from "@mastra/core/agent";
import { createTool } from "@mastra/core/tools";
import type { PgVector } from "@mastra/pg";
import { embedMany } from "ai";
import { z } from "zod";
import type { AIService } from "../ai/ai.service";
import { PgSupportDocumentationSearch, type SupportSearchConfig } from "./support.search";
import type { SupportConfig } from "./support.types";
import { createSupportAnswerPrompt } from "./support-answer.prompt";
import { createSupportDetectionPrompt } from "./support-detection.prompt";
import { createSupportTranslationPrompt } from "./support-translation.prompt";
export interface SupportModels {
  translation?: { model: string; languages: readonly string[] };
  assistant?: { model: string; search: SupportSearchConfig; maxSteps?: number };
}
/** Adapts the existing AI service; Support owns all retries and usage reservations. */
export function createSupportProviders({
  ai,
  models,
  vectors,
}: {
  ai: Pick<AIService<Mastra>, "generateObject" | "prepareModel" | "prepareEmbeddingModel">;
  models: SupportModels;
  vectors?: PgVector;
}): Pick<SupportConfig, "translation" | "assistant"> & { search?: PgSupportDocumentationSearch } {
  const translation = models.translation;
  const assistant = models.assistant;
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
            embed: async ({ texts, signal }) =>
              (
                await embedMany({
                  model: ai.prepareEmbeddingModel(assistant.search.embeddingModel),
                  values: [...texts],
                  abortSignal: signal,
                  maxRetries: 0,
                  maxParallelCalls: 1,
                })
              ).embeddings,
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
                createSupportTranslationPrompt(input, translation.model)
              );
              if (result.isErr()) throw result.error;
              return result.value;
            },
            detect: async (input) => {
              const result = await ai.generateObject(
                createSupportDetectionPrompt(
                  { ...input, languages: translation.languages },
                  translation.model
                )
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
            answer: async (input) => {
              const { instructions, prompt, schema } = createSupportAnswerPrompt(input);
              const agent = new Agent({
                id: "support-documentation",
                name: "Support documentation assistant",
                instructions,
                model: [{ model: ai.prepareModel(assistant.model), maxRetries: 0 }],
                tools: {
                  searchDocumentation: createTool({
                    id: "searchDocumentation",
                    description:
                      "Find relevant published product guides by meaning. Reformulate the query when needed.",
                    inputSchema: z.object({ query: z.string().trim().min(1).max(1000) }),
                    execute: ({ query }) => input.documentation.search(query),
                  }),
                  readDocumentation: createTool({
                    id: "readDocumentation",
                    description:
                      "Read a guide returned by searchDocumentation. Continue with nextOffset for longer guides.",
                    inputSchema: z.object({
                      documentId: z.string(),
                      offset: z.number().int().min(0).optional(),
                    }),
                    execute: ({ documentId, offset }) =>
                      input.documentation.read(documentId, offset),
                  }),
                },
              });
              const result = await agent.generate(prompt, {
                abortSignal: input.signal,
                maxSteps: assistant.maxSteps ?? 6,
                maxProcessorRetries: 0,
                modelSettings: { maxOutputTokens: input.maxOutputCharacters },
                prepareStep: async ({ stepNumber }) => {
                  if (stepNumber > 0) await input.reserveStep();
                },
                structuredOutput: { schema, errorStrategy: "strict" },
              });
              return schema.parse(result.object);
            },
          },
        }
      : {}),
  };
}
