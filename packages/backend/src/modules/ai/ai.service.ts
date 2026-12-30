import { OPENAI_TEXT_EMBEDDING_3_SMALL } from "@m5kdev/commons/modules/ai/ai.constants";
import { arrayToPseudoXML } from "@m5kdev/commons/modules/ai/ai.utils";

// The pinned adapter ESM entry imports smoothStream, which Core 1.51 does not export.
import mastraSdk = require("@mastra/ai-sdk");

import type { Mastra } from "@mastra/core";
import type { Agent } from "@mastra/core/agent";
import type { FullOutput, MastraModelOutput } from "@mastra/core/stream";
import { MDocument } from "@mastra/rag";
import type { OpenRouterProvider } from "@openrouter/ai-sdk-provider";
import {
  convertToModelMessages,
  embed,
  embedMany,
  type GenerateImageResult,
  generateImage,
  generateText,
  type ModelMessage,
  Output,
  type UIMessage,
} from "ai";
import { err, ok } from "neverthrow";
import type Replicate from "replicate";
import { type ZodType, z } from "zod";
import { ServerError } from "../../utils/errors";
import { isServerResult } from "../../utils/result";
import type { RequiredServiceActor } from "../base/base.actor";
import type { ServerResult, ServerResultAsync } from "../base/base.dto";
import { BaseService } from "../base/base.service";
import type { AIAllowanceService, AllowanceDefaults } from "./ai.allowances";
import { agentPolicy, managedAgentOptions, type NativeAgentOptions } from "./ai.mastra";
import type { ModelSelection } from "./ai.models";
import type { AiUsageRepository, AiVectorRepository } from "./ai.repository";
import {
  type AIAttribution,
  ManagedModels,
  type RuntimeOptions,
  SafeOutputError,
  type StageMetadata,
} from "./ai.runtime";
import {
  type OutputPolicy,
  repairBudget,
  StrictOutputError,
  validateOutput,
} from "./ai.structured";
import type { IdeogramV3GenerateInput, IdeogramV3GenerateOutput } from "./ideogram/ideogram.dto";
import type { IdeogramService } from "./ideogram/ideogram.service";

type GenerateTextParams = Parameters<typeof generateText>[0];
type GenerateTextInput =
  | { prompt: string; messages?: never }
  | { messages: ModelMessage[]; prompt?: never };
export type AIServiceGenerateImageParams = Omit<
  Parameters<typeof generateImage>[0],
  "model" | "maxRetries"
> & { model: string };
type GenerationSettings = Omit<
  GenerateTextParams,
  "prompt" | "messages" | "model" | "output" | "maxRetries" | "prepareStep" | "abortSignal"
> &
  ModelSelection;

export type AIServiceGenerateTextParams = GenerationSettings &
  GenerateTextInput & { abortSignal?: AbortSignal; removeMDash?: boolean };

export type AIServiceGenerateObjectParams<T extends ZodType> = GenerationSettings &
  GenerateTextInput &
  OutputPolicy<T> & { abortSignal?: AbortSignal };

export type AIServiceGenerateExtractedObjectParams<T extends ZodType> = {
  main: GenerationSettings & GenerateTextInput & { removeMDash?: boolean; abortSignal?: never };
  extractor: GenerationSettings &
    OutputPolicy<T> & { system: string; prompt?: never; messages?: never; abortSignal?: never };
  abortSignal?: AbortSignal;
};

export type ExtractionHooks<T> = {
  onTextGenerated?: (stage: { text: string; metadata: StageMetadata }) => unknown;
  onObjectGenerated?: (stage: { object: T; metadata: StageMetadata }) => unknown;
};

export type AIServiceOptions = RuntimeOptions & { allowances?: AllowanceDefaults };

function readAgentMemory(agent: unknown): unknown | Promise<unknown> | undefined {
  if (typeof agent !== "object" || agent === null) return undefined;
  if (!("getMemory" in agent)) return undefined;
  const getMemory = Reflect.get(agent, "getMemory");
  if (typeof getMemory !== "function") return undefined;
  return getMemory.call(agent);
}

