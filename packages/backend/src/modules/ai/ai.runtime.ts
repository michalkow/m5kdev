import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import type { MastraMemory } from "@mastra/core/memory";
import type { OpenRouterProvider } from "@openrouter/ai-sdk-provider";
import { SpanStatusCode } from "@opentelemetry/api";
import type { EmbeddingModel, ImageModel, LanguageModel } from "ai";
import type { ZodType } from "zod";
import { isServerResult } from "../../utils/result";
import { getTracer, withSpan } from "../../utils/telemetry";
import { classifyAIFailure, IncompleteOutputError, SafeOutputError } from "./ai.failure";
import { type ModelSelection, resolveTaskModels, type TaskModelLists } from "./ai.models";

export { SafeOutputError } from "./ai.failure";

type Language = Extract<LanguageModel, { specificationVersion: "v4" }>;
type Embedding = Extract<EmbeddingModel, { specificationVersion: "v4" }>;
type StreamResult = Awaited<ReturnType<Language["doStream"]>>;
type Part = StreamResult["stream"] extends ReadableStream<infer T> ? T : never;

export type AIAttribution =
  | { kind: "user"; userId: string; organizationId?: string | null }
  | { kind: "organization"; organizationId: string }
  | { kind: "platform" };

export type AIOperation = Readonly<{
  id: string;
  attribution: Readonly<AIAttribution>;
  feature: string;
}>;
export type AttemptStart = {
  id: string;
  operationId: string;
  executionId: string;
  attribution: AIAttribution;
  feature: string;
  model: string;
  createdAt: Date;
};
export type AttemptEnd = {
  status: "failed" | "succeeded" | "cancelled";
  generationId?: string;
  reportedModel?: string;
  reportedProvider?: string;
  traceId?: string;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  cost?: number;
};
export type StageAttempt = AttemptEnd & {
  id: string;
  model: string;
  executionId: string;
  finishReason?: string;
};
export type StageMetadata = { operationId: string; attempts: readonly StageAttempt[] };
export type AttemptJournal = {
  start(row: AttemptStart): Promise<void>;
  finish(id: string, value: AttemptEnd): Promise<void>;
};
export type RuntimeOptions = {
  taskModels?: TaskModelLists;
  modelFailureThreshold?: number;
  modelFailureInitialSkipRuns?: number;
  modelFailureMaxSkipRuns?: number;
};
type EndAttempt = (result: AttemptEnd, finishReason?: string, error?: unknown) => Promise<void>;
type ModelOptions = {
  safeSchema?: ZodType;
  /** Returns the strict validation error if this dispatch consumes the last repair attempt. */
  spendRepairAttempt?: (model: string) => Error | undefined;
};
type ModelState = { failures: number; nextProbe: number };
function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null
    ? Object.fromEntries(Object.entries(value))
    : {};
}
function measured(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}
function string(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function measurements(raw: unknown, metadata: unknown): Partial<AttemptEnd> {
  const usage = record(raw);
  const provider = record(record(metadata).openrouter);
  return {
    inputTokens: measured(usage.prompt_tokens),
    outputTokens: measured(usage.completion_tokens),
    totalTokens: measured(usage.total_tokens),
    cost: measured(usage.cost) ?? measured(record(provider.usage).cost),
    reportedProvider: string(provider.provider),
    traceId: string(provider.traceId),
  };
}
function modelUnavailable(error: unknown) {
  const { statusCode, status, code } = record(error);
  return (statusCode ?? status ?? code) === 404;
}
function retryable(error: unknown, signal?: AbortSignal) {
  if (signal?.aborted || error instanceof SafeOutputError) return false;
  // A reset while reading a 200 response can sit below both the SDK and fetch errors.
  const seen = new Set<object>();
  let transient = false;
  let current = error;
  while (typeof current === "object" && current !== null && !seen.has(current)) {
    seen.add(current);
    if ("name" in current && current.name === "AbortError") return false;
    const object = record(current);
    const status = object.statusCode ?? object.status ?? object.code;
    if (status === 401 || status === 403) return false;
    const retryStatus = status === 408 || status === 429 || object.isRetryable === true;
    if (typeof status === "number" && status >= 400 && status < 500 && !retryStatus) return false;
    transient ||=
      retryStatus ||
      (typeof status === "number" && status >= 500) ||
      (current instanceof TypeError && /network|fetch|socket/i.test(current.message)) ||
      ["ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "UND_ERR_SOCKET"].includes(String(status));
    current = "cause" in current ? current.cause : undefined;
  }
  return transient;
}
function requireComplete(finishReason: string, structured: boolean) {
  if (finishReason === "length" || finishReason === "content-filter") {
    const error = new IncompleteOutputError(finishReason);
    // Preserve ordered safe-output fallback on truncated structured attempts.
    // A content filter is terminal and must never be routed around.
    if (structured && finishReason === "length") throw new SafeOutputError(error, finishReason);
    throw error;
  }
}
function safeText(schema: ZodType | undefined, text: string, finishReason?: string) {
  if (!schema) return;
  try {
    schema.parse(JSON.parse(text));
  } catch (error) {
    throw new SafeOutputError(error, finishReason);
  }
}

function createOperation(attribution: AIAttribution, feature: string): AIOperation {
  return Object.freeze({
    id: randomUUID(),
    attribution: Object.freeze({ ...attribution }),
    feature,
  });
}

export class ManagedModels {
  private readonly attempts = new AsyncLocalStorage<StageAttempt[]>();

  async stage<T>(run: () => Promise<T>): Promise<{ result: T; metadata: StageMetadata }> {
    const attempts: StageAttempt[] = [];
    const result = await this.attempts.run(attempts, run);
    return { result, metadata: { operationId: this.current().id, attempts } };
  }

  private readonly scope = new AsyncLocalStorage<AIOperation>();
  private readonly health = {
    text: new Map<string, ModelState>(),
    structured: new Map<string, ModelState>(),
  };
  private readonly runs = { text: 0, structured: 0 };
  constructor(
    private readonly provider: OpenRouterProvider,
    private readonly journal: AttemptJournal,
    private readonly options: RuntimeOptions = {},
    private readonly admit?: (attribution: AIAttribution) => Promise<void>,
    private readonly reportAccountingError?: (error: unknown, attemptId: string) => void
  ) {}

  current(): AIOperation {
    const operation = this.scope.getStore();
    if (!operation) throw new Error("AI dispatch requires an attributed operation");
    return operation;
  }
  private inheritedOperation(attribution: AIAttribution) {
    const scope = this.scope.getStore();
    if (!scope) return;
    const owner = scope.attribution;
    if (owner.kind === "platform" && attribution.kind === "platform") return scope;
    if (
      owner.kind === "organization" &&
      attribution.kind === "organization" &&
      owner.organizationId === attribution.organizationId
    )
      return scope;
    if (
      owner.kind === "user" &&
      attribution.kind === "user" &&
      owner.userId === attribution.userId &&
      (owner.organizationId ?? null) === (attribution.organizationId ?? null)
    )
      return scope;
    return undefined;
  }
  async operation<T>(
    attribution: AIAttribution,
    feature: string,
    run: () => Promise<T>
  ): Promise<T> {
    const parent = this.inheritedOperation(attribution);
    const scope = parent ?? createOperation(attribution, feature);
    return withSpan(
      { name: `ai.${feature}`, captureContent: false, attributes: { "ai.operation.id": scope.id } },
      async (span) => {
        try {
          if (!parent) await this.admit?.(scope.attribution);
          const result = await this.scope.run(scope, run);
          if (isServerResult(result) && result.isErr())
            span.setAttribute("ai.failure.kind", classifyAIFailure(result.error));
          return result;
        } catch (error) {
          span.setAttribute("ai.failure.kind", classifyAIFailure(error));
          throw error;
        }
      }
    );
  }
  saveMemoryMessages(
    attribution: AIAttribution,
    memory: MastraMemory,
    messages: Parameters<MastraMemory["saveMessages"]>[0]["messages"]
  ) {
    const scope =
      this.inheritedOperation(attribution) ?? createOperation(attribution, "memory.save");
    return this.scope.run(scope, () => memory.saveMessages({ messages }));
  }

  private async start(scope: AIOperation, executionId: string, model: string, feature: string) {
    const id = randomUUID();
    await this.journal.start({
      id,
      operationId: scope.id,
      executionId,
      attribution: scope.attribution,
      feature,
      model,
      createdAt: new Date(),
    });
    return id;
  }
  private async finish(id: string, value: AttemptEnd) {
    for (let write = 0; write < 3; write++) {
      try {
        await this.journal.finish(id, value);
        return;
      } catch (error) {
        if (write === 2) this.reportAccountingError?.(error, id);
      }
    }
  }

  resolveSelection(selection: ModelSelection) {
    const baseline = resolveTaskModels(selection, this.options.taskModels);
    const primaryRetries = selection.primaryRetries ?? 1;
    if (!Number.isSafeInteger(primaryRetries) || primaryRetries < 0)
      throw new Error("Invalid primary retry count");
    return { baseline, primaryRetries };
  }

  language(
    selection: ModelSelection,
    config: ModelOptions = {},
    bound?: AIOperation,
    feature?: string
  ): Language {
    const { baseline, primaryRetries } = this.resolveSelection(selection);
    const execute = async <T>(
      signal: AbortSignal | undefined,
      structured: boolean,
      dispatch: (
        model: ReturnType<OpenRouterProvider["chat"]>,
        end: EndAttempt,
        exhausted: () => void
      ) => Promise<T>
    ) => {
      const scope = bound ?? this.current();
      const executionId = randomUUID();
      const kind = structured ? "structured" : "text";
      const run = config.spendRepairAttempt ? this.runs[kind] : ++this.runs[kind];
      const health = this.health[kind];
      const cooling = (model: string) => Number((health.get(model)?.nextProbe ?? 0) > run);
      const models =
        selection.adjustForHealth === false
          ? baseline
          : [...baseline].sort((a, b) => cooling(a) - cooling(b));
      for (const [index, model] of models.entries()) {
        const exhausted = () => {
          if (selection.adjustForHealth !== false) {
            const failures = (health.get(model)?.failures ?? 0) + 1;
            const delta = failures - (this.options.modelFailureThreshold ?? 2);
            const skips =
              delta < 0
                ? 0
                : Math.min(
                    (this.options.modelFailureInitialSkipRuns ?? 5) * 2 ** delta,
                    this.options.modelFailureMaxSkipRuns ?? 40
                  );
            health.set(model, { failures, nextProbe: run + skips + 1 });
          }
        };
        const limit = index === 0 ? primaryRetries : 0;
        for (let retry = 0; retry <= limit; retry++) {
          signal?.throwIfAborted();
          const lastRepairFailure = config.spendRepairAttempt?.(model);
          const prepared = this.provider.chat(model, { usage: { include: true } });
          const id = await this.start(scope, executionId, model, feature ?? scope.feature);
          // A stream outlives acquisition. Close the span when its journal entry settles.
          const span = getTracer().startSpan("ai.attempt", {
            attributes: {
              "ai.operation.id": scope.id,
              "ai.execution.id": executionId,
              "ai.attempt.id": id,
              "ai.request.model": model,
              "ai.task": selection.task,
              "ai.feature": feature ?? scope.feature,
              "ai.retry": retry,
              "ai.model.index": index,
            },
          });
          const attempts = this.attempts.getStore();
          let finalized = false;
          const end: EndAttempt = async (result, finishReason, error) => {
            if (finalized) return;
            finalized = true;
            attempts?.push({ id, model, executionId, finishReason, ...result });
            if (result.status !== "succeeded")
              span.setAttribute(
                "ai.failure.kind",
                result.status === "cancelled" ? "cancelled" : classifyAIFailure(error)
              );
            span.setAttributes({
              "ai.status": result.status,
              "ai.response.model": result.reportedModel,
              "ai.response.provider": result.reportedProvider,
              "ai.finish_reason": finishReason,
              "ai.input_tokens": result.inputTokens,
              "ai.output_tokens": result.outputTokens,
              "ai.cost.usd": result.cost,
            });
            span.setStatus({
              code: result.status === "succeeded" ? SpanStatusCode.OK : SpanStatusCode.ERROR,
            });
            span.end();
            if (result.status === "succeeded" && selection.adjustForHealth !== false)
              health.delete(model);
            await this.finish(id, result);
          };
          try {
            return await dispatch(prepared, end, exhausted);
          } catch (error) {
            await end({ status: signal?.aborted ? "cancelled" : "failed" }, undefined, error);
            const transient = retryable(error, signal);
            if (
              signal?.aborted ||
              (!transient && !modelUnavailable(error) && !(error instanceof SafeOutputError))
            )
              throw error;
            if (transient && retry < limit && !lastRepairFailure) continue;
            exhausted();
            if (lastRepairFailure) throw lastRepairFailure;
            if (index === models.length - 1) throw error;
            break;
          }
        }
      }
      throw new Error("No AI model available");
    };
    return {
      specificationVersion: "v4",
      provider: "openrouter",
      modelId: baseline[0],
      supportedUrls: this.provider.chat(baseline[0]).supportedUrls,
      doGenerate: (options) =>
        execute(
          options.abortSignal,
          !!config.safeSchema || options.responseFormat?.type === "json",
          async (model, end) => {
            const result = await model.doGenerate(protectedCall(options));
            const usage = {
              generationId: result.response?.id,
              reportedModel: result.response?.modelId,
              ...measurements(result.usage.raw, result.providerMetadata),
            };
            try {
              requireComplete(result.finishReason.unified, !!config.safeSchema);
              if (!result.content.some((part) => part.type === "tool-call"))
                safeText(
                  config.safeSchema,
                  result.content
                    .flatMap((part) => (part.type === "text" ? [part.text] : []))
                    .join(""),
                  result.finishReason.unified
                );
            } catch (error) {
              await end({ status: "failed", ...usage }, result.finishReason.unified, error);
              throw error;
            }
            await end({ status: "succeeded", ...usage }, result.finishReason.unified);
            return result;
          }
        ),
      doStream: (options) =>
        execute(
          options.abortSignal,
          !!config.safeSchema || options.responseFormat?.type === "json",
          async (model, end, exhausted) => {
            const result = await model.doStream(protectedCall(options));
            return observeStream(result, end, exhausted, options.abortSignal, config.safeSchema);
          }
        ),
    };
  }

  image(modelId: string): Extract<ImageModel, { specificationVersion: "v4" }> {
    const model = this.provider.imageModel(modelId);
    return {
      specificationVersion: "v4",
      provider: model.provider,
      modelId,
      maxImagesPerCall: model.maxImagesPerCall,
      doGenerate: async (options) => {
        const scope = this.current();
        const id = await this.start(scope, randomUUID(), modelId, scope.feature);
        try {
          const result = await model.doGenerate(protectedCall(options, false));
          await this.finish(id, {
            ...measurements(undefined, result.providerMetadata),
            ...result.usage,
            status: "succeeded",
            reportedModel: result.response.modelId,
          });
          return result;
        } catch (error) {
          await this.finish(id, { status: options.abortSignal?.aborted ? "cancelled" : "failed" });
          throw error;
        }
      },
    };
  }

  embedding(modelId: string, feature = "embedding", bound?: AIOperation): Embedding {
    const model = this.provider.textEmbeddingModel(modelId);
    return {
      specificationVersion: "v4",
      provider: model.provider,
      modelId,
      maxEmbeddingsPerCall: model.maxEmbeddingsPerCall,
      supportsParallelCalls: model.supportsParallelCalls,
      doEmbed: async (options) => {
        options.abortSignal?.throwIfAborted();
        const id = await this.start(bound ?? this.current(), randomUUID(), modelId, feature);
        try {
          const result = await model.doEmbed(protectedCall(options, false));
          const body = record(result.response?.body);
          const data = measurements(body.usage, result.providerMetadata);
          await this.finish(id, {
            ...data,
            status: "succeeded",
            generationId: string(body.id),
            reportedModel: string(body.model),
            totalTokens: data.totalTokens ?? result.usage?.tokens,
          });
          return result;
        } catch (error) {
          await this.finish(id, { status: options.abortSignal?.aborted ? "cancelled" : "failed" });
          throw error;
        }
      },
    };
  }
}

function protectedCall<
  T extends { providerOptions?: Parameters<Language["doGenerate"]>[0]["providerOptions"] },
>(options: T, includeUsage = true): T {
  const router = options.providerOptions?.openrouter;
  if (!router) return options;
  // OpenRouter merges provider options into the serialized request after the SDK standard fields.
  const allowed = { ...router };
  for (const field of [
    "model",
    "models",
    "usage",
    "stream",
    "messages",
    "prompt",
    "input",
    "response_format",
    "tools",
    "tool_choice",
  ]) {
    delete allowed[field];
  }
  if (includeUsage) allowed.usage = { include: true };
  return { ...options, providerOptions: { ...options.providerOptions, openrouter: allowed } };
}

/** Read the preamble before returning so an acquisition error can still select a fallback. */
async function observeStream(
  result: StreamResult,
  end: EndAttempt,
  exhausted: () => void,
  signal?: AbortSignal,
  schema?: ZodType
): Promise<StreamResult> {
  const reader = result.stream.getReader();
  const buffered: Part[] = [];
  let generationId: string | undefined;
  let reportedModel: string | undefined;
  let terminal: AttemptEnd | undefined;
  let finishReason: string | undefined;
  let released = false;
  async function next() {
    const { value, done } = await reader.read();
    if (done) {
      if (!terminal)
        throw Object.assign(new Error("Provider stream ended without a finish event"), {
          isRetryable: true,
        });
      return;
    }
    if (value.type === "error") throw value.error;
    if (value.type === "response-metadata") {
      generationId = value.id ?? generationId;
      reportedModel = value.modelId ?? reportedModel;
    }
    if (value.type === "finish") {
      finishReason = value.finishReason.unified;
      terminal = {
        status: value.finishReason.unified === "error" ? "failed" : "succeeded",
        generationId,
        reportedModel,
        ...measurements(value.usage.raw, value.providerMetadata),
      };
      requireComplete(finishReason, !!schema);
      if (terminal.status === "failed")
        throw Object.assign(new Error("Provider stream failed"), { isRetryable: true });
      if (released) await end(terminal, finishReason);
    }
    return value;
  }
  const fail = async (error: unknown) => {
    await reader.cancel(error).catch(() => {});
    await end(
      {
        ...terminal,
        status: signal?.aborted ? "cancelled" : "failed",
        generationId,
        reportedModel,
      },
      finishReason,
      error
    );
  };
  try {
    let text = "";
    let tool = false;
    while (!terminal) {
      const part = await next();
      if (!part) break;
      buffered.push(part);
      if (part.type === "tool-call" || part.type === "tool-input-start") tool = true;
      if (schema && !tool) {
        if (part.type === "text-delta") text += part.delta;
        continue;
      }
      if (!["stream-start", "response-metadata", "raw"].includes(part.type)) break;
    }
    if (schema && !tool) safeText(schema, text, finishReason);
    released = true;
    if (terminal) await end(terminal, finishReason);
  } catch (error) {
    await fail(error);
    throw error;
  }
  let position = 0;
  return {
    ...result,
    stream: new ReadableStream<Part>({
      async pull(controller) {
        try {
          if (position < buffered.length) {
            controller.enqueue(buffered[position++]);
            return;
          }
          const part = await next();
          if (part) controller.enqueue(part);
          else controller.close();
        } catch (error) {
          if (retryable(error, signal)) exhausted();
          await fail(error);
          controller.error(error);
        }
      },
      async cancel(reason) {
        await reader.cancel(reason);
        await end({ status: "cancelled", generationId, reportedModel });
      },
    }),
  };
}
