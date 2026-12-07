import type { Mastra } from "@mastra/core";
import { PgVector } from "@mastra/pg";
import type { OpenRouterProvider } from "@openrouter/ai-sdk-provider";
import type Replicate from "replicate";
import { createBackendRouterMap } from "../../app";
import type { AuthModule } from "../auth/auth.module";
import {
  BaseModule,
  type ModuleExpressContext,
  type ModuleRepositoriesContext,
  type ModuleServicesContext,
  type ModuleTRPCContext,
} from "../base/base.module";
import { AIAllowanceService } from "./ai.allowances";
import type * as aiTables from "./ai.db";
import { AiUsageRepository, AiVectorRepository } from "./ai.repository";
import { createAiConversationRouter } from "./ai.router";
import { AIService, type AIServiceOptions } from "./ai.service";
import { createAITRPC } from "./ai.trpc";
import { type AiVectorStoreConfig, createAiVectorStore } from "./ai.vector";
import { IdeogramRepository } from "./ideogram/ideogram.repository";
import { IdeogramService } from "./ideogram/ideogram.service";

export type AIModuleConfig<MastraInstance extends Mastra, Namespace extends string = string> = {
  namespace?: Namespace;
  enableIdeogram?: boolean;
  libs: {
    mastra?: MastraInstance | ((models: import("./ai.runtime").ManagedModels) => MastraInstance);
    openrouter?: OpenRouterProvider;
    replicate?: Replicate;
  };
  options?: AIServiceOptions;
  /**
   * Either a preconfigured store (caller owns its lifecycle) or a config the
   * module resolves via {@link createAiVectorStore} and closes on shutdown:
   * PostgreSQL uses a runtime connection; initialization is an explicit deployment step.
   */
  vectorStore?: PgVector | AiVectorStoreConfig;
};

type AIModuleDeps = { auth: AuthModule };
type AIModuleTables = typeof aiTables;
type AIModuleRepositories = {
  aiUsage: AiUsageRepository;
  ideogram?: IdeogramRepository;
  aiVector?: AiVectorRepository;
};
type AIModuleServices<MastraInstance extends Mastra> = {
  ai: AIService<MastraInstance>;
  aiAllowances: AIAllowanceService;
  ideogram?: IdeogramService;
};
type AIModuleRouters<Namespace extends string> = {
  [K in Namespace]: ReturnType<typeof createAITRPC>;
};

export class AIModule<
  MastraInstance extends Mastra,
  const Namespace extends string = "ai",
> extends BaseModule<
  AIModuleDeps,
  AIModuleTables,
  AIModuleRepositories,
  AIModuleServices<MastraInstance>,
  AIModuleRouters<Namespace>
> {
  readonly id = "ai";
  override readonly dependsOn = ["auth"] as const;

  private ownedVectorStore?: PgVector;

  constructor(private readonly config: AIModuleConfig<MastraInstance, Namespace>) {
    super();
  }

  private resolveVectorStore(args: {
    env: Record<string, string | undefined>;
    databaseUrl?: string;
  }): PgVector | undefined {
    if (!this.config.vectorStore) return undefined;
    if (this.config.vectorStore instanceof PgVector) return this.config.vectorStore;
    this.ownedVectorStore ??= createAiVectorStore(this.config.vectorStore, {
      env: args.env,
      databaseUrl: args.databaseUrl,
    });
    return this.ownedVectorStore;
  }

  override repositories({ db, env }: ModuleRepositoriesContext<AIModuleDeps, AIModuleTables>) {
    const vectorStore = this.resolveVectorStore({ env, databaseUrl: db.url });
    return {
      aiUsage: new AiUsageRepository({
        orm: db.orm,
        schema: db.schema,
        table: db.schema.aiUsage,
      }),
      ...(this.config.enableIdeogram ? { ideogram: new IdeogramRepository() } : {}),
      ...(vectorStore ? { aiVector: new AiVectorRepository(vectorStore) } : {}),
    };
  }

  override async shutdown() {
    await this.ownedVectorStore?.disconnect();
  }

  override services({ repositories }: ModuleServicesContext<AIModuleDeps, AIModuleRepositories>) {
    const ideogram = repositories.ideogram
      ? new IdeogramService({ ideogram: repositories.ideogram }, undefined as never)
      : undefined;

    const aiAllowances = new AIAllowanceService(
      repositories.aiUsage,
      this.config.options?.allowances
    );
    return {
      aiAllowances,
      ...(ideogram ? { ideogram } : {}),
      ai: new AIService<MastraInstance>(
        { aiUsage: repositories.aiUsage, aiVector: repositories.aiVector },
        { ideogram, allowances: aiAllowances },
        this.config.libs,
        this.config.options
      ),
    };
  }

  override trpc({
    trpc,
    services,
  }: ModuleTRPCContext<AIModuleDeps, AIModuleServices<MastraInstance>>) {
    const namespace = (this.config.namespace ?? "ai") as Namespace;
    return createBackendRouterMap(namespace, createAITRPC(trpc, services.aiAllowances));
  }

  override express({
    infra,
    services,
    authMiddleware,
  }: ModuleExpressContext<AIModuleDeps, AIModuleServices<MastraInstance>>) {
    if (!authMiddleware) return;
    infra.express.use(
      "/ai",
      createAiConversationRouter({
        authMiddleware,
        aiService: services.ai,
      })
    );
  }
}
