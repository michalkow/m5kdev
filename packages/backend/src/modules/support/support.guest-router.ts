import { supportGuestSendMessageSchema } from "@m5kdev/commons/modules/support/support.schema";
import { type Request, type RequestHandler, Router } from "express";
import { z } from "zod";
import type { ServerResultAsync } from "../../base/base.dto";
import { getSupportGuestProduct } from "./support.config";
import { supportSchemas } from "./support.dto";
import type { SupportService } from "./support.service";
import type { SupportContext, SupportGuestConfig } from "./support.types";

/** Guest transport exposes customer operations only; Support owns identity and access checks. */
export function createSupportGuestRouter(
  service: SupportService,
  config: SupportGuestConfig
): Router {
  const router = Router({ mergeParams: true });
  const productOf = (req: Request): string =>
    typeof req.params.product === "string" ? req.params.product : "";
  router.use((req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    res.removeHeader("Access-Control-Allow-Credentials");
    const product = getSupportGuestProduct({ config, product: productOf(req) });
    if (!product) {
      res.status(404).json({ code: "NOT_FOUND", message: "Guest support product is unavailable" });
      return;
    }
    const origin = req.get("Origin");
    if (origin && !product.allowedOrigins.includes(origin)) {
      res.status(403).json({ code: "FORBIDDEN", message: "Support origin is not allowed" });
      return;
    }
    if (origin) {
      res.set("Access-Control-Allow-Origin", origin);
      res.vary("Origin");
    }
    if (req.method === "OPTIONS") {
      res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
      res.status(204).end();
      return;
    }
    next();
  });
  const paths: Record<string, Record<string, unknown>> = {};
  const register = <I, O>(
    method: "get" | "post",
    path: string,
    operationId: string,
    inputSchema: z.ZodType<I>,
    outputSchema: z.ZodType<O>,
    input: (req: Request) => unknown,
    handle: (value: I, ctx: SupportContext, req: Request) => ServerResultAsync<O>,
    publicAccess = false
  ): void => {
    const endpoint: RequestHandler = async (req, res) => {
      const token = req.get("Authorization")?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
      if (!publicAccess && !token) {
        res.status(401).json({ code: "UNAUTHORIZED", message: "Guest support token required" });
        return;
      }
      const parsed = inputSchema.safeParse(input(req));
      if (!parsed.success) {
        res.status(400).json({
          code: "BAD_REQUEST",
          message: "Invalid support request",
          issues: parsed.error.issues,
        });
        return;
      }
      const result = await handle(
        parsed.data,
        { guest: { product: productOf(req), token: token ?? "" } },
        req
      );
      if (result.isErr())
        res.status(result.error.getHTTPStatusCode()).json({
          code: result.error.code,
          message: result.error.is5xxError()
            ? "Support is temporarily unavailable"
            : result.error.message,
        });
      else res.json(result.value);
    };
    router[method](path, endpoint);
    const toJson = (schema: z.ZodType): Record<string, unknown> =>
      z.toJSONSchema(schema, {
        unrepresentable: "any",
        override: ({ zodSchema, jsonSchema }) => {
          if (zodSchema._zod.def.type === "date")
            Object.assign(jsonSchema, { type: "string", format: "date-time" });
        },
      });
    const inputJson = z.toJSONSchema(inputSchema, { io: "input", unrepresentable: "any" });
    const properties = { ...inputJson.properties };
    if (path.includes(":id")) delete properties.id;
    const required = (inputJson.required ?? []).filter((key) => key !== "id");
    const parameters: Record<string, unknown>[] = path.includes(":id")
      ? [{ name: "id", in: "path", required: true, schema: { type: "string" } }]
      : [];
    if (method === "get")
      for (const [name, schema] of Object.entries(properties))
        parameters.push({ name, in: "query", required: required.includes(name), schema });
    const wirePath = path.replace(":id", "{id}");
    paths[wirePath] ??= {};
    paths[wirePath][method] = {
      operationId,
      parameters,
      security: publicAccess ? [] : [{ guestToken: [] }],
      ...(method === "post"
        ? {
            requestBody: {
              required: true,
              content: { "application/json": { schema: { ...inputJson, properties, required } } },
            },
          }
        : {}),
      responses: {
        "200": {
          description: "Successful operation",
          content: { "application/json": { schema: toJson(outputSchema) } },
        },
        "400": { description: "Invalid input" },
        "401": { description: "Missing, expired or invalid token" },
        "403": { description: "Operation forbidden" },
        "404": { description: "Content unavailable" },
        "409": { description: "Idempotency or version conflict" },
        "429": { description: "Allowance reached" },
      },
    };
  };
  const sessionSchema = z
    .object({
      email: z.email().max(254),
      name: z.string().trim().min(1).max(200).optional(),
      externalId: z.string().trim().min(1).max(200).optional(),
      uiLocale: z.string().min(2).max(35).optional(),
    })
    .strict();
  // req.ip follows Express's configured trusted-proxy policy, never a body/header override.
  register(
    "post",
    "/sessions",
    "createGuestSession",
    sessionSchema,
    z.object({ token: z.string(), expiresAt: z.date() }),
    (req) => req.body,
    (input, ctx, req) =>
      service.createGuestSession(
        { ...input, product: ctx.guest?.product ?? "" },
        req.ip ?? req.socket.remoteAddress ?? "unknown"
      ),
    true
  );
  const command = (req: Request): unknown => ({ ...req.body, id: req.params.id });
  const query = (req: Request): Record<string, unknown> => ({
    ...req.query,
    limit: req.query.limit === undefined ? undefined : Number(req.query.limit),
    active:
      req.query.active === "true" ? true : req.query.active === "false" ? false : req.query.active,
  });
  register(
    "get",
    "/cases",
    "listCases",
    supportSchemas.input.list,
    supportSchemas.output.list,
    query,
    (input, ctx) => service.listCases(input, ctx)
  );
  register(
    "post",
    "/cases",
    "createCase",
    supportSchemas.input.createCase.omit({ userId: true, experienceId: true }).strict(),
    supportSchemas.output.case,
    (req) => req.body,
    (input, ctx) => service.createCase(input, ctx)
  );
  register(
    "get",
    "/cases/:id",
    "getCase",
    supportSchemas.input.history,
    supportSchemas.output.transcript,
    (req) => ({
      ...query(req),
      id: req.params.id,
      beforeSequence:
        req.query.beforeSequence === undefined ? undefined : Number(req.query.beforeSequence),
    }),
    (input, ctx) => service.getCase(input, ctx)
  );
  register(
    "post",
    "/cases/:id/messages",
    "sendMessage",
    supportGuestSendMessageSchema,
    supportSchemas.output.message,
    command,
    (input, ctx) => service.sendMessage({ ...input, visibility: "public", preview: false }, ctx)
  );
  register(
    "get",
    "/cases/:id/changes",
    "sync",
    supportSchemas.input.sync,
    supportSchemas.output.sync,
    (req) => ({ ...query(req), id: req.params.id }),
    (input, ctx) => service.sync(input, ctx)
  );
  register(
    "post",
    "/cases/:id/read",
    "markRead",
    supportSchemas.input.markRead,
    supportSchemas.output.markRead,
    command,
    (input, ctx) => service.markRead(input, ctx)
  );
  register(
    "post",
    "/cases/:id/human",
    "requestHuman",
    supportSchemas.input.read,
    supportSchemas.output.case,
    command,
    (input, ctx) => service.requestHuman(input, ctx)
  );
  register(
    "post",
    "/cases/:id/uploads",
    "initiateAttachment",
    supportSchemas.input.upload,
    supportSchemas.output.upload,
    command,
    (input, ctx) => service.initiateAttachment(input, ctx)
  );
  register(
    "post",
    "/cases/:id/download",
    "downloadAttachment",
    supportSchemas.input.download,
    supportSchemas.output.download,
    command,
    (input, ctx) => service.downloadAttachment(input, ctx)
  );
  register(
    "post",
    "/cases/:id/translate",
    "requestTranslation",
    supportSchemas.input.translate,
    supportSchemas.output.work,
    command,
    (input, ctx) => service.requestTranslation(input, ctx)
  );
  register(
    "post",
    "/cases/:id/feedback",
    "rate",
    supportSchemas.input.rate,
    supportSchemas.output.feedback,
    command,
    (input, ctx) => service.rate(input, ctx)
  );
  register(
    "get",
    "/availability",
    "getAvailability",
    z.object({}),
    supportSchemas.output.availability,
    () => ({}),
    (input, ctx) => service.getAvailability(input, ctx)
  );
  register(
    "get",
    "/unread",
    "getUnreadCount",
    z.object({}),
    supportSchemas.output.unread,
    () => ({}),
    (input, ctx) => service.getUnreadCount(input, ctx)
  );
  router.get("/openapi.json", (req, res) =>
    res.json({
      openapi: "3.1.0",
      info: { title: "Guest Support API", version: "1.0.0" },
      servers: [
        {
          url: "/api/v1/support/guest/{product}",
          variables: { product: { default: productOf(req) } },
        },
      ],
      components: { securitySchemes: { guestToken: { type: "http", scheme: "bearer" } } },
      paths,
    })
  );
  return router;
}
