import { drizzle } from "drizzle-orm/node-postgres";
import { err } from "neverthrow";
import type { Pool } from "pg";
import { prepareExperienceTables } from "../../../test/experience.fixtures";
import { createTestPool } from "../../../test/postgresql";
import { parseCallbackUrl } from "../../../test/webhook";
import { ServerError } from "../../../utils/errors";
import { webhook } from "../webhook.db";
import { WebhookRepository } from "../webhook.repository";
import { WebhookService, type WebhookServiceConfig } from "../webhook.service";

const schema = { webhook };
const API_URL = "https://api.example.test";
const PROCESS_SECRET = "process-secret";

function createService(client: Pool, config?: Partial<WebhookServiceConfig>): WebhookService {
  const orm = drizzle(client, { schema });
  const repository = new WebhookRepository({
    orm,
    schema,
    table: schema.webhook,
  });
  return new WebhookService({ webhook: repository }, undefined as never, {
    apiUrl: API_URL,
    mountPath: "/webhook",
    secrets: { clay: "clay-secret" },
    ...config,
    env: {
      WEBHOOK_SECRET: PROCESS_SECRET,
      ...config?.env,
    },
  });
}

describe("WebhookService.waitForRequest mint", () => {
  let client: Pool;

  beforeEach(async () => {
    client = createTestPool();
    await prepareExperienceTables(client, schema);
  });

  afterEach(async () => {
    await client.end();
  });

  it.each(["deadline", "provider failure"])(
    "keeps a completed response after %s",
    async (reason) => {
      const service = createService(client);
      const result = await service.waitForRequest(async (url) => {
        const { id } = parseCallbackUrl(url);
        (await service.completed(id, { accepted: true }))._unsafeUnwrap();
        if (reason === "provider failure") throw new Error("late failure");
        await new Promise((resolve) => setTimeout(resolve, 5));
      }, 0);
      expect(result._unsafeUnwrap()).toEqual({ accepted: true });
    }
  );

  it("returns a delivery committed between the WAITING read and timeout write", async () => {
    const service = createService(client);
    const repository = service.repository.webhook;
    const timeout = repository.timeout.bind(repository);
    const attempt = jest.spyOn(repository, "timeout").mockImplementationOnce(async (id) => {
      (await service.completed(id, { accepted: true }))._unsafeUnwrap();
      return timeout(id);
    });

    const result = await service.waitForRequest(() => undefined, 0);
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(result._unsafeUnwrap()).toEqual({ accepted: true });
  });

  it.each(["findById", "timeout", "registerError"] as const)(
    "reports a storage failure in %s to the waiter",
    async (operation) => {
      const service = createService(client);
      const failure = new ServerError({ code: "INTERNAL_SERVER_ERROR", message: "Storage failed" });
      jest.spyOn(service.repository.webhook, operation).mockResolvedValueOnce(err(failure));
      const result = await service.waitForRequest(() => {
        if (operation === "registerError") throw new Error("Provider failed");
      }, 0);
      expect(result._unsafeUnwrapErr()).toBe(failure);
    }
  );

  it("accepts just one concurrent terminal write", async () => {
    const repository = new WebhookRepository({
      orm: drizzle(client, { schema }),
      schema,
      table: webhook,
    });
    const { id } = (await repository.create({ timeoutSec: 60 }))._unsafeUnwrap();
    const results = await Promise.all([
      repository.completed(id, "first"),
      repository.completed(id, "second"),
      repository.timeout(id),
      repository.registerError(id, "ERROR_CALLBACK", "late failure"),
    ]);
    expect(results.filter((result) => result.isOk())).toHaveLength(1);
    expect(results.flatMap((result) => (result.isErr() ? [result.error.code] : []))).toEqual([
      "CONFLICT",
      "CONFLICT",
      "CONFLICT",
    ]);
  });

  it("records an unanswered deadline and rejects later deliveries", async () => {
    const service = createService(client);
    let id = "";
    const result = await service.waitForRequest((url) => {
      id = parseCallbackUrl(url).id;
    }, 0);
    expect(result._unsafeUnwrapErr().code).toBe("GATEWAY_TIMEOUT");
    expect((await service.completed(id, {}))._unsafeUnwrapErr().code).toBe("CONFLICT");
  });

  it("preserves JSON-looking strings as strings rather than reparsing payloads", async () => {
    const service = createService(client);
    const result = await service.waitForRequest<string>(async (url) => {
      const { id } = parseCallbackUrl(url);
      await service.completed(id, '{"message":"string payload"}');
    });
    expect(result._unsafeUnwrap()).toBe('{"message":"string payload"}');
  });

  it("returns an error when an untyped wait has no WEBHOOK_SECRET", async () => {
    const service = createService(client, { env: { WEBHOOK_SECRET: undefined } });
    const result = await service.waitForRequest(async () => undefined);
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.code).toBe("INTERNAL_SERVER_ERROR");
      expect(result.error.message).toBe("WEBHOOK_SECRET is not set");
    }
    const count = await client.query(
      `SELECT COUNT(*) AS n FROM "${process.env.DATABASE_SCHEMA}".webhook`
    );
    expect(Number(count.rows[0]?.n ?? 0)).toBe(0);
  });

  it("returns an error when the name is not in module secrets", async () => {
    const service = createService(client);
    const result = await service.waitForRequest(async () => undefined, 60, { name: "missing" });
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.code).toBe("BAD_REQUEST");
    }
    const count = await client.query(
      `SELECT COUNT(*) AS n FROM "${process.env.DATABASE_SCHEMA}".webhook`
    );
    expect(Number(count.rows[0]?.n ?? 0)).toBe(0);
  });

  it("mints an untyped callback URL from Kernel api URL with WEBHOOK_SECRET as token", async () => {
    const service = createService(client);
    let callbackUrl = "";
    let accepted = false;
    const result = await service.waitForRequest<{ ok: boolean }>(async (url) => {
      callbackUrl = url;
      const { id } = parseCallbackUrl(url);
      accepted = (await service.completed(id, { ok: true })).isOk();
    });
    expect(accepted).toBe(true);
    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value).toEqual({ ok: true });
    }
    expect(callbackUrl).toBe(
      `${API_URL}/webhook/${parseCallbackUrl(callbackUrl).id}?token=${PROCESS_SECRET}`
    );
  });

  it("embeds the named secret when name is set and secret is not", async () => {
    const service = createService(client);
    let callbackUrl = "";
    const result = await service.waitForRequest(
      async (url) => {
        callbackUrl = url;
        const { id } = parseCallbackUrl(url);
        await service.completed(id, { named: true });
      },
      60,
      { name: "clay" }
    );
    expect(result.isOk()).toBe(true);
    expect(parseCallbackUrl(callbackUrl).token).toBe("clay-secret");
    expect(callbackUrl.startsWith(`${API_URL}/webhook/`)).toBe(true);
  });

  it("embeds the row secret when secret is set even if name is also set", async () => {
    const service = createService(client);
    let callbackUrl = "";
    const result = await service.waitForRequest(
      async (url) => {
        callbackUrl = url;
        const { id } = parseCallbackUrl(url);
        await service.completed(id, { own: true });
      },
      60,
      { name: "clay", secret: "row-secret" }
    );
    expect(result.isOk()).toBe(true);
    expect(parseCallbackUrl(callbackUrl).token).toBe("row-secret");
  });

  it("prefers NGROK_LOCALHOST_TUNNEL over Kernel api URL", async () => {
    const service = createService(client, {
      env: { NGROK_LOCALHOST_TUNNEL: "https://tunnel.example.test/" },
    });
    let callbackUrl = "";
    const result = await service.waitForRequest(async (url) => {
      callbackUrl = url;
      const { id } = parseCallbackUrl(url);
      await service.completed(id, {});
    });
    expect(result.isOk()).toBe(true);
    expect(callbackUrl.startsWith("https://tunnel.example.test/webhook/")).toBe(true);
    expect(callbackUrl.includes("token=")).toBe(true);
  });

  it("returns a Result when the callback throws", async () => {
    const service = createService(client);
    const result = await service.waitForRequest(() => {
      throw new Error("side effect failed");
    });
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.code).toBe("INTERNAL_SERVER_ERROR");
      expect(result.error.message).toBe("Error callback failed");
    }
  });

  it("returns CONFLICT when completing a non-waiting row", async () => {
    const service = createService(client);
    let waitId = "";
    const waited = service.waitForRequest(async (url) => {
      waitId = parseCallbackUrl(url).id;
      await service.completed(waitId, { first: true });
    });
    const first = await waited;
    expect(first.isOk()).toBe(true);
    const second = await service.completed(waitId, { second: true });
    expect(second.isErr()).toBe(true);
    if (second.isErr()) {
      expect(second.error.code).toBe("CONFLICT");
    }
  });

  it("rejects WEBHOOK_SECRET for a named wait", async () => {
    const service = createService(client);
    let denial: string | undefined;
    let accepted = false;
    const result = await service.waitForRequest(
      async (url) => {
        const { id } = parseCallbackUrl(url);
        const unauthorized = await service.receive({
          id,
          token: PROCESS_SECRET,
          payload: { hacked: true },
        });
        if (unauthorized.isErr()) denial = unauthorized.error.code;
        const authorized = await service.receive({
          id,
          token: "clay-secret",
          payload: { ok: true },
        });
        accepted = authorized.isOk();
      },
      60,
      { name: "clay" }
    );
    expect(denial).toBe("UNAUTHORIZED");
    expect(accepted).toBe(true);
    expect(result._unsafeUnwrap()).toEqual({ ok: true });
  });

  it("returns GATEWAY_TIMEOUT as a Result when the wait expires", async () => {
    const service = createService(client);
    const result = await service.waitForRequest(async () => undefined, 0);
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.code).toBe("GATEWAY_TIMEOUT");
    }
  });
});
