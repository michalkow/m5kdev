import { OPENAI_TEXT_EMBEDDING_3_SMALL } from "@m5kdev/commons/modules/ai/ai.constants";
import { arrayToPseudoXML } from "@m5kdev/commons/modules/ai/ai.utils";
import { safeParseJson } from "@m5kdev/commons/utils/json";
import { handleChatStream } from "@mastra/ai-sdk";
import type { Mastra } from "@mastra/core";
import type { AgentExecutionOptions } from "@mastra/core/agent";
import { RequestContext } from "@mastra/core/request-context";
import type { FullOutput, MastraModelOutput } from "@mastra/core/stream";
import { MDocument } from "@mastra/rag";
import type { OpenRouterChatSettings, OpenRouterProvider } from "@openrouter/ai-sdk-provider";
import {
  embed,
  embedMany,
  type GenerateImageResult,
  generateImage,
  generateText,
  type ModelMessage,
  NoImageGeneratedError,
  NoObjectGeneratedError,
  Output,
  type UIMessage,
} from "ai";
import { jsonrepair } from "jsonrepair";
import { err, ok } from "neverthrow";
import type Replicate from "replicate";
import type { ZodString, ZodType, z } from "zod";
import { ServerError } from "../../utils/errors";
import { withSpan } from "../../utils/telemetry";
import type { RequiredServiceActor } from "../base/base.actor";
import type { ServerResult, ServerResultAsync } from "../base/base.dto";
import { BaseService } from "../base/base.service";
import type { ModelSelection } from "./ai.models";
import type { Prompt } from "./ai.prompt";
import { extractObjectPrompt, repairJsonPrompt, repairZodPrompt } from "./ai.prompts";
import type { AiUsageRepository, AiUsageRow, AiVectorRepository } from "./ai.repository";
import { type AIAttribution, ManagedModels, type RuntimeOptions } from "./ai.runtime";
import { type PresetModels, resolveModels, resolveRetryModels } from "./ai.utils";
import type { IdeogramV3GenerateInput, IdeogramV3GenerateOutput } from "./ideogram/ideogram.dto";
import type { IdeogramService } from "./ideogram/ideogram.service";

type MastraAgentGenerateOptions = AgentExecutionOptions;
type MessageListInput = { role: "user" | "assistant" | "system"; content: string }[];
type MastraAgentObjectGeneration<T extends ZodType> = MastraAgentGenerateOptions & {
  schema: T;
  prompt?: string;
  messages?: MessageListInput;
  extractor?: {
    model?: string;
    prompt?: Prompt<{ text: string }>;
  };
};
type GenerateTextParams = Parameters<typeof generateText>[0];
type GenerateTextInput =
  | { prompt: string; messages?: never }
  | { messages: ModelMessage[]; prompt?: never };
type AIServiceActorContext = { actor: RequiredServiceActor<"user"> };

export type AIServiceGenerateImageParams = Parameters<typeof generateImage>[0] & {
  model: string;
  ctx?: AIServiceActorContext;
};

export type AIServiceGenerateParams<T extends ZodType> = Omit<
  GenerateTextParams,
  "model" | "prompt" | "messages" | "output"
> &
  GenerateTextInput & {
    modelSuffix?: string;
    removeMDash?: boolean;
    prompt?: string;
    messages?: ModelMessage[];
    presetModels?: PresetModels;
    preferredModels?: string[];
    models?: string[];
    model?: string;
    schema?: T;
    safeSchema?: ZodType<any, any, any>;
    isRepairAttempt?: boolean;
    repairAttempts?: number;
    initialRepairAttempts?: number;
    repairModels?: string[];
    repairModel?: string;
    ctx?: AIServiceActorContext;
    retryAttempts?: number;
    initialRetryAttempts?: number;
    objectType?: "object" | "array";
    originalContent?: GenerateTextInput;
    webSearch?: {
      maxResults?: number;
      searchPrompt?: string;
    };
  };

export type AIServiceGenerateTextParams = Omit<
  GenerateTextParams,
  "prompt" | "messages" | "model" | "output" | "maxRetries" | "prepareStep"
> &
  GenerateTextInput &
  ModelSelection & { removeMDash?: boolean };

export type AIServiceGenerateObjectParams<T extends ZodType> = Omit<
  AIServiceGenerateParams<T>,
  "removeMDash"
>;

