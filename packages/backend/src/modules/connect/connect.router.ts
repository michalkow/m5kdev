import { Router } from "express";
import type { AuthMiddleware, AuthRequest } from "../auth/auth.middleware";
import {
  connectBrowserStartInputSchema,
  connectCallbackInputSchema,
  connectStartInputSchema,
} from "./connect.dto";
import type { ConnectFlowContext, ConnectService } from "./connect.service";

function flowContext(
  request: AuthRequest,
  user: ConnectFlowContext["user"],
  sessionId: string
): ConnectFlowContext {
  return { user, sessionId, experience: request.experience, request };
}

export function createConnectRouter(
  authMiddleware: AuthMiddleware,
  service: ConnectService
): Router {
  const router = Router();
  // A JSON start lets a shared-API browser send its real Origin before navigating to OAuth.
  router.post("/:provider/start", authMiddleware, async (req: AuthRequest, res) => {
    res.set("Cache-Control", "private, no-store");
    if (!req.user || !req.session) return res.status(401).json({ message: "Unauthorized" });
    const body = connectBrowserStartInputSchema.safeParse(req.body);
    if (!body.success) return res.status(400).json({ message: "Invalid connection request" });
    const input = connectStartInputSchema.safeParse({
      ...body.data,
      provider: req.params.provider,
    });
    if (!input.success) return res.status(400).json({ message: "Invalid connection request" });
    const result = await service.startAuth(input.data, flowContext(req, req.user, req.session.id));
    if (result.isErr())
      return res.status(result.error.getHTTPStatusCode()).json({ message: result.error.message });
    return res.json(result.value);
  });
  router.get("/:provider/start", authMiddleware, async (req: AuthRequest, res) => {
    if (!req.user || !req.session) return res.status(401).json({ message: "Unauthorized" });
    const input = connectStartInputSchema.safeParse({
      provider: req.params.provider,
      redirect: req.query.redirect,
    });
    if (!input.success) return res.status(400).json({ message: "Invalid connection request" });
    const result = await service.startAuth(input.data, flowContext(req, req.user, req.session.id));
    if (result.isErr())
      return res.status(result.error.getHTTPStatusCode()).json({ message: result.error.message });
    return res.redirect(result.value.url);
  });
  router.get("/:provider/callback", authMiddleware, async (req: AuthRequest, res) => {
    if (!req.user || !req.session) return res.status(401).json({ message: "Unauthorized" });
    const input = connectCallbackInputSchema.safeParse({
      ...req.query,
      provider: req.params.provider,
    });
    if (!input.success) return res.status(400).json({ message: "Invalid connection callback" });
    const result = await service.handleCallback(
      input.data,
      flowContext(req, req.user, req.session.id)
    );
    if (result.isErr())
      return res.status(result.error.getHTTPStatusCode()).json({ message: result.error.message });
    return res.redirect(result.value.url);
  });
  return router;
}
