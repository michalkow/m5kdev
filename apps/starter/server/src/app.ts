// biome-ignore-all assist/source/organizeImports: feature-gated module imports stay in marker blocks
// m5k:support:start
import { SupportModule } from "@m5kdev/backend/modules/support/support.module";
import {
  getDocumentationUrl,
  DOCUMENTATION_HOST as SUPPORT_DOCUMENTATION_HOST,
} from "../../documentation";
// m5k:support:end
// m5k:tags:start
import { TagModule } from "@m5kdev/backend/modules/tag/tag.module";
// m5k:tags:end
import { createBackendApp } from "@m5kdev/backend/app";
// m5k:ai:start
import { defineBackendModule } from "@m5kdev/backend/app";
// m5k:ai:end
import { isDeployedEnvironment, requireEnvValue } from "@m5kdev/backend/base/environment";
import { shutdownTelemetry } from "@m5kdev/backend/lib/otel";
import { shutdownPosthog } from "@m5kdev/backend/lib/posthog";
// m5k:ai:start
import { AIModule } from "@m5kdev/backend/modules/ai/ai.module";
import { createMemoryPersistence } from "@m5kdev/backend/modules/ai/ai.persistence";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
// m5k:ai:end
import { createBetterAuth } from "@m5kdev/backend/modules/auth/auth.lib";
import { AuthModule } from "@m5kdev/backend/modules/auth/auth.module";
import { EmailModule } from "@m5kdev/backend/modules/email/email.module";
import { EmailPreviewModule } from "@m5kdev/backend/modules/email/email.preview.module";
// m5k:files:start
import { FileModule } from "@m5kdev/backend/modules/file/file.module";
// m5k:files:end
// m5k:mcp:start
import { McpModule } from "@m5kdev/backend/modules/mcp/mcp.module";
// m5k:mcp:end
// m5k:notifications:start
import { NotificationModule } from "@m5kdev/backend/modules/notification/notification.module";
// m5k:notifications:end
// m5k:workflows:start
import { WorkflowModule } from "@m5kdev/backend/modules/workflow/workflow.module";
// m5k:workflows:end
import { templates } from "@starter-app/email";
import { emailResources } from "@starter-app/email/resources";
import {
  APP_LOCALE_CONFIG,
  APP_NAME,
  APP_ROLES_CONFIG,
} from "@starter-app/shared/modules/app/app.constants";
// m5k:notifications:start
import { NOTIFICATION_KINDS } from "@starter-app/shared/modules/notification/notification.constants";
// m5k:notifications:end
// m5k:docs-server:start
import { DOCUMENTATION_HOST } from "../../documentation";
// m5k:docs-server:end
// m5k:ai:start
import { createConversationMastra } from "./modules/conversation/conversation.mastra";
import { conversationPersistence } from "./modules/conversation/conversation.persistence";
// m5k:ai:end
// m5k:workflows:start
import { DemoWorkflowModule } from "./modules/demo-workflow/demo-workflow.module";
// m5k:workflows:end
import { PostsModule } from "./modules/posts/posts.module";
// m5k:test-harness:start
import { TestHarnessModule } from "./modules/test-harness/test-harness.module";
// m5k:test-harness:end
import * as schema from "./schema";

// Local fallbacks apply only when APP_ENV=local; deployed environments fail at boot.
const appUrl = requireEnvValue("VITE_APP_URL", { localDefault: "http://localhost:5173" });
const serverUrl = requireEnvValue("VITE_SERVER_URL", { localDefault: "http://localhost:8080" });
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL must point to the runtime PgBouncer connection");
// m5k:workflows:start
const redisUrl = requireEnvValue("REDIS_URL", { localDefault: "redis://127.0.0.1:6379" });
// m5k:workflows:end
const resendApiKey = process.env.RESEND_API_KEY;
const enableWaitlist = process.env.VITE_ENABLE_WAITLIST === "true";

// m5k:ai:start
const conversationMemory = createMemoryPersistence(conversationPersistence);
const openrouter = createOpenRouter({ apiKey: process.env.OPENROUTER_API_KEY ?? "" });
// m5k:ai:end

const connection = { connectionString: databaseUrl };