export type AIServiceExtractObjectParams<T extends ZodType> = Omit<
  AIServiceGenerateParams<T>,
  "prompt"
> & {
  text: string;
  prompt?: Prompt<{ text: string }>;
};

export type AIServiceGenerateExtractedObjectParams<T extends ZodType> =
  AIServiceGenerateParams<T> & {
    extractor?: Omit<AIServiceExtractObjectParams<T>, "text">;
  };

export type AIServiceOptions = RuntimeOptions & {
  defaultModelSuffix?: string;
  retryAttempts?: number;
  retryModels?: string[];
  repairAttempts?: number;
  repairModel?: string;
  removeMDash?: boolean;
  objectPreset?: PresetModels;
  textPreset?: PresetModels;
  modelFailureThreshold?: number;
  modelFailureInitialSkipRuns?: number;
  modelFailureMaxSkipRuns?: number;
};

type ModelFailureState = {
  failures: number;
  nextProbeRun: number;
};

const DEFAULT_MODEL_FAILURE_THRESHOLD = 2;
const DEFAULT_MODEL_FAILURE_INITIAL_SKIP_RUNS = 5;
const DEFAULT_MODEL_FAILURE_MAX_SKIP_RUNS = 40;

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

interface StreamFinishUsage {
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
  providerMetadata?: {
    openrouter?: {
      traceId?: string;
      usage?: {
        cost?: number;
      };
    };
  };
}

function isStreamFinishUsage(value: unknown): value is StreamFinishUsage {
  if (typeof value !== "object" || value === null) return false;
  if (!("usage" in value)) return false;
  const usage = Reflect.get(value, "usage");
  return typeof usage === "object" && usage !== null;
}

function positiveInteger(value: number | undefined, fallback: number): number {
  return value === undefined || !Number.isFinite(value) ? fallback : Math.max(1, Math.floor(value));
}

export class AIService<MastraInstance extends Mastra> extends BaseService<
  { aiUsage?: AiUsageRepository; aiVector?: AiVectorRepository },
  { ideogram?: IdeogramService }
