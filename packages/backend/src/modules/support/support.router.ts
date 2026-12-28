import { type RequestHandler, Router } from "express";
import { z } from "zod";
import { createActorFromContext } from "../../base/base.actor";
import type { ServerResultAsync } from "../../base/base.dto";
import type { ServiceProcedureAuthContext } from "../../base/base.service";
import type { AuthMiddleware, AuthRequest } from "../auth/auth.middleware";
import { supportSchemas } from "./support.dto";
import { createSupportGuestRouter } from "./support.guest-router";
import { invalidSupportRequest, registerSupportOperation, sendSupportResult } from "./support.http";
import type { SupportService } from "./support.service";
import type { SupportGuestConfig } from "./support.types";

export function createSupportRouter(
  service: SupportService,
  auth: AuthMiddleware,
  guest?: SupportGuestConfig
): Router {
  const router = Router();
  if (guest) router.use("/guest/:product", createSupportGuestRouter(service, guest));
  router.use(auth);
  const endpoint =
    <I, O>(
      schema: z.ZodType<I>,
      input: (req: AuthRequest) => unknown,
      handle: (value: I, ctx: ServiceProcedureAuthContext<"user">) => ServerResultAsync<O>
    ): RequestHandler =>
    async (req, res) => {
      const request = req as AuthRequest;
      const { user, session } = request;
      if (!user || !session) {
        res.status(401).json({ code: "UNAUTHORIZED" });
        return;
      }
      const parsed = schema.safeParse(input(request));
      if (!parsed.success) return invalidSupportRequest(res, parsed.error);
      const result = await handle(parsed.data, {
        user,
        session,
        experience: request.experience,
        actor: createActorFromContext({ user, session }, "user"),
      });
      res.set("Cache-Control", "private, no-store");
      sendSupportResult(res, result);
    };

  const paths: Record<string, Record<string, unknown>> = {};
  const register = <I, O>(
    method: "get" | "post",
    path: string,
    operationId: string,
    inputSchema: z.ZodType<I>,
    outputSchema: z.ZodType<O>,
    input: (request: AuthRequest) => unknown,
    handle: (value: I, ctx: ServiceProcedureAuthContext<"user">) => ServerResultAsync<O>
  ) => {
    router[method](path, endpoint(inputSchema, input, handle));
    registerSupportOperation({
      paths,
      method,
      path,
      operationId,
      inputSchema,
      outputSchema,
      access: "session",
    });
  };
  register(
    "post",
    "/cases",
    "createCase",
    supportSchemas.input.createCase,
    supportSchemas.output.case,
    (req) => req.body,
    (input, ctx) => service.createCase(input, ctx)
  );
  register(
    "get",
    "/cases",
    "listCases",
    supportSchemas.input.list,
    supportSchemas.output.list,
    (req) => ({
      ...req.query,
      limit: req.query.limit === undefined ? undefined : Number(req.query.limit),
      active: req.query.active === "true",
      assignedUserId: req.query.assignedUserId === "null" ? null : req.query.assignedUserId,
    }),
    (input, ctx) => service.listCases(input, ctx)
  );
  register(
    "get",
    "/cases/:id",
    "getCase",
    supportSchemas.input.history,
    supportSchemas.output.transcript,
    (req) => ({
      ...req.params,
      beforeSequence:
        req.query.beforeSequence === undefined ? undefined : Number(req.query.beforeSequence),
      limit: req.query.limit === undefined ? undefined : Number(req.query.limit),
    }),
    (input, ctx) => service.getCase(input, ctx)
  );
  register(
    "post",
    "/cases/:id/messages",
    "sendMessage",
    supportSchemas.input.send,
    supportSchemas.output.message,
    (req) => ({ ...req.body, id: req.params.id }),
    (input, ctx) => service.sendMessage(input, ctx)
  );
  register(
    "get",
    "/cases/:id/changes",
    "sync",
    supportSchemas.input.sync,
    supportSchemas.output.sync,
    (req) => ({
      id: req.params.id,
      cursor: req.query.cursor,
      limit: req.query.limit === undefined ? undefined : Number(req.query.limit),
    }),
    (input, ctx) => service.sync(input, ctx)
  );
  register(
    "post",
    "/cases/:id/read",
    "markRead",
    supportSchemas.input.markRead,
    supportSchemas.output.markRead,
    (req) => ({ ...req.body, id: req.params.id }),
    (input, ctx) => service.markRead(input, ctx)
  );
  register(
    "post",
    "/cases/:id/state",
    "updateCase",
    supportSchemas.input.updateCase,
    supportSchemas.output.case,
    (req) => ({ ...req.body, id: req.params.id }),
    (input, ctx) => service.updateCase(input, ctx)
  );
  register(
    "get",
    "/catalog",
    "getCatalog",
    z.object({}),
    supportSchemas.output.catalog,
    () => ({}),
    (input, ctx) => service.getCatalog(input, ctx)
  );
  register(
    "post",
    "/catalog",
    "saveCatalog",
    supportSchemas.input.catalog,
    supportSchemas.output.catalog,
    (req) => req.body,
    (input, ctx) => service.saveCatalog(input, ctx)
  );
  register(
    "post",
    "/cases/:id/tags",
    "setTags",
    supportSchemas.input.setTags,
    supportSchemas.output.case,
    (req) => ({ ...req.body, id: req.params.id }),
    (input, ctx) => service.setTags(input, ctx)
  );
  register(
    "post",
    "/cases/:id/uploads",
    "initiateAttachment",
    supportSchemas.input.upload,
    supportSchemas.output.upload,
    (req) => ({ ...req.body, id: req.params.id }),
    (input, ctx) => service.initiateAttachment(input, ctx)
  );
  register(
    "post",
    "/cases/:id/download",
    "downloadAttachment",
    supportSchemas.input.download,
    supportSchemas.output.download,
    (req) => ({ ...req.body, id: req.params.id }),
    (input, ctx) => service.downloadAttachment(input, ctx)
  );
  register(
    "post",
    "/cases/:id/redact",
    "redactMessage",
    supportSchemas.input.redact,
    supportSchemas.output.redaction,
    (req) => ({ ...req.body, id: req.params.id }),
    (input, ctx) => service.redactMessage(input, ctx)
  );
  register(
    "get",
    "/settings",
    "getSettings",
    z.object({}),
    supportSchemas.output.settings,
    () => ({}),
    (input, ctx) => service.getSettings(input, ctx)
  );
  register(
    "post",
    "/settings",
    "saveSettings",
    supportSchemas.input.saveSettings,
    supportSchemas.output.settings,
    (req) => req.body,
    (input, ctx) => service.saveSettings(input, ctx)
  );
  register(
    "post",
    "/working-locale",
    "setWorkingLocale",
    supportSchemas.input.workingLocale,
    supportSchemas.output.locale,
    (req) => req.body,
    (input, ctx) => service.setWorkingLocale(input, ctx)
  );
  register(
    "post",
    "/cases/:id/language",
    "setLanguage",
    supportSchemas.input.language,
    supportSchemas.output.case,
    (req) => ({ ...req.body, id: req.params.id }),
    (input, ctx) => service.setLanguage(input, ctx)
  );
  register(
    "post",
    "/cases/:id/translate",
    "requestTranslation",
    supportSchemas.input.translate,
    supportSchemas.output.work,
    (req) => ({ ...req.body, id: req.params.id }),
    (input, ctx) => service.requestTranslation(input, ctx)
  );
  register(
    "post",
    "/cases/:id/publication",
    "controlMessage",
    supportSchemas.input.controlMessage,
    supportSchemas.output.message,
    (req) => ({ ...req.body, id: req.params.id }),
    (input, ctx) => service.controlMessage(input, ctx)
  );
  register(
    "get",
    "/documentation",
    "getDocumentation",
    z.object({}),
    supportSchemas.output.documentation,
    () => ({}),
    (input, ctx) => service.getDocumentation(input, ctx)
  );
  register(
    "post",
    "/documentation",
    "stageDocumentation",
    supportSchemas.input.stageDocumentation,
    supportSchemas.output.documentation,
    (req) => req.body,
    (input, ctx) => service.stageDocumentation(input, ctx)
  );
  register(
    "post",
    "/documentation/withdraw",
    "withdrawDocumentation",
    supportSchemas.input.withdrawDocumentation,
    supportSchemas.output.documentation,
    (req) => req.body,
    (input, ctx) => service.withdrawDocumentation(input, ctx)
  );
  register(
    "post",
    "/cases/:id/human",
    "requestHuman",
    supportSchemas.input.read,
    supportSchemas.output.case,
    (req) => ({ ...req.body, id: req.params.id }),
    (input, ctx) => service.requestHuman(input, ctx)
  );
  register(
    "post",
    "/cases/:id/feedback",
    "rate",
    supportSchemas.input.rate,
    supportSchemas.output.feedback,
    (req) => ({ ...req.body, id: req.params.id }),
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
    "/cases/:id/metrics",
    "getCaseMetrics",
    supportSchemas.input.read,
    supportSchemas.output.metrics,
    (req) => ({ id: req.params.id }),
    (input, ctx) => service.getCaseMetrics(input, ctx)
  );
  register(
    "get",
    "/overview",
    "overview",
    supportSchemas.input.overview,
    supportSchemas.output.overview,
    (req) => req.query,
    (input, ctx) => service.overview(input, ctx)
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
  router.get("/openapi.json", (_req, res) =>
    res.json({
      openapi: "3.1.0",
      info: { title: "Support API", version: "1.0.0" },
      servers: [{ url: "/api/v1/support" }],
      security: [{ bearerSession: [] }, { cookieSession: [] }],
      components: {
        securitySchemes: {
          bearerSession: { type: "http", scheme: "bearer" },
          cookieSession: { type: "apiKey", in: "cookie", name: "better-auth.session_token" },
        },
      },
      paths,
    })
  );
  return router;
}