export const builtBackendApp = createBackendApp(
  {
    // m5k:support:start
    json: (defaults) => ({ ...defaults, limit: "5mb" }),
    // m5k:support:end
    db: connection,
    schema,
    onShutdown: async () => {
      const results = await Promise.allSettled([shutdownPosthog(), shutdownTelemetry()]);
      const failures = results.flatMap((result) =>
        result.status === "rejected" ? [result.reason] : []
      );
      if (failures.length > 0) throw new AggregateError(failures, "Failed to flush observability");
    },
    app: {
      name: APP_NAME,
      brand: { logo: new URL("/logo.svg", appUrl).href },
      urls: {
        web: appUrl,
        api: serverUrl,
      },
      locales: APP_LOCALE_CONFIG,
      roles: APP_ROLES_CONFIG,
    },
    i18n: {
      resources: emailResources,
    },
    spa: { root: "./client" },
    // m5k:docs-server:start
    ...(["server"].includes(DOCUMENTATION_HOST)
      ? { documentation: { root: "./documentation" } }
      : {}),
    // m5k:docs-server:end
    // m5k:workflows:start
    redis: {
      url: redisUrl,
      options: { maxRetriesPerRequest: null },
    },
    // m5k:workflows:end
    resend: resendApiKey ? { apiKey: resendApiKey } : undefined,
    email: {
      mode: resendApiKey ? "send" : "store",
      from: process.env.EMAIL_FROM ?? "no-reply@local.m5kdev.test",
      systemNotificationEmail: process.env.SYSTEM_NOTIFICATION_EMAIL ?? "ops@local.m5kdev.test",
      outputDirectory: process.env.EMAIL_OUTPUT_DIRECTORY ?? ".emails",
    },
    auth: {
      factory({ db, services, appConfig, i18n, mcp, experienceFlows }) {
        return createBetterAuth({
          orm: db.orm,
          schema: db.schema,
          services: {
            email: services.email.email,
          },
          app: appConfig,
          experienceFlows,
          i18n,
          mcp,
          config: {
            waitlist: enableWaitlist,
            provisionedAccountEmailDomain:
              process.env.PROVISIONED_EMAIL_DOMAIN ?? "provisioned.starter-app.local",
          },
          options: {
            secret: requireEnvValue("BETTER_AUTH_SECRET", {
              localDefault: "QJvCmK9UBuHAWbNr2vV3ROVt8XrBYV5d",
            }),
          },
        });
      },
    },
  },
  [
    new EmailModule(templates as never),
    new AuthModule(),
    // m5k:mcp:start
    new McpModule(),
    // m5k:mcp:end
    // m5k:ai:start
    new AIModule({
      libs: { mastra: (models) => createConversationMastra(models, conversationMemory), openrouter },
      options: {
        // With enforcement enabled, administrators can set User and Organization limits.
        allowances: process.env.AI_ENFORCE_ALLOWANCES === "true" ? {} : undefined,
      },
      vectorStore: conversationMemory.vector,
    }),
    defineBackendModule({
      id: "conversation-persistence",
      startup: conversationMemory.ready,
      shutdown: conversationMemory.close,
    }),
    // m5k:ai:end
    // m5k:files:start
    new FileModule(),
    // m5k:files:end
    // m5k:workflows:start
    new WorkflowModule({
      queues: {
        "starter-app-main": { concurrency: 5 },
      },
      defaultQueue: "starter-app-main",
      defaults: {
        timeout: 60_000,
        jobOptions: { removeOnComplete: { age: 3600 } },
      },
      reconcile: { enabled: true },
    }),
    new DemoWorkflowModule(),
    // m5k:workflows:end
    // m5k:notifications:start
    new NotificationModule({ kinds: NOTIFICATION_KINDS }),
    // m5k:notifications:end
    // m5k:tags:start
    new TagModule(),
    // m5k:tags:end
    // m5k:support:start
    new SupportModule({
      documentation: {
        applicationVersion: "0.0.0",
        allowedOrigins: [
          new URL(getDocumentationUrl({ url: process.env.VITE_DOCS_URL, serverUrl })).origin,
        ],
        manifestPath:
          process.env.SUPPORT_DOCUMENTATION_MANIFEST ??
          (!isDeployedEnvironment()
            ? "../docs/build/support-manifest.json"
            : ["server"].includes(SUPPORT_DOCUMENTATION_HOST)
              ? "./documentation/support-manifest.json"
              : undefined),
      },
      models:
        process.env.SUPPORT_ASSISTANT_MODEL || process.env.SUPPORT_TRANSLATION_MODEL
          ? {
              assistant: process.env.SUPPORT_ASSISTANT_MODEL
                ? {
                    model: process.env.SUPPORT_ASSISTANT_MODEL,
                    search: {
                      embeddingModel: requireEnvValue("SUPPORT_EMBEDDING_MODEL"),
                      indexName: "mastra_support_docs",
                      maxNewChunks: Number(process.env.SUPPORT_DOCS_MAX_NEW_CHUNKS ?? "256"),
                    },
                  }
                : undefined,
              translation: process.env.SUPPORT_TRANSLATION_MODEL
                ? {
                    model: process.env.SUPPORT_TRANSLATION_MODEL,
                    languages: (process.env.SUPPORT_TRANSLATION_LANGUAGES ?? "en,en-GB,pl")
                      .split(",")
                      .map((locale) => locale.trim()),
                  }
                : undefined,
            }
          : undefined,
      retentionDays: process.env.SUPPORT_RETENTION_DAYS
        ? Number(process.env.SUPPORT_RETENTION_DAYS)
        : undefined,
    }),
    // m5k:support:end
    new PostsModule(),
    new EmailPreviewModule({ allowDelete: !isDeployedEnvironment() }),
    // m5k:test-harness:start
    new TestHarnessModule(),
    // m5k:test-harness:end
  ] as const
);
