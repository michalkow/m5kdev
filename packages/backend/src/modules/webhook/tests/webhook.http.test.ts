import type { Pool } from "pg";
import { createBackendApp } from "../../../app";
import { prepareExperienceTables } from "../../../test/experience.fixtures";
import { withServer } from "../../../test/http";
import { createTestPool } from "../../../test/postgresql";
import { parseCallbackUrl } from "../../../test/webhook";
import * as authTables from "../../auth/auth.db";
import * as webhookTables from "../webhook.db";
import { WebhookModule } from "../webhook.module";
import type { WebhookService } from "../webhook.service";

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

const PROCESS_SECRET = "process-secret";
const API_URL = "https://api.example.test";

describe("Inbound callback HTTP", () => {
  let client: Pool;

  beforeEach(async () => {
    client = createTestPool();
    await prepareExperienceTables(client, webhookTables);
  });

  afterEach(async () => {
    await client.end();
  });

  function build(mountPath?: string) {
    const built = createBackendApp(
      {
        db: { client },
        schema: { ...authTables, ...webhookTables },
        app: { urls: { api: API_URL, web: "http://localhost:5173" } },
        env: { APP_ENV: "local", APP_SLUG: "m5kdev-test", WEBHOOK_SECRET: PROCESS_SECRET },
      },
      [new WebhookModule(mountPath)] as const
    );
    const service: WebhookService = built.modules.webhook.services.webhook;
    return { app: built.express.app, service };
  }

  it("completes an untyped wait from the query token and 409s a replay", async () => {
    const { app, service } = build("/hooks");

    await withServer(app, async (baseUrl) => {
      let callbackUrl = "";
      const statuses: number[] = [];
      const result = await service.waitForRequest<{ ping: string }>(async (url) => {
        callbackUrl = url;
        const { id, token } = parseCallbackUrl(url);
        const posted = await fetch(`${baseUrl}/hooks/${id}?token=${token}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ping: "pong" }),
        });
        statuses.push(posted.status);

        const replay = await fetch(`${baseUrl}/hooks/${id}?token=${token}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ping: "again" }),
        });
        statuses.push(replay.status);
      });
      expect(callbackUrl.startsWith(`${API_URL}/hooks/`)).toBe(true);
      expect(parseCallbackUrl(callbackUrl).token).toBe(PROCESS_SECRET);
      expect(statuses).toEqual([200, 409]);
      expect(result._unsafeUnwrap()).toEqual({ ping: "pong" });
    });
  });

  it("uses Bearer when present and ignores a matching query token", async () => {
    const { app, service } = build();

    await withServer(app, async (baseUrl) => {
      const statuses: number[] = [];
      const result = await service.waitForRequest(async (url) => {
        const { id, token } = parseCallbackUrl(url);
        const denied = await fetch(`${baseUrl}/webhook/${id}?token=${token}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: "Bearer wrong",
          },
          body: JSON.stringify({ ping: "no" }),
        });
        statuses.push(denied.status);

        const posted = await fetch(`${baseUrl}/webhook/${id}?token=wrong`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ ping: "yes" }),
        });
        statuses.push(posted.status);
      });
      expect(statuses).toEqual([401, 200]);
      expect(result._unsafeUnwrap()).toEqual({ ping: "yes" });
    });
  });

  it("falls back to the query token when Authorization is not Bearer", async () => {
    const { app, service } = build();

    await withServer(app, async (baseUrl) => {
      const statuses: number[] = [];
      const result = await service.waitForRequest(async (url) => {
        const { id, token } = parseCallbackUrl(url);
        const posted = await fetch(`${baseUrl}/webhook/${id}?token=${token}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: "Basic ignore-me",
          },
          body: JSON.stringify({ ping: "yes" }),
        });
        statuses.push(posted.status);
      });
      expect(statuses).toEqual([200]);
      expect(result._unsafeUnwrap()).toEqual({ ping: "yes" });
    });
  });

  it("returns 401 for a missing row even with WEBHOOK_SECRET", async () => {
    const { app } = build();

    await withServer(app, async (baseUrl) => {
      const response = await fetch(`${baseUrl}/webhook/missing-id?token=${PROCESS_SECRET}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      expect(response.status).toBe(401);
    });
  });
});
