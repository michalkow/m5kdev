import type { Mastra } from "@mastra/core";
import { createTool } from "@mastra/core/tools";
import type { PgVector } from "@mastra/pg";
import { embedMany } from "ai";
import { z } from "zod";
import { createManagedAgent, managedAgentOptions } from "../ai/ai.mastra";
import type { AIAttribution } from "../ai/ai.runtime";
import type { AIService } from "../ai/ai.service";
import { PgSupportDocumentationSearch, type SupportSearchConfig } from "./support.search";
import type { SupportConfig, SupportUsageOwner } from "./support.types";
import { createSupportAnswerPrompt } from "./support-answer.prompt";
import { createSupportDetectionPrompt } from "./support-detection.prompt";
import { createSupportTranslationPrompt } from "./support-translation.prompt";
export interface SupportModels {
  translation?: { model: string; languages: readonly string[] };
  assistant?: { model: string; search: SupportSearchConfig; maxSteps?: number };
}
function supportAttribution({ userId, organizationId }: SupportUsageOwner): AIAttribution {
  if (userId) return { kind: "user", userId, organizationId };
  return organizationId ? { kind: "organization", organizationId } : { kind: "platform" };
}
/** Adapts the existing AI service; Support owns all retries and usage reservations. */
export function createSupportProviders({
  ai,
  models,
  vectors,
}: {
  ai: Pick<AIService<Mastra>, "generateObject" | "models">;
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
            answer: (input) =>
              ai.models.operation(supportAttribution(input), "support.answer", async () => {
                const prompt = createSupportAnswerPrompt(input, assistant.model);
                const agent = createManagedAgent(
                  ai.models,
                  {
                    id: "support-documentation",
                    name: "Support documentation assistant",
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
                  },
                  prompt
                );
                const result = await agent.generate(prompt.prompt, {
                  ...managedAgentOptions(ai.models, agent, {}, prompt.safeSchema),
                  abortSignal: input.signal,
                  maxSteps: assistant.maxSteps ?? 6,
                  maxProcessorRetries: 0,
                  prepareStep: async ({ stepNumber }) => {
                    if (stepNumber > 0) await input.reserveStep();
                  },
                  structuredOutput: { schema: prompt.safeSchema, errorStrategy: "strict" },
                });
                return prompt.safeSchema.parse(result.object);
              }),
          },
        }
      : {}),
  };
}