async function memoryThreadExists(params: {
  memory: unknown;
  threadId: string;
  resourceId: string;
}): Promise<boolean> {
  if (typeof params.memory !== "object" || params.memory === null) return false;
  const getThreadById = Reflect.get(params.memory, "getThreadById");
  if (typeof getThreadById !== "function") return true;
  const thread: unknown = await getThreadById.call(params.memory, { threadId: params.threadId });
  if (thread === null) return false;
  if (
    typeof thread !== "object" ||
    !("resourceId" in thread) ||
    thread.resourceId !== params.resourceId
  ) {
    throw new ServerError({
      code: "NOT_FOUND",
      layer: "service",
      layerName: "AIService",
      message: "Thread not found",
    });
  }
  return true;
}

async function recallMemoryMessages(params: {
  memory: unknown;
  threadId: string;
  resourceId: string;
}): Promise<unknown[]> {
  if (typeof params.memory !== "object" || params.memory === null) return [];
  if (!(await memoryThreadExists(params))) return [];
  const recall = Reflect.get(params.memory, "recall");
  if (typeof recall !== "function") return [];
  const result: unknown = await recall.call(params.memory, {
    threadId: params.threadId,
    resourceId: params.resourceId,
  });
  if (typeof result !== "object" || result === null) return [];
  if (!("messages" in result) || !Array.isArray(result.messages)) return [];
  return result.messages;
}

function textPartFromUnknown(part: unknown): { type: "text"; text: string } | undefined {
  if (typeof part !== "object" || part === null) return undefined;
  if (!("type" in part) || part.type !== "text") return undefined;
  if (!("text" in part) || typeof part.text !== "string") return undefined;
  return { type: "text", text: part.text };
}

function toUiMessages(recalled: readonly unknown[]): UIMessage[] {
  const messages: UIMessage[] = [];
  for (const item of recalled) {
    if (typeof item !== "object" || item === null) continue;
    const id = "id" in item && typeof item.id === "string" ? item.id : undefined;
    const role =
      "role" in item && (item.role === "user" || item.role === "assistant") ? item.role : undefined;
    if (!id || !role) continue;
    const parts: UIMessage["parts"] = [];
    const content = "content" in item ? item.content : undefined;
    if (typeof content === "string") {
      parts.push({ type: "text", text: content });
    } else if (
      typeof content === "object" &&
      content !== null &&
      "parts" in content &&
      Array.isArray(content.parts)
    ) {
      for (const part of content.parts) {
        const textPart = textPartFromUnknown(part);
        if (textPart) parts.push(textPart);
      }
    }
    messages.push({ id, role, parts });
  }
  return messages;
}

function lastUserMessages(messages: UIMessage[]): UIMessage[] {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.role === "user") return [message];
  }
  return [];
}

export class AIService<MastraInstance extends Mastra> extends BaseService<
  { aiUsage?: AiUsageRepository; aiVector?: AiVectorRepository },
  { ideogram?: IdeogramService; allowances?: AIAllowanceService }
