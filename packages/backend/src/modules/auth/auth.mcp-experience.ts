import { createHash } from "node:crypto";
import type { PublicExperience } from "@m5kdev/commons/modules/app/experience.schema";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { z } from "zod";
import { ExperienceContextError, type ExperienceRegistry } from "../../experience";
import type { ExperienceFlowSigner } from "../../experience-flows";
import { resolveAuthExperience } from "./auth.experience";

const redirectResponse = z.object({ redirect: z.literal(true), url: z.string() }).passthrough();
const purpose = "mcp-presentation";

function presentationFlow(request: Request): { token: string; cookie: string } {
  const query = new URL(request.url).searchParams;
  const token = JSON.stringify([
    ...[
      "client_id",
      "redirect_uri",
      "state",
      "nonce",
      "code_challenge",
      "code_challenge_method",
      "response_type",
    ].map((key) => query.get(key)),
    query.getAll("resource").sort(),
    (query.get("scope") ?? "").split(/\s+/).filter(Boolean).sort(),
  ]);
  return {
    token,
    cookie: `m5kdev_mcp_presentation_${createHash("sha256").update(token).digest("hex")}`,
  };
}

/** Product presentation survives login; the signed cookie never grants OAuth or content authority. */
export function createMcpExperiencePlugin(
  registry: ExperienceRegistry,
  flows: ExperienceFlowSigner
): BetterAuthPlugin {
  const select = (
    request: Request,
    headers: Headers | undefined,
    proof: string | null
  ): PublicExperience | undefined => {
    try {
      const experience = resolveAuthExperience(registry, request, headers);
      if (!proof) return experience;
      return flows.verify({ purpose, proof, token: presentationFlow(request).token, experience })
        .experience;
    } catch (error) {
      if (!(error instanceof ExperienceContextError)) throw error;
      throw new APIError("BAD_REQUEST", {
        message:
          "This connection continuation is invalid or expired. Start again from the same app.",
      });
    }
  };
  return {
    id: "mcp-experience",
    hooks: {
      before: [
        {
          matcher: (ctx) => ctx.path === "/oauth2/authorize",
          handler: createAuthMiddleware(async (ctx) => {
            if (!ctx.request) return;
            const flow = presentationFlow(ctx.request);
            select(ctx.request, ctx.headers, ctx.getCookie(flow.cookie));
          }),
        },
      ],
      after: [
        {
          matcher: (ctx) => ctx.path === "/oauth2/authorize",
          handler: createAuthMiddleware(async (ctx) => {
            if (!ctx.request) return;
            const flow = presentationFlow(ctx.request);
            const experience = select(ctx.request, ctx.headers, ctx.getCookie(flow.cookie));
            if (!experience) return;
            ctx.setCookie(
              flow.cookie,
              flows.sign({
                purpose,
                token: flow.token,
                experience,
                destination: registry.destination(experience, "/consent"),
                expiresAt: Date.now() + 600_000,
              }),
              {
                httpOnly: true,
                sameSite: "lax",
                secure: new URL(experience.apiOrigin).protocol === "https:",
                maxAge: 600,
                path: ctx.context.options.basePath ?? "/api/auth",
              }
            );
            const destination = (value: string): string | undefined => {
              const original = new URL(value);
              if (
                original.origin !== registry.defaultExperience.webOrigin ||
                (original.pathname !== "/consent" && original.pathname !== "/login")
              )
                return;
              const selected = new URL(experience.webOrigin);
              original.protocol = selected.protocol;
              original.host = selected.host;
              return original.href;
            };
            const location = ctx.context.responseHeaders?.get("location");
            if (location) {
              const selected = destination(location);
              if (!selected || selected === location) return;
              const headers = new Headers(ctx.context.responseHeaders);
              headers.set("location", selected);
              ctx.context.responseHeaders?.delete("location");
              return new Response(null, { status: 302, headers });
            }
            const returned = redirectResponse.safeParse(ctx.context.returned);
            if (!returned.success) return;
            const selected = destination(returned.data.url);
            return selected ? ctx.json({ ...returned.data, url: selected }) : undefined;
          }),
        },
      ],
    },
  };
}