> {
  helpers = {
    arrayToPseudoXML,
  };

  private readonly runtime?: ManagedModels;
  mastra?: MastraInstance;
  openrouter?: OpenRouterProvider;
  replicate?: Replicate;
  options?: AIServiceOptions;
  private readonly objectModelFailures = new Map<string, ModelFailureState>();
  private readonly textModelFailures = new Map<string, ModelFailureState>();
  private objectGenerationRun = 0;
  private textGenerationRun = 0;

  constructor(
    repositories: { aiUsage?: AiUsageRepository; aiVector?: AiVectorRepository },
    services: { ideogram?: IdeogramService },
    libs: { mastra?: MastraInstance; openrouter?: OpenRouterProvider; replicate?: Replicate },
    options?: AIServiceOptions
  ) {
    super(repositories, services);
    this.mastra = libs.mastra;
    this.openrouter = libs.openrouter;
    this.replicate = libs.replicate;
    this.options = options;
    if (libs.openrouter && repositories.aiUsage) {
      this.runtime = new ManagedModels(
        libs.openrouter,
        repositories.aiUsage,
        options,
        undefined,
        (error, attemptId) =>
          this.logger.error({ label: "AI accounting finalization failed", error, attemptId })
      );
    }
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

  private getModelFailureOptions() {
    const threshold = positiveInteger(
      this.options?.modelFailureThreshold,
      DEFAULT_MODEL_FAILURE_THRESHOLD
    );
    const initialSkipRuns = positiveInteger(
      this.options?.modelFailureInitialSkipRuns,
      DEFAULT_MODEL_FAILURE_INITIAL_SKIP_RUNS
    );
    const maxSkipRuns = Math.max(
      initialSkipRuns,
      positiveInteger(this.options?.modelFailureMaxSkipRuns, DEFAULT_MODEL_FAILURE_MAX_SKIP_RUNS)
    );

    return { threshold, initialSkipRuns, maxSkipRuns };
  }

  private advanceGenerationRun(isObject: boolean): number {
    if (isObject) {
      this.objectGenerationRun += 1;
      return this.objectGenerationRun;
    }

    this.textGenerationRun += 1;
    return this.textGenerationRun;
  }

  private getActiveModelFailures(
    isObject: boolean,
    generationRun: number
  ): ReadonlyMap<string, number> {
    const modelFailures = isObject ? this.objectModelFailures : this.textModelFailures;
    const activeFailures = new Map<string, number>();

    for (const [model, state] of modelFailures) {
      if (state.nextProbeRun > generationRun) activeFailures.set(model, state.failures);
    }

    return activeFailures;
  }

  private incrementModelFailure(model: string, isObject: boolean, generationRun: number): void {
    const modelFailures = isObject ? this.objectModelFailures : this.textModelFailures;
    const failures = (modelFailures.get(model)?.failures ?? 0) + 1;
    const { threshold, initialSkipRuns, maxSkipRuns } = this.getModelFailureOptions();

    if (failures < threshold) {
      modelFailures.set(model, { failures, nextProbeRun: generationRun });
      return;
    }

    const skipRuns = Math.min(initialSkipRuns * 2 ** (failures - threshold), maxSkipRuns);
    modelFailures.set(model, {
      failures,
      nextProbeRun: generationRun + skipRuns + 1,
    });
  }

  private clearModelFailures(model: string, isObject: boolean): void {
    const modelFailures = isObject ? this.objectModelFailures : this.textModelFailures;
    modelFailures.delete(model);
  }

  prepareModel(
    model: string,
    options?: {
      modelSuffix?: string;
      objectGeneration?: boolean;
      webSearch?: {
        maxResults?: number;
        searchPrompt?: string;
      };
    }
  ): ReturnType<OpenRouterProvider["chat"]> {
    if (!this.openrouter) throw new Error("OpenRouter is not configured");

    const plugins: OpenRouterChatSettings["plugins"] = [];
    if (options?.objectGeneration) plugins.push({ id: "response-healing" });
    if (options?.webSearch)
      plugins.push({
        id: "web",
        max_results: options.webSearch.maxResults,
        search_prompt: options.webSearch.searchPrompt,
      });
    const modelName = options?.modelSuffix ? `${model}${options.modelSuffix}` : model;
    return this.openrouter.chat(modelName, {
      usage: {
        include: true,
      },
      ...(plugins.length > 0 ? { plugins } : {}),
      ...(options?.objectGeneration
        ? {
            extraBody: {
              provider: {
                require_parameters: true,
              },
            },
          }
        : {}),
    });
  }

  prepareImageModel(model: string): ReturnType<OpenRouterProvider["imageModel"]> {
    if (!this.openrouter) throw new Error("OpenRouter is not configured");
    return this.openrouter.imageModel(model);
  }

  prepareEmbeddingModel(model: string): ReturnType<OpenRouterProvider["textEmbeddingModel"]> {
    if (!this.openrouter) throw new Error("OpenRouter is not configured");
    return this.openrouter.textEmbeddingModel(model);
  }

  async getUsage(
    userId: string
  ): ServerResultAsync<Pick<AiUsageRow, "inputTokens" | "outputTokens" | "totalTokens" | "cost">> {
    if (!this.repository.aiUsage)
      return this.error("INTERNAL_SERVER_ERROR", "AI usage repository is not available");
    return this.repository.aiUsage.getUsage(userId);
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
    actor: RequiredServiceActor<"user">;
    agentId: string;
    messages: UIMessage[];
    threadId?: string;
  }): ServerResultAsync<ReadableStream> {
    const mastra = this.mastra;
    if (!mastra) {
      return this.error("SERVICE_UNAVAILABLE", "Mastra is not available");
    }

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

    return this.throwablePromise(() =>
      handleChatStream({
        mastra,
        agentId: params.agentId,
        version: "v7",
        params: streamParams,
        defaultOptions: {
          onFinish: (result: unknown) => {
            if (!isStreamFinishUsage(result)) return;
            void this.trackUsage({
              ctx: { actor: params.actor },
              feature: params.agentId,
              model: "mastra",
              result,
            });
          },
        },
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
        return this.error("NOT_FOUND", "Agent not found", {
          context: {
            agentId: params.agentId,
            threadId: params.threadId,
            userId: params.userId,
          },
        });
      }
      try {
        return ok(mastra.getAgent(params.agentId));
      } catch {
        return this.error("NOT_FOUND", "Agent not found", {
          context: {
            agentId: params.agentId,
            threadId: params.threadId,
            userId: params.userId,
          },
        });
      }
    });
  }

  async trackUsage(params: {
    ctx?: AIServiceActorContext;
    feature: string;
    model: string;
    result: {
      usage?: {
        inputTokens?: number;
        outputTokens?: number;
        totalTokens?: number;
      };
      providerMetadata?: {
        openrouter?: {
          traceId?: string;
          usage?: {
            cost?: number;
          };
        };
      };
    };
  }): Promise<void> {
    if (!this.repository.aiUsage) return Promise.resolve();
    try {
      await this.repository.aiUsage.create({
        userId: params.ctx?.actor?.userId,
        memberId: params.ctx?.actor?.memberId ?? null,
        organizationId: params.ctx?.actor?.organizationId ?? undefined,
        teamId: params.ctx?.actor?.teamId ?? undefined,
        model: params.model,
        provider: "openrouter",
        feature: params.feature,
        traceId: params.result.providerMetadata?.openrouter?.traceId?.toString(),
        inputTokens: params.result.usage?.inputTokens ?? 0,
        outputTokens: params.result.usage?.outputTokens ?? 0,
        totalTokens: params.result.usage?.totalTokens ?? 0,
        cost: (params.result?.providerMetadata?.openrouter?.usage as any)?.cost ?? 0,
      });
    } catch (error) {
      this.logger.error({ label: "AI: trackUsage", error });
    }
  }
  // #endregion: Utils

  // #region: Agent
  async agentUse(
    agent: string,
    options: MastraAgentGenerateOptions & { prompt?: string; messages?: MessageListInput },
    ctx?: AIServiceActorContext & { model?: string }
  ): ServerResultAsync<Awaited<ReturnType<MastraModelOutput<any>["getFullOutput"]>>> {
    this.logger.info("AGENT USE");
    const { prompt, messages, ...rest } = options;
    const payload = messages || prompt;
    if (!payload) return this.error("BAD_REQUEST", "No prompt or messages provided");
    const requestContext = options.requestContext ?? new RequestContext();

    if (ctx?.actor) {
      requestContext.set("userId", ctx.actor.userId);
    }
    if (ctx?.model) {
      requestContext.set("model", ctx.model);
    }

    const mastraResult = this.throwable(() => ok(this.getMastra()));
    if (mastraResult.isErr()) return err(mastraResult.error);
    const mAgent = mastraResult.value.getAgent(agent);

    const result = await this.throwablePromise(() =>
      mAgent.generate(payload as any, {
        ...rest,
        requestContext: rest.requestContext ?? requestContext,
      })
    );
    if (result.isErr()) return err(result.error);
    this.logger.info("AGENT USE DONE");

    if (this.repository.aiUsage) {
      const createUsageResult = await this.repository.aiUsage.create({
        userId: ctx?.actor?.userId,
        memberId: ctx?.actor?.memberId ?? null,
        organizationId: ctx?.actor?.organizationId ?? undefined,
        teamId: ctx?.actor?.teamId ?? undefined,
        model: ctx?.model ?? "unknown",
        provider: "openrouter",
        feature: agent,
        traceId: result.value.traceId,
        inputTokens: result.value.usage.inputTokens,
        outputTokens: result.value.usage.outputTokens,
        totalTokens: result.value.usage.totalTokens,
        cost: (result.value?.providerMetadata?.openrouter?.usage as any)?.cost ?? 0,
      });
      if (createUsageResult.isErr()) return err(createUsageResult.error);
    }
    this.logger.info("AGENT USE CREATED USAGE");
    return ok(result.value);
  }

  async agentText(
    agent: string,
    options: MastraAgentGenerateOptions & { prompt?: string; messages?: MessageListInput },
    ctx?: AIServiceActorContext & { model?: string }
  ): ServerResultAsync<string> {
    const result = await this.agentUse(agent, options, ctx);
    if (result.isErr())
      return this.error("SERVICE_UNAVAILABLE", "AI: Agent text failed", { cause: result.error });
    return ok(result.value.text);
  }

  async agentTextResult(
    agent: string,
    options: MastraAgentGenerateOptions & { prompt?: string; messages?: MessageListInput },
    ctx?: AIServiceActorContext & { model?: string }
  ): ServerResultAsync<FullOutput<any>> {
    const result = await this.agentUse(agent, options, ctx);
    if (result.isErr()) return err(result.error);
    return ok(result.value);
  }

  async agentObject<T extends ZodType<any>>(
    agent: string,
    options: MastraAgentObjectGeneration<T>,
    ctx?: AIServiceActorContext & { model?: string }
  ): ServerResultAsync<z.infer<T>> {
    const result = await this.agentObjectResult(agent, options, ctx);
    if (result.isErr()) return err(result.error);
    return ok(result.value);
  }

  async agentObjectResult<T extends ZodType<any>>(
    agent: string,
    options: MastraAgentObjectGeneration<T>,
    ctx?: AIServiceActorContext & { model?: string }
  ): ServerResultAsync<z.infer<T>> {
    const { schema, extractor, ...rest } = options;
    const text = await this.agentText(agent, rest, ctx);
    if (text.isErr())
      return this.error("SERVICE_UNAVAILABLE", "AI: Agent object failed", { cause: text.error });

    const result = await this.extractObject({
      ...extractor,
      schema,
      text: text.value,
    });
    if (result.isErr())
      return this.error("SERVICE_UNAVAILABLE", "AI: Agent object failed", { cause: result.error });
    return ok(result.value);
  }
  // #endregion: Agent

  // #region: Embeddings
  async embed(
    text: string,
    attribution: AIAttribution,
    model: string = OPENAI_TEXT_EMBEDDING_3_SMALL
  ): ServerResultAsync<{ embedding: number[] }> {
    const result = await this.throwablePromise(() =>
      this.models.operation(attribution, "embed", () =>
        embed({ model: this.models.embedding(model), value: text, maxRetries: 0 })
      )
    );
    if (result.isErr()) return err(result.error);
    return ok(result.value);
  }

  async embedMany(
    chunks: { text: string }[],
    attribution: AIAttribution,
    model: string = OPENAI_TEXT_EMBEDDING_3_SMALL
  ): ServerResultAsync<{ embeddings: number[][] }> {
    const result = await this.throwablePromise(() =>
      this.models.operation(attribution, "embedMany", () =>
        embedMany({
          model: this.models.embedding(model),
          values: chunks.map((chunk) => chunk.text),
          maxRetries: 0,
        })
      )
    );
    if (result.isErr()) return err(result.error);
    return ok(result.value);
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
    const embeddingsResult = await this.repository.aiVector.upsertEmbeddings({
      indexName: params.indexName,
      embed: {
        embeddings: embeddings.value.embeddings,
        chunks: embeddings.value.chunks,
      },
      metadata: params.metadata,
    });
    if (embeddingsResult.isErr()) return err(embeddingsResult.error);
    return ok(embeddingsResult.value);
  }
  // #endregion: Embeddings

  // #region: AI SDK
  async generate<T extends ZodType>(
    params: AIServiceGenerateParams<T>
  ): ServerResultAsync<z.infer<T> | string> {
    const isObject = !!params.schema;
    const generationRun = this.advanceGenerationRun(isObject);
    return this.generateAttempt(params, isObject, generationRun);
  }

  private async generateAttempt<T extends ZodType>(
    params: AIServiceGenerateParams<T>,
    isObject: boolean,
    generationRun: number
  ): ServerResultAsync<z.infer<T> | string> {
    const resolvedParams = Object.assign({}, params, {
      modelSuffix: params.modelSuffix ?? this.options?.defaultModelSuffix,
      objectType: isObject ? (params.objectType ?? "object") : undefined,
      removeMDash: !isObject ? (params.removeMDash ?? this.options?.removeMDash ?? true) : false,
      presetModels:
        params.presetModels ?? (isObject ? this.options?.objectPreset : this.options?.textPreset),
      retryAttempts: params.retryAttempts ?? this.options?.retryAttempts ?? 0,
      initialRetryAttempts:
        params.initialRetryAttempts ?? params.retryAttempts ?? this.options?.retryAttempts ?? 0,
      repairModel: params.repairModel ?? this.options?.repairModel,
      repairAttempts: isObject ? (params.repairAttempts ?? this.options?.repairAttempts ?? 0) : 0,
      initialRepairAttempts: isObject
        ? (params.initialRepairAttempts ??
          params.repairAttempts ??
          this.options?.repairAttempts ??
          0)
        : 0,
    });

    const {
      model,
      models,
      presetModels,
      preferredModels,
      schema,
      safeSchema,
      objectType,
      prompt,
      messages,
      repairAttempts,
      modelSuffix,
      initialRepairAttempts,
      originalContent,
      isRepairAttempt,
      repairModel,
      repairModels,
      removeMDash,
      retryAttempts,
      initialRetryAttempts,
      webSearch,
      ctx,
      ...rest
    } = resolvedParams;

    const output = schema
      ? objectType === "object"
        ? safeSchema
          ? Output.object({ schema: safeSchema })
          : Output.object({ schema })
        : safeSchema
          ? Output.array({ element: (safeSchema as unknown as z.ZodArray<any>).unwrap() })
          : Output.array({ element: (schema as unknown as z.ZodArray<any>).unwrap() })
      : Output.text();

    const resolvedModels = resolveModels({
      models,
      presetModels,
      model: isRepairAttempt ? repairModel : model,
      defaultCategory: isObject ? "structured_output" : "chat",
      preferredModels: isRepairAttempt ? repairModels : preferredModels,
      failureCounts: this.getActiveModelFailures(isObject, generationRun),
    });

    const [resolvedModel] = resolvedModels;

    if (!resolvedModel) return this.error("INTERNAL_SERVER_ERROR", "AI: No models not provided");
    if (initialRetryAttempts !== retryAttempts || initialRepairAttempts !== repairAttempts)
      this.logger.debug(
        `Last attempt at ${isObject ? "object" : "text"} generation failed: (model: ${resolvedModel}${modelSuffix ?? ""}, retry: ${initialRetryAttempts}/${retryAttempts}, repair: ${initialRepairAttempts}/${repairAttempts})`
      );
    else
      this.logger.debug(
        `First attempt at ${isObject ? "object" : "text"} generation: (model: ${resolvedModel}${modelSuffix ?? ""}, retry: ${initialRetryAttempts}/${retryAttempts}, repair: ${initialRepairAttempts}/${repairAttempts})`
      );

    const preparedModel = this.prepareModel(resolvedModel, {
      objectGeneration: isObject,
      modelSuffix,
      webSearch,
    });
    const content = messages ? { messages } : prompt ? { prompt } : undefined;

    if (!content)
      return this.error("INTERNAL_SERVER_ERROR", "AI: No messages or prompt not provided");

    function getRetryParams() {
      return {
        ...resolvedParams,
        ...(originalContent as { prompt: string; messages: never }),
        isRepairAttempt: false,
        models: resolveRetryModels(resolvedModels),
        retryAttempts: retryAttempts - 1,
        repairAttempts: initialRepairAttempts,
      };
    }

    function getRepairParams(prompt: string) {
      return {
        ...resolvedParams,
        isRepairAttempt: true,
        models: repairAttempts ? resolvedModels : resolveRetryModels(resolvedModels),
        messages: undefined,
        originalContent: content as GenerateTextParams,
        repairAttempts: repairAttempts - 1,
        prompt,
      } as AIServiceGenerateParams<T>;
    }

    try {
      const result = await generateText({
        ...rest,
        ...content,
        model: preparedModel,
        output,
      });
      await this.trackUsage({
        ctx,
        model: resolvedModel,
        feature: isObject ? "generateObject" : "generateText",
        result,
      });

      if (isObject && schema && safeSchema) {
        const parsed = schema.safeParse(result.output);

        if (parsed.success) {
          this.clearModelFailures(resolvedModel, isObject);
          return ok(parsed.data);
        }

        this.incrementModelFailure(resolvedModel, isObject, generationRun);

        if (repairAttempts <= 0) {
          if (retryAttempts > 0)
            return this.generateAttempt(getRetryParams(), isObject, generationRun);

          // BAD_GATEWAY: provider output failing the schema is an upstream fault (PARSE_ERROR maps to HTTP 400)
          return this.error("BAD_GATEWAY", "AI: Strict object failed", {
            cause: parsed.error,
          });
        }

        return this.generateAttempt(
          getRepairParams(
            repairZodPrompt.compile({
              issues: JSON.stringify(parsed.error.issues),
              schema: JSON.stringify(result.output),
            })
          ),
          isObject,
          generationRun
        );
      }
      this.clearModelFailures(resolvedModel, isObject);
      this.logger.debug({
        label: `AI: ${isObject ? "object" : "text"} output`,
        output: result.output,
      });
      return ok(
        isObject
          ? result.output
          : removeMDash
            ? result.text.replace(/\u2013|\u2014/g, "-")
            : result.text
      );
    } catch (error) {
      if (NoObjectGeneratedError.isInstance(error) && isObject && schema) {
        await this.trackUsage({
          ctx,
          model: resolvedModel,
          feature: isObject ? "generateObject" : "generateText",
          result: {
            usage: error.usage,
          },
        });

        if (error.text) {
          let parseFailure: unknown = error.cause ?? error;

          try {
            const repairedText = jsonrepair(error.text);
            const repairedObject = safeParseJson(repairedText);
            const parsed = schema.safeParse(repairedObject);

            if (parsed.success) {
              this.clearModelFailures(resolvedModel, isObject);
              return ok(parsed.data);
            }
            parseFailure = parsed.error;
          } catch (repairError) {
            parseFailure = repairError;
          }

          this.incrementModelFailure(resolvedModel, isObject, generationRun);

          if (repairAttempts <= 0) {
            if (retryAttempts > 0)
              return this.generateAttempt(getRetryParams(), isObject, generationRun);

            // BAD_GATEWAY: provider output failing the schema is an upstream fault (PARSE_ERROR maps to HTTP 400)
            return this.error("BAD_GATEWAY", "AI: Strict object from JSON repair failed", {
              cause: parseFailure,
            });
          }

          return this.generateAttempt(
            getRepairParams(
              repairJsonPrompt.compile({
                text: error.text,
                error: JSON.stringify(error.cause ?? "Unknown error"),
              })
            ),
            isObject,
            generationRun
          );
        }

        this.incrementModelFailure(resolvedModel, isObject, generationRun);

        if (retryAttempts > 0)
          return this.generateAttempt(getRetryParams(), isObject, generationRun);

        return this.error(
          "BAD_GATEWAY",
          "AI: Provider object from JSON repair failed without text",
          {
            cause: error,
          }
        );
      }

      this.incrementModelFailure(resolvedModel, isObject, generationRun);

      if (retryAttempts > 0) return this.generateAttempt(getRetryParams(), isObject, generationRun);

      return this.error(
        "BAD_GATEWAY",
        `AI: Provider failed to generate ${isObject ? "object" : "text"}: Unknown error`,
        {
          cause: error,
        }
      );
    }
  }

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
          model: this.models.language({ task, models, primaryRetries, adjustForHealth }),
          maxRetries: 0,
        });
        return removeMDash ? result.text.replaceAll("—", "-") : result.text;
      })
    );
  }

  async generateObject<T extends ZodType>(
    params: AIServiceGenerateObjectParams<T>
  ): ServerResultAsync<z.infer<T>> {
    return withSpan({ name: "service.ai.generateObject" }, async () => {
      return this.generate(params as AIServiceGenerateParams<T>) as ServerResultAsync<z.infer<T>>;
    });
  }

  async generateImage(
    params: AIServiceGenerateImageParams
  ): ServerResultAsync<GenerateImageResult> {
    return withSpan({ name: "service.ai.generateImage" }, async () => {
      const { model, ctx, ...rest } = params;
      const preparedModel = this.prepareImageModel(model);

      try {
        const result = await generateImage({ ...rest, model: preparedModel });
        await this.trackUsage({
          ctx,
          model,
          feature: "generateImage",
          result,
        });
        return ok(result);
      } catch (error) {
        if (NoImageGeneratedError.isInstance(error)) {
          return this.error("BAD_GATEWAY", "AI: No image generated", { cause: error });
        }
        return this.error("BAD_GATEWAY", "AI: No image generated: Unknown error", { cause: error });
      }
    });
  }

  async extractObject<T extends ZodType>(
    params: AIServiceExtractObjectParams<T>
  ): ServerResultAsync<z.infer<T>> {
    const { text, prompt = extractObjectPrompt, ...rest } = params;
    return this.generateObject({ ...rest, prompt: prompt.compile({ text }) });
  }

  async generateExtractedObject<T extends ZodType>(
    params: AIServiceGenerateExtractedObjectParams<T>
  ): ServerResultAsync<z.infer<T>> {
    return withSpan({ name: "service.ai.generateExtractedObject" }, async () => {
      const {
        extractor,
        removeMDash,
        schema,
        objectType,
        safeSchema,
        prompt,
        repairAttempts,
        initialRepairAttempts,
        repairModels,
        repairModel,
        messages,
        ...rest
      } = params;
      const textResult = await this.generate(params as AIServiceGenerateParams<ZodString>);
      if (textResult.isErr()) return err(textResult.error);

      return this.extractObject({
        schema,
        objectType,
        safeSchema,
        repairAttempts,
        initialRepairAttempts,
        repairModels,
        repairModel,
        ...rest,
        ...extractor,
        text: textResult.value,
      });
    });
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
