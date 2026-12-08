import { Agent, type AgentConfig, type AgentExecutionOptions } from "@mastra/core/agent";
import type { ObservationalMemoryOptions, SharedMemoryConfig } from "@mastra/core/memory";
import { RequestContext } from "@mastra/core/request-context";
import type { ZodType } from "zod";
import type { ModelSelection } from "./ai.models";
import type { AIOperation, ManagedModels } from "./ai.runtime";

type AgentPrompt = ModelSelection & {
  instructions: string;
  modelSettings?: AgentExecutionOptions["modelSettings"];
};
const policies = new WeakMap<object, AgentPrompt>();
const contexts = new WeakMap<RequestContext, AIOperation>();

export function createManagedAgent<const Id extends string>(
  models: ManagedModels,
  config: Omit<AgentConfig<Id>, "instructions" | "model" | "maxRetries" | "defaultOptions">,
  prompt: AgentPrompt
): Agent<Id> {
  if ("defaultOptions" in config) throw new Error("Specify Agent options on the managed execution");
  const agent = new Agent({
    ...config,
    instructions: prompt.instructions,
    model: models.language(prompt),
    maxRetries: 0,
  });
  policies.set(agent, prompt);
  return agent;
}

export type NativeAgentOptions = Omit<
  AgentExecutionOptions,
  | "model"
  | "instructions"
  | "system"
  | "structuredOutput"
  | "maxProcessorRetries"
  | "prepareStep"
  | "inputProcessors"
  | "modelSettings"
  | "memory"
> & {
  /** Run an app-owned check before each model step. Throw to stop execution. */
  beforeStep?: (stepNumber: number) => void | Promise<void>;
  modelSettings?: Omit<NonNullable<AgentExecutionOptions["modelSettings"]>, "maxRetries">;
  memory?: Pick<NonNullable<AgentExecutionOptions["memory"]>, "thread" | "resource">;
};

export function agentPolicy(agent: object) {
  const prompt = policies.get(agent);
  if (!prompt) throw new Error("Register the Agent with createManagedAgent");
  return prompt;
}

export function managedAgentOptions(
  models: ManagedModels,
  agent: object,
  options: NativeAgentOptions,
  safeSchema?: ZodType
): AgentExecutionOptions & { model: ReturnType<ManagedModels["language"]> } {
  const prompt = agentPolicy(agent);
  const scope = models.current();
  // Structural typing allows a wider native options object to reach this boundary.
  for (const key of [
    "instructions",
    "system",
    "structuredOutput",
    "prepareStep",
    "inputProcessors",
  ]) {
    if (key in options) throw new Error("Managed Agent execution owns " + key);
  }
  if (options.memory && "options" in options.memory)
    throw new Error("Configure managed Memory on the registered Agent");
  const requestContext = new RequestContext();
  for (const [key, value] of options.requestContext?.entries() ?? []) {
    if (key !== "userId" && key !== "organizationId") requestContext.set(key, value);
  }
  if (scope.attribution.kind !== "platform" && scope.attribution.organizationId)
    requestContext.set("organizationId", scope.attribution.organizationId);
  if (scope.attribution.kind === "user") requestContext.set("userId", scope.attribution.userId);
  contexts.set(requestContext, scope);
  const { beforeStep, ...nativeOptions } = options;
  return {
    ...nativeOptions,
    ...(beforeStep
      ? {
          prepareStep: async ({ stepNumber }) => {
            await beforeStep(stepNumber);
          },
        }
      : {}),
    requestContext,
    model: models.language(prompt, { safeSchema }, scope),
    modelSettings: { ...prompt.modelSettings, ...options.modelSettings, maxRetries: 0 },
    maxProcessorRetries: 0,
  };
}

type MaintenancePrompt = ModelSelection & {
  instruction?: string;
  modelSettings?: AgentExecutionOptions["modelSettings"];
};
export function managedMemoryOptions(
  models: ManagedModels,
  config: {
    embeddingModel: string;
    observation?: MaintenancePrompt &
      Omit<
        NonNullable<ObservationalMemoryOptions["observation"]>,
        "model" | "instruction" | "modelSettings"
      >;
    reflection?: MaintenancePrompt &
      Omit<
        NonNullable<ObservationalMemoryOptions["reflection"]>,
        "model" | "instruction" | "modelSettings"
      >;
    memory: Omit<SharedMemoryConfig, "embedder" | "options"> & {
      options?: Omit<
        NonNullable<SharedMemoryConfig["options"]>,
        "observationalMemory" | "generateTitle" | "threads"
      > & {
        generateTitle?: boolean;
      };
    };
    observationalMemory?: Omit<ObservationalMemoryOptions, "model" | "observation" | "reflection">;
  }
): SharedMemoryConfig {
  if (
    config.memory.options?.generateTitle !== undefined &&
    typeof config.memory.options.generateTitle !== "boolean"
  ) {
    throw new Error(
      "Managed Memory titles use the Agent model. Set generateTitle to true or false."
    );
  }
  const embedder = models.embedding(config.embeddingModel, "memory.embedding");
  function maintenance(prompt: MaintenancePrompt | undefined, feature: string) {
    return {
      ...prompt,
      model: ({ requestContext }: { requestContext: RequestContext }) =>
        models.language(
          prompt ?? { task: "chat" },
          {},
          contexts.get(requestContext) ?? models.current(),
          feature
        ),
      modelSettings: { ...prompt?.modelSettings, maxRetries: 0 },
    };
  }
  return {
    ...config.memory,
    embedder: {
      ...embedder,
      specificationVersion: "v3",
      async doEmbed(options) {
        const result = await embedder.doEmbed(options);
        return {
          ...result,
          warnings: result.warnings.map((w) =>
            w.type === "deprecated" ? { type: "other" as const, message: w.message } : w
          ),
        };
      },
    },
    embedderOptions: { ...config.memory.embedderOptions, maxRetries: 0 },
    options: {
      ...config.memory.options,
      observationalMemory:
        config.observationalMemory || config.observation || config.reflection
          ? {
              ...config.observationalMemory,
              observation: maintenance(config.observation, "memory.observe"),
              reflection: maintenance(config.reflection, "memory.reflect"),
            }
          : false,
    },
  };
}
