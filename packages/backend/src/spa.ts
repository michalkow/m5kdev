import fs from "node:fs";
import path from "node:path";
import {
  type ExperienceBootstrap,
  experienceBootstrapSchema,
  type PublicApplication,
} from "@m5kdev/commons/modules/app/experience.bootstrap";
import { EXPERIENCE_BOOTSTRAP_ELEMENT } from "@m5kdev/commons/modules/app/experience.constants";
import type { PublicExperience } from "@m5kdev/commons/modules/app/experience.schema";
import express, { type Express, type NextFunction, type Response } from "express";
import type { ExperienceRequest } from "./experience";

export interface SpaConfig {
  root: string;
  /** Opt in to host-selected metadata and a public, app-owned bootstrap payload. */
  document?: {
    metadata?: boolean;
    application?: (experience: PublicExperience) => PublicApplication | Promise<PublicApplication>;
  };
  /** Additional app-owned HTTP prefixes which must never return the SPA. */
  exclude?: readonly string[];
}

function escapeMetadata(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function documentHtml(html: string, bootstrap: ExperienceBootstrap, metadata: boolean): string {
  const { brand, webOrigin } = bootstrap.experience;
  const name = escapeMetadata(brand.name);
  const description = escapeMetadata(brand.tagline ?? brand.name);
  const tags = metadata
    ? [
        `<title>${name}</title>`,
        `<meta name="application-name" content="${name}">`,
        `<meta name="description" content="${description}">`,
        ...Object.entries({
          "og:type": "website",
          "og:site_name": name,
          "og:title": name,
          "og:description": description,
          "og:url": escapeMetadata(webOrigin),
        }).map(([key, value]) => `<meta property="${key}" content="${value}">`),
        ...Object.entries({
          "twitter:card": "summary_large_image",
          "twitter:title": name,
          "twitter:description": description,
        }).map(([key, value]) => `<meta name="${key}" content="${value}">`),
        ...(brand.logo
          ? [
              `<link rel="icon" href="${escapeMetadata(brand.logo)}">`,
              `<meta property="og:image" content="${escapeMetadata(brand.logo)}">`,
              `<meta name="twitter:image" content="${escapeMetadata(brand.logo)}">`,
            ]
          : []),
      ].join("")
    : "";
  const encoded = JSON.stringify(bootstrap).replaceAll("<", "\\u003c");
  if (!/<head\b[^>]*>/i.test(html)) throw new Error("Experience SPA requires an HTML head element");
  const document = metadata
    ? html
        .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, "")
        .replace(
          /<meta\b[^>]*(?:name|property)=["'](?:description|application-name|og:[^"']+|twitter:[^"']+)["'][^>]*>/gi,
          ""
        )
        .replace(/<link\b[^>]*rel=["'](?:icon|shortcut icon)["'][^>]*>/gi, "")
    : html;
  return document.replace(
    /<head\b[^>]*>/i,
    (head) =>
      `${head}${tags}<script id="${EXPERIENCE_BOOTSTRAP_ELEMENT}" type="application/json">${encoded}</script>`
  );
}

/** Mount after native HTTP routes. Request Experience must come from experienceMiddleware. */
export function mountSpa(
  app: Express,
  spa: SpaConfig,
  reservedPaths: readonly string[] = []
): void {
  const root = path.resolve(spa.root);
  const bootstrap = async (experience: PublicExperience): Promise<ExperienceBootstrap> =>
    experienceBootstrapSchema.parse({
      experience,
      application: (await spa.document?.application?.(experience)) ?? null,
    });
  if (spa.document) {
    app.get("/app/bootstrap", async (req: ExperienceRequest, res) => {
      if (!req.experience)
        return res.status(400).json({ message: "Experience context is required" });
      res.set("Cache-Control", "private, no-store").vary("Host").vary("Origin");
      return res.json(await bootstrap(req.experience));
    });
  }
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) return;
  const excluded = [
    ...reservedPaths,
    ...(spa.exclude ?? []),
    "/api",
    "/trpc",
    "/app",
    "/documentation",
    "/healthz",
    "/livez",
    "/server-event",
    "/events",
    "/mcp",
    "/stripe",
    "/connect",
    "/connections",
  ];
  const router = express.Router();
  if (spa.document) {
    const renderDocument = async (
      req: ExperienceRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      if (!req.experience) return next();
      const selected = await bootstrap(req.experience);
      const html = await fs.promises.readFile(path.join(root, "index.html"), "utf8");
      res.set("Cache-Control", "private, no-store").vary("Host").vary("Origin");
      res.type("html").send(documentHtml(html, selected, spa.document?.metadata !== false));
    };
    router.use((req: ExperienceRequest, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") return next();
      let pathname: string;
      try {
        pathname = path.posix.normalize(decodeURIComponent(req.path));
      } catch {
        res.sendStatus(400);
        return;
      }
      if (pathname.toLowerCase() !== "/index.html") return next();
      if (!req.accepts("html")) {
        res.set("Cache-Control", "private, no-store").vary("Host").vary("Origin").sendStatus(406);
        return;
      }
      return renderDocument(req, res, next);
    });
    router.use(express.static(root, { index: false, extensions: false, redirect: false }));
    router.get("/{*splat}", async (req: ExperienceRequest, res, next) => {
      if (!req.accepts("html") || /\.[a-z0-9]+$/i.test(req.path)) return next();
      return renderDocument(req, res, next);
    });
  } else {
    router.use(express.static(root));
    router.get("/{*splat}", (_req, res, next) =>
      res.sendFile("index.html", { root }, (error) => {
        if (error) next(error);
      })
    );
  }
  app.use((req: ExperienceRequest, res, next) => {
    if (
      spa.document &&
      (!req.experience ||
        excluded.some((prefix) => req.path === prefix || req.path.startsWith(`${prefix}/`)))
    )
      return next();
    return router(req, res, next);
  });
}