> {
  helpers = {
    arrayToPseudoXML,
  };

  private readonly runtime?: ManagedModels;
  mastra?: MastraInstance;
  openrouter?: OpenRouterProvider;
  replicate?: Replicate;
  options?: AIServiceOptions;
  constructor(
    repositories: { aiUsage?: AiUsageRepository; aiVector?: AiVectorRepository },
    services: { ideogram?: IdeogramService; allowances?: AIAllowanceService },
    libs: {
      mastra?: MastraInstance | ((models: ManagedModels) => MastraInstance);
      openrouter?: OpenRouterProvider;
      replicate?: Replicate;
    },
    options?: AIServiceOptions
  ) {
    super(repositories, services);

    this.openrouter = libs.openrouter;
    this.replicate = libs.replicate;
    this.options = options;
    if (options?.allowances && !services.allowances)
      throw new Error("AI allowance configuration requires the allowance service");
    if (libs.openrouter && repositories.aiUsage) {
      this.runtime = new ManagedModels(
        libs.openrouter,
        repositories.aiUsage,
        options,
        services.allowances?.admit.bind(services.allowances),
        (error, attemptId) =>
          this.logger.error({ label: "AI accounting finalization failed", error, attemptId })
      );
    }
    this.mastra = typeof libs.mastra === "function" ? libs.mastra(this.models) : libs.mastra;
  }

  get models(): ManagedModels {
    if (!this.runtime) throw new Error("OpenRouter and durable AI accounting must be configured");
    return this.runtime;
  }

  // #region: Utils
  getMastra(): MastraInstance {
    if (!this.mastra) throw new Error("Mastra is not available");
    return this.mastra;
  }

  async recallThreadMessages(params: {
    actor: RequiredServiceActor<"user">;
    agentId: string;
    threadId: string;
  }): ServerResultAsync<{ messages: UIMessage[]; memory: boolean }> {
    const resolved = this.resolveRegisteredAgent({
      agentId: params.agentId,
      threadId: params.threadId,
      userId: params.actor.userId,
    });
    if (resolved.isErr()) return err(resolved.error);

    const memory = await readAgentMemory(resolved.value);
    if (!memory) {
      return ok({ messages: [], memory: false });
    }

    const recalled = await this.throwablePromise(() =>
      recallMemoryMessages({
        memory,
        threadId: params.threadId,
        resourceId: params.actor.userId,
      })
    );
    if (recalled.isErr()) return err(recalled.error);
    return ok({ messages: toUiMessages(recalled.value), memory: true });
  }

  async streamChat(params: {
    abortSignal?: AbortSignal;
    actor: RequiredServiceActor<"user">;
    agentId: string;
    messages: UIMessage[];
    threadId?: string;
  }): ServerResultAsync<ReadableStream> {
    const resolved = this.resolveRegisteredAgent({
      agentId: params.agentId,
      threadId: params.threadId,
      userId: params.actor.userId,
    });
    if (resolved.isErr()) return err(resolved.error);

    const memory = await readAgentMemory(resolved.value);
    if (memory && params.threadId) {
      const ownership = await this.throwablePromise(() =>
        memoryThreadExists({
          memory,
          threadId: params.threadId!,
          resourceId: params.actor.userId,
        })
      );
      if (ownership.isErr()) return err(ownership.error);
    }
    const streamParams = memory
      ? {
          messages: lastUserMessages(params.messages),
          memory: {
            thread: params.threadId ?? "",
            resource: params.actor.userId,
          },
        }
      : { messages: params.messages };

    const result = await this.agentStream(
      params.agentId,
      await convertToModelMessages(streamParams.messages),
      { kind: "user", userId: params.actor.userId, organizationId: params.actor.organizationId },
      { memory: streamParams.memory, abortSignal: params.abortSignal }
    );
    if (result.isErr()) return err(result.error);
    return ok(
      mastraSdk.toAISdkStream(result.value, {
        from: "agent",
        version: "v7",
        onError: () => "AI generation failed",
      })
    );
  }

  private resolveRegisteredAgent(params: {
    agentId: string;
    threadId?: string;
    userId: string;
  }): ServerResult<unknown> {
    if (!this.mastra) {
      return this.error("SERVICE_UNAVAILABLE", "Mastra is not available");
    }

    const mastra = this.mastra;
    return this.throwable(() => {
      if (!(params.agentId in mastra.listAgents())) {
        return this.error("NOT_FOUND", "Agent not found", { context: params });
      }
      try {
        return ok(mastra.getAgent(params.agentId));
      } catch {
        return this.error("NOT_FOUND", "Agent not found", { context: params });
      }
    });
  }

  // #endregion: Utils

  // #region: Agent
  async scheduledAttribution(
    creatorUserId?: string | null,
    organizationId?: string | null
  ): ServerResultAsync<AIAttribution> {
    if (creatorUserId) {
      if (!this.repository.aiUsage)
        return this.error("INTERNAL_SERVER_ERROR", "AI usage repository is required");
      const exists = await this.repository.aiUsage.userExists(creatorUserId);
      if (exists.isErr()) return err(exists.error);
      if (exists.value) return ok({ kind: "user", userId: creatorUserId, organizationId });
    }
    return ok(organizationId ? { kind: "organization", organizationId } : { kind: "platform" });
  }

  async agentGenerate(
    agentId: string,
    input: Parameters<Agent["generate"]>[0],
    attribution: AIAttribution,
    options: NativeAgentOptions = {}
  ): ServerResultAsync<FullOutput<undefined>> {
    return this.throwablePromise(() =>
      this.models.operation(attribution, agentId, () => {
        const agent = this.getMastra().getAgent(agentId);
        return agent.generate(input, managedAgentOptions(this.models, agent, options));
      })
    );
  }

  async agentStream(
    agentId: string,
    input: Parameters<Agent["stream"]>[0],
    attribution: AIAttribution,
    options: NativeAgentOptions = {}
  ): ServerResultAsync<MastraModelOutput<undefined>> {
    return this.throwablePromise(() =>
      this.models.operation(attribution, agentId, () => {
        const agent = this.getMastra().getAgent(agentId);
        return agent.stream(input, managedAgentOptions(this.models, agent, options));
      })
    );
  }
  // #endregion: Agent

  // #region: Embeddings
  async embed(
    text: string,
    attribution: AIAttribution,
    model: string = OPENAI_TEXT_EMBEDDING_3_SMALL
  ): ServerResultAsync<{ embedding: number[] }> {
    return this.throwablePromise(() =>
      this.models.operation(attribution, "embed", () =>
        embed({ model: this.models.embedding(model), value: text, maxRetries: 0 })
      )
    );
  }

  async embedMany(
    chunks: { text: string }[],
    attribution: AIAttribution,
    model: string = OPENAI_TEXT_EMBEDDING_3_SMALL
  ): ServerResultAsync<{ embeddings: number[][] }> {
    return this.throwablePromise(() =>
      this.models.operation(attribution, "embedMany", () =>
        embedMany({
          model: this.models.embedding(model),
          values: chunks.map((chunk) => chunk.text),
          maxRetries: 0,
        })
      )
    );
  }

  async embedDocument(
    value: string,
    attribution: AIAttribution,
    options?: Parameters<ReturnType<typeof MDocument.fromText>["chunk"]>[0],
    type: "text" | "markdown" | "html" | "json" = "text",
    model: string = OPENAI_TEXT_EMBEDDING_3_SMALL
  ): ServerResultAsync<{ embeddings: number[][]; chunks: { text: string }[] }> {
    if (type === "text") {
      const doc = MDocument.fromText(value);
      const chunksResult = await this.throwablePromise(() =>
        doc.chunk(
          options ?? {
            strategy: "recursive",
            maxSize: 512,
            overlap: 50,
            separators: ["\n"],
          }
        )
      );
      if (chunksResult.isErr()) return err(chunksResult.error);
      const chunks = chunksResult.value;

      const embeddings = await this.embedMany(chunks, attribution, model);
      if (embeddings.isErr()) return err(embeddings.error);
      return ok({ embeddings: embeddings.value.embeddings, chunks });
    }
    return this.error("BAD_REQUEST", "Unsupported document type");
  }

  async upsertEmbedDocument(params: {
    attribution: AIAttribution;
    indexName: string;
    value: string;
    options?: Parameters<ReturnType<typeof MDocument.fromText>["chunk"]>[0];
    type?: "text" | "markdown" | "html" | "json";
    model?: string;
    metadata?: Record<string, unknown>;
  }): ServerResultAsync<string[]> {
    if (!this.repository.aiVector)
      return this.error("INTERNAL_SERVER_ERROR", "AI vector repository is not available");

    const embeddings = await this.embedDocument(
      params.value,
      params.attribution,
      params.options,
      params.type,
      params.model
    );
    if (embeddings.isErr()) return err(embeddings.error);
    return this.repository.aiVector.upsertEmbeddings({
      indexName: params.indexName,
      embed: embeddings.value,
      metadata: params.metadata,
    });
  }
  // #endregion: Embeddings

  // #region: AI SDK
  async generateText(
    params: AIServiceGenerateTextParams,
    attribution: AIAttribution
  ): ServerResultAsync<string> {
    const {
      task,
      models,
      primaryRetries,
      adjustForHealth,
      removeMDash = true,
      ...settings
    } = params;
    return this.throwablePromise(() =>
      this.models.operation(attribution, "generateText", async () => {
        const result = await generateText({
          ...settings,
          prepareStep: undefined,
          output: undefined,
          model: this.models.language({ task, models, primaryRetries, adjustForHealth }),
          maxRetries: 0,
        });
        return removeMDash ? result.text.replaceAll("—", "-") : result.text;
      })
    );
  }

  async generateExtractedObject<T extends ZodType>(
    params: AIServiceGenerateExtractedObjectParams<ZodType> & { extractor: { strictSchema: T } },
    attribution: AIAttribution,
    hooks?: ExtractionHooks<z.output<T>>
  ): ServerResultAsync<z.output<T>>;
  async generateExtractedObject<T extends ZodType>(
    params: AIServiceGenerateExtractedObjectParams<T>,
    attribution: AIAttribution,
    hooks?: ExtractionHooks<z.output<T>>
  ): ServerResultAsync<z.output<T>>;
  async generateExtractedObject<T extends ZodType>(
    { main, extractor, abortSignal }: AIServiceGenerateExtractedObjectParams<T>,
    attribution: AIAttribution,
    hooks?: ExtractionHooks<z.output<T>>
  ): ServerResultAsync<z.output<T>> {
    return this.throwableAsync(() =>
      this.models.operation(attribution, "generateExtractedObject", async () => {
        // Reject unusable extraction settings before paying for the main answer.
        this.models.resolveSelection(extractor);
        if (repairBudget(extractor.repairBudget) && extractor.repairModels) {
          this.models.resolveSelection({ ...extractor, models: extractor.repairModels });
        }
        const { result: report, metadata: research } = await this.models.stage(() =>
          this.generateText({ removeMDash: false, ...main, abortSignal }, attribution)
        );
        if (report.isErr()) return err(report.error);
        const saved = await hooks?.onTextGenerated?.({ text: report.value, metadata: research });
        if (isServerResult(saved) && saved.isErr()) return err(saved.error);
        const { result, metadata } = await this.models.stage(() =>
          this.generateObject<T>({ ...extractor, prompt: report.value, abortSignal }, attribution)
        );
        if (result.isErr()) return result;
        const completed = await hooks?.onObjectGenerated?.({ object: result.value, metadata });
        if (isServerResult(completed) && completed.isErr()) return err(completed.error);
        return result;
      })
    );
  }

  async generateObject<T extends ZodType>(
    params: AIServiceGenerateObjectParams<ZodType> & { strictSchema: T },
    attribution: AIAttribution
  ): ServerResultAsync<z.output<T>>;
  async generateObject<T extends ZodType>(
    params: AIServiceGenerateObjectParams<T>,
    attribution: AIAttribution
  ): ServerResultAsync<z.output<T>>;
  async generateObject<T extends ZodType>(
    params: AIServiceGenerateObjectParams<T>,
    attribution: AIAttribution
  ): ServerResultAsync<z.output<T>> {
    const {
      safeSchema,
      strictSchema: _strict,
      repairBudget: _budget,
      repairModels: _repair,
      task,
      models,
      primaryRetries,
      adjustForHealth,
      ...settings
    } = params;
    return this.structuredResult(() =>
      this.models.operation(attribution, "generateObject", async () => {
        repairBudget(params.repairBudget);
        const result = await generateText({
          ...settings,
          prepareStep: undefined,
          model: this.models.language(
            { task, models, primaryRetries, adjustForHealth },
            { safeSchema }
          ),
          output: Output.object({ schema: safeSchema }),
          maxRetries: 0,
        });
        return validateOutput<T>(
          this.models,
          params,
          { system: params.system, input: params.prompt ?? params.messages },
          result.output,
          params.abortSignal
        );
      })
    );
  }

  async agentObject<T extends ZodType>(
    target: string | Agent,
    input: Parameters<Agent["generate"]>[0],
    attribution: AIAttribution,
    policy: OutputPolicy<ZodType> & { strictSchema: T },
    options?: NativeAgentOptions
  ): ServerResultAsync<z.output<T>>;
  async agentObject<T extends ZodType>(
    target: string | Agent,
    input: Parameters<Agent["generate"]>[0],
    attribution: AIAttribution,
    policy: OutputPolicy<T>,
    options?: NativeAgentOptions
  ): ServerResultAsync<z.output<T>>;
  async agentObject<T extends ZodType>(
    target: string | Agent,
    input: Parameters<Agent["generate"]>[0],
    attribution: AIAttribution,
    policy: OutputPolicy<T>,
    options: NativeAgentOptions = {}
  ): ServerResultAsync<z.output<T>> {
    return this.structuredResult(() =>
      this.models.operation(
        attribution,
        typeof target === "string" ? target : target.id,
        async () => {
          const agent = typeof target === "string" ? this.getMastra().getAgent(target) : target;
          repairBudget(policy.repairBudget);
          // A native Mastra array stream drops primitive elements. Use an object on the wire
          // so model-level validation and the final parsed result see the same value.
          const wrapped = policy.safeSchema.type !== "object";
          const wireSchema = wrapped ? z.object({ value: policy.safeSchema }) : policy.safeSchema;
          const managed = managedAgentOptions(this.models, agent, options, wireSchema);
          const result = await agent.generate(input, {
            ...managed,
            structuredOutput: { schema: wireSchema, errorStrategy: "strict" },
          });
          const prompt = agentPolicy(agent);
          return validateOutput<T>(
            this.models,
            { ...prompt, ...policy },
            { instructions: prompt.instructions, input },
            wrapped &&
              typeof result.object === "object" &&
              result.object !== null &&
              "value" in result.object
              ? result.object.value
              : result.object,
            options.abortSignal
          );
        }
      )
    );
  }

  private async structuredResult<T>(run: () => Promise<T>): ServerResultAsync<T> {
    try {
      return ok(await run());
    } catch (error) {
      if (error instanceof StrictOutputError || error instanceof SafeOutputError) {
        return this.error("BAD_GATEWAY", error.message, {
          cause: error,
          context: { stage: error instanceof StrictOutputError ? "strict" : "safe" },
        });
      }
      return err(this.handleUnknownError(error));
    }
  }

  async generateImage(
    params: AIServiceGenerateImageParams,
    attribution: AIAttribution
  ): ServerResultAsync<GenerateImageResult> {
    const { model, ...options } = params;
    return this.throwablePromise(() =>
      this.models.operation(attribution, "generateImage", () =>
        generateImage({ ...options, model: this.models.image(model), maxRetries: 0 })
      )
    );
  }

  // #endregion: AI SDK

  // #region: Special use cases

  async generateReplicate(
    model: Parameters<Replicate["run"]>[0],
    options: Parameters<Replicate["run"]>[1]
  ): ServerResultAsync<object> {
    if (!this.replicate) {
      return this.error("INTERNAL_SERVER_ERROR", "Replicate is not configured");
    }
    const result = await this.throwablePromise(() => this.replicate!.run(model, options));
    if (result.isErr()) return err(result.error);
    return ok(result.value as object);
  }

  async generateTranscript(
    file_url: string
  ): ServerResultAsync<{ text: string; metadata: unknown }> {
    const output = await this.generateReplicate(
      "thomasmol/whisper-diarization:1495a9cddc83b2203b0d8d3516e38b80fd1572ebc4bc5700ac1da56a9b3ed886",
      {
        input: {
          file_url,
        },
      }
    );

    if (output.isErr()) return err(output.error);

    try {
      const { segments } = output.value as { segments: { text: string }[] };
      return ok({ text: segments.map((segment) => segment.text).join(""), metadata: segments });
    } catch (error) {
      return this.error("INTERNAL_SERVER_ERROR", undefined, { cause: error });
    }
  }

  async generateIdeogram(
    input: IdeogramV3GenerateInput
  ): ServerResultAsync<IdeogramV3GenerateOutput> {
    if (!this.service.ideogram) {
      return this.error("INTERNAL_SERVER_ERROR", "Ideogram service is not available");
    }
    return this.service.ideogram.generate(input);
  }
  // #endregion: Special use cases
}
