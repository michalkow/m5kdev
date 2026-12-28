import type { PublicExperience } from "@m5kdev/commons/modules/app/experience.schema";
import { fromNodeHeaders } from "better-auth/node";
import type { InferSelectModel } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";
import { captureServerError, ServerError } from "../../utils/errors";
import { runWithPosthogRequestState } from "../../utils/posthog";
import { runWithActorTelemetry } from "../../utils/telemetry";
import * as auth from "./auth.db";
import type { BetterAuth } from "./auth.lib";

/** getSession rejected (auth backend/DB down) — without capture every request silently 500s. */
function captureSessionFailure(error: unknown): void {
  captureServerError(
    ServerError.fromUnknown("INTERNAL_SERVER_ERROR", error, {
      layer: "auth",
      layerName: "AuthMiddleware",
    })
  );
}

const { users, sessions } = auth;

type User = InferSelectModel<typeof users>;
type Session = InferSelectModel<typeof sessions>;

export type AuthRequest = Request & {
  user?: User;
  session?: Session;
  experience?: PublicExperience;
};

export type AuthMiddleware = (req: AuthRequest, res: Response, next: NextFunction) => void;

function sessionMiddleware(auth: BetterAuth, allow?: (user: User) => boolean): AuthMiddleware {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    res.set("Cache-Control", "private, no-store");
    auth.api
      .getSession({
        headers: fromNodeHeaders(req.headers),
      })
      .then((data) => {
        const user = data?.user as User | undefined;
        if (!user || !data?.session || (allow && !allow(user))) {
          res.status(401).json({ message: "Unauthorized" });
        } else {
          req.user = user;
          req.session = data.session as Session;
          runWithActorTelemetry(
            {
              userId: req.user.id,
              organizationId: req.session.activeOrganizationId ?? undefined,
            },
            () =>
              runWithPosthogRequestState(
                { disableCapture: Boolean(req.session?.impersonatedBy) },
                () => next()
              )
          );
        }
      })
      .catch((error) => {
        captureSessionFailure(error);
        res.status(500).json({ message: "Unable to authenticate" });
      });
  };
}

export function createAuthMiddleware(auth: BetterAuth): AuthMiddleware {
  return sessionMiddleware(auth);
}

export function createRoleAuthMiddleware(auth: BetterAuth): (role: string) => AuthMiddleware {
  return (role) => sessionMiddleware(auth, (user) => user.role === role);
}
