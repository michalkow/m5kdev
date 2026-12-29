import mustache from "mustache";
import type { ZodType } from "zod";
import type { ModelSelection } from "./ai.models";
import type { AIServiceGenerateExtractedObjectParams } from "./ai.service";

export type PromptSettings = {
  name?: string;
  type?: "text" | "chat";
  config?: {
    model?: string;
    temperature?: number;
    supported_languages?: string[];
  };
  version?: number;
  labels?: string[];
  tags?: string[];
};
export class Prompt<C extends Record<string, string>> {
  public prompt: string;
  public name?: PromptSettings["name"];
  public type: PromptSettings["type"];
  public config?: PromptSettings["config"];
  public version?: PromptSettings["version"];
  public labels?: PromptSettings["labels"];
  public tags?: PromptSettings["tags"];

  constructor(prompt: string, settings?: PromptSettings) {
    this.prompt = prompt;
    this.name = settings?.name;
    this.type = settings?.type ?? "text";
    this.config = settings?.config;
    this.version = settings?.version;
    this.labels = settings?.labels;
    this.tags = settings?.tags;
  }

  compile(context: C): string {
    return mustache.render(this.prompt.trim(), context).trim();
  }
}

export function createGeneratePromptParams<Args extends unknown[], Params extends ModelSelection>(
  factory: (...args: Args) => Params
): (...args: Args) => Params {
  return factory;
}

/** Keep the main instructions and the structured extractor in a single prompt factory. */
export function createExtractedObjectPromptParams<
  Args extends unknown[],
  Params extends AIServiceGenerateExtractedObjectParams<ZodType>,
>(factory: (...args: Args) => Params): (...args: Args) => Params {
  return factory;
}

/** Keeps the Agent instructions and model policy together in an app-owned prompt file. */
export function defineAgentPrompt<
  Args extends unknown[],
  P extends ModelSelection & { instructions: string },
>(factory: (...args: Args) => P): (...args: Args) => P {
  return factory;
}
