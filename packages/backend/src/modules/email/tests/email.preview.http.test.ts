import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Pool } from "pg";
import type { FunctionComponent } from "react";
import { createBackendApp } from "../../../app";
import { withServer } from "../../../test/http";
import { createTestPool } from "../../../test/postgresql";
import { EmailModule } from "../email.module";
import { EmailPreviewModule } from "../email.preview.module";
import type { EmailService, EmailTemplates } from "../email.service";

jest.mock("@m5kdev/commons/utils/trpc", () => ({
  transformer: {
    serialize: (value: unknown) => value,
    deserialize: (value: unknown) => value,
  },
}));

jest.mock("better-auth/node", () => ({
  toNodeHandler: () => () => undefined,
  fromNodeHeaders: (headers: unknown) => headers,
}));

const Template: FunctionComponent<Record<string, unknown>> = ({ previewText }) =>
  previewText as never;

const templates: EmailTemplates = {
  accountDeletion: { id: "account-deletion", react: Template },
  verification: { id: "verification", react: Template },
  waitlistConfirmation: { id: "waitlist-confirmation", react: Template },
  passwordReset: { id: "password-reset", react: Template },
  systemWaitlistNotification: { id: "system-waitlist-notification", react: Template },
  waitlistInvite: { id: "waitlist-invite", react: Template },
  waitlistUserInvite: { id: "waitlist-user-invite", react: Template },
  organizationInvite: { id: "organization-invite", react: Template },
};

describe("EmailPreviewModule HTTP", () => {
  let client: Pool;
  let outputDirectory: string;
  const previousNodeEnv = process.env.NODE_ENV;

  beforeEach(async () => {
    client = createTestPool();
    outputDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "m5kdev-email-preview-"));
    process.env.NODE_ENV = "test";
  });

  afterEach(async () => {
    process.env.NODE_ENV = previousNodeEnv;
    await client.end();
    await fs.rm(outputDirectory, { recursive: true, force: true });
  });

  it("serves the stored-email inbox in store mode when env is not production", async () => {
    const built = createBackendApp(
      {
        db: { client },
        app: {
          urls: { web: "http://localhost:5173" },
        },
        email: {
          mode: "store",
          from: "no-reply@example.com",
          outputDirectory,
        },
      },
      [new EmailModule(templates), new EmailPreviewModule()] as const
    );

    const email = built.modules.email.services.email as EmailService;
    const sent = await email.sendVerification("person@example.com", "https://example.com/verify");
    expect(sent.isOk()).toBe(true);

    await withServer(built.express.app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/__emails`);
      expect(response.status).toBe(200);
      const body = await response.text();
      expect(body).toContain("Stored emails");
      expect(body).toContain("verification");
    });
  });

  it("does not mount preview when mode is send", async () => {
    const built = createBackendApp(
      {
        db: { client },
        app: {
          urls: { web: "http://localhost:5173" },
        },
        email: {
          mode: "send",
          from: "no-reply@example.com",
          outputDirectory,
        },
      },
      [new EmailModule(templates), new EmailPreviewModule()] as const
    );

    await withServer(built.express.app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/__emails`);
      expect(response.status).toBe(404);
    });
  });

  it("does not mount preview in a deployed environment even when mode is store", async () => {
    const built = createBackendApp(
      {
        db: { client },
        env: { APP_ENV: "staging", APP_SLUG: "editorial-desk" },
        app: {
          urls: { web: "http://localhost:5173", api: "http://localhost:8080" },
        },
        email: {
          mode: "store",
          from: "no-reply@example.com",
          outputDirectory,
        },
      },
      [new EmailModule(templates), new EmailPreviewModule()] as const
    );

    await withServer(built.express.app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/__emails`);
      expect(response.status).toBe(404);
    });
  });

  it("uses mountPath in inbox and detail links", async () => {
    const mountPath = "/mail-preview";
    const built = createBackendApp(
      {
        db: { client },
        app: {
          urls: { web: "http://localhost:5173" },
        },
        email: {
          mode: "store",
          from: "no-reply@example.com",
          outputDirectory,
        },
      },
      [new EmailModule(templates), new EmailPreviewModule({ mountPath })] as const
    );

    const email = built.modules.email.services.email as EmailService;
    const sent = await email.sendVerification("person@example.com", "https://example.com/verify");
    expect(sent.isOk()).toBe(true);

    await withServer(built.express.app, async (baseUrl) => {
      const inbox = await fetch(`${baseUrl}${mountPath}`);
      expect(inbox.status).toBe(200);
      const inboxHtml = await inbox.text();
      expect(inboxHtml).toContain(`${mountPath}/`);
      expect(inboxHtml).not.toContain("/__emails");

      const detailHref = inboxHtml.match(/href="(\/mail-preview\/[^"]+)"/)?.[1];
      expect(detailHref).toBeDefined();

      const detail = await fetch(`${baseUrl}${detailHref}`);
      expect(detail.status).toBe(200);
      const detailHtml = await detail.text();
      expect(detailHtml).toContain(`${mountPath}/`);
      expect(detailHtml).not.toContain("/__emails");
    });
  });
});
