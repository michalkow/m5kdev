import assert from "node:assert/strict";
import test from "node:test";
import { WebhookService } from "@m5kdev/backend/modules/webhook/webhook.service";
import { ok } from "neverthrow";
import { ClayRepository } from "./dist/src/clay.repository.mjs";
import { ClayService } from "./dist/src/clay.service.mjs";

test("a rejected Clay request fails immediately instead of waiting for a callback", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }));
  const webhook = new WebhookService(
    {
      webhook: {
        create: async () => ok({ id: "request", createdAt: new Date() }),
        registerError: async () => ok(),
        findById: async () => ok({ status: "TIMEOUT" }),
      },
    },
    {},
    { apiUrl: "https://app.example", mountPath: "/callback", env: { WEBHOOK_SECRET: "fixture" } }
  );
  const clay = new ClayService({ clay: new ClayRepository() }, { webhook }, {});
  const result = await clay.waitForResponse("https://clay.example", {});
  assert.equal(result.error.code, "INTERNAL_SERVER_ERROR");
  assert.equal(result.error.cause.code, "BAD_GATEWAY");
});
