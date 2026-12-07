import type { Mastra } from "@mastra/core";
import { pipeUIMessageStreamToResponse, type UIMessage } from "ai";
import express, { type Response, type Router } from "express";
import { captureServerError, ServerError } from "../../utils/errors";
import type { AuthMiddleware, AuthRequest } from "../auth/auth.middleware";
import { createActorFromContext } from "../base/base.actor";
import type { ServerResult } from "../base/base.dto";
import type { AIService } from "./ai.service";

function captureRouteError(err: unknown, context: Record<string, unknown>): void {
  captureServerError(
    ServerError.fromUnknown("INTERNAL_SERVER_ERROR", err, {
      layer: "controller",
      layerName: "AiConversationRouter",
      context,
    })
  );
}

function resultStatus(result: ServerResult<unknown>): number {
  if (result.isOk()) return 200;
  return result.error.getHTTPStatusCode();
}

export interface CreateAiConversationRouterOptions {
  readonly authMiddleware: AuthMiddleware;
  readonly aiService: Pick<AIService<Mastra>, "recallThreadMessages" | "streamChat">;
}

export function createAiConversationRouter({
  authMiddleware,
  aiService,
}: CreateAiConversationRouterOptions): Router {
  const router: Router = express.Router();

  router.get(
    "/chat/:agentId/threads/:threadId",
    authMiddleware,
    async (req: AuthRequest, res: Response) => {
      const user = req.user;
      const session = req.session;
      if (!user || !session) {
        return res.status(401).json({ message: "Unauthorized" });
      }

      const agentId = typeof req.params.agentId === "string" ? req.params.agentId : undefined;
      const threadId = typeof req.params.threadId === "string" ? req.params.threadId : undefined;
      if (!agentId || !threadId) {
        return res.status(400).json({ message: "Missing agentId or threadId" });
      }

      try {
        const actor = createActorFromContext({ user, session }, "user");
        const result = await aiService.recallThreadMessages({
          actor,
          agentId,
          threadId,
        });
        if (result.isErr()) {
          return res.status(resultStatus(result)).json({ message: result.error.message });
        }
        return res.json(result.value);
      } catch (err: unknown) {
        captureRouteError(err, { route: "GET /chat/:agentId/threads/:threadId" });
        const message = err instanceof Error ? err.message : "Internal Server Error";
        return res.status(500).json({ message });
      }
    }
  );

  router.post("/chat/:agentId", authMiddleware, async (req: AuthRequest, res: Response) => {
    const user = req.user;
    const session = req.session;
    if (!user || !session) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const agentId = typeof req.params.agentId === "string" ? req.params.agentId : undefined;
    if (!agentId) {
      return res.status(400).json({ message: "Missing agentId" });
    }

    const messages = readUiMessages(req.body);
    if (!messages) {
      return res.status(400).json({ message: "Missing messages" });
    }

    try {
      const actor = createActorFromContext({ user, session }, "user");
      const abort = new AbortController();
      res.once("close", () => {
        if (!res.writableFinished) abort.abort();
      });
      const result = await aiService.streamChat({
        abortSignal: abort.signal,
        actor,
        agentId,
        messages,
        threadId: readThreadId(req.body),
      });
      if (result.isErr()) {
        const error = result.error;
        return res.status(resultStatus(result)).json({
          message: error.message,
          ...(error.layerName === "AIAllowanceService" && error.code === "TOO_MANY_REQUESTS"
            ? { code: "AI_ALLOWANCE_EXCEEDED" }
            : {}),
        });
      }
      pipeUIMessageStreamToResponse({
        response: res,
        stream: result.value,
      });
      return;
    } catch (err: unknown) {
      captureRouteError(err, { route: "POST /chat/:agentId" });
      const message = err instanceof Error ? err.message : "Internal Server Error";
      return res.status(500).json({ message });
    }
  });

  return router;
}

function readUiMessages(body: unknown): UIMessage[] | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  if (!("messages" in body) || !Array.isArray(body.messages)) return undefined;
  return body.messages;
}

function readThreadId(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  if ("threadId" in body && typeof body.threadId === "string" && body.threadId.length > 0) {
    return body.threadId;
  }
  if (!("memory" in body) || typeof body.memory !== "object" || body.memory === null) {
    return undefined;
  }
  if (!("thread" in body.memory) || typeof body.memory.thread !== "string") return undefined;
  return body.memory.thread.length > 0 ? body.memory.thread : undefined;
}
