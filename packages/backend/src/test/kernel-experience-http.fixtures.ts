import { request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { transformer } from "@m5kdev/commons/utils/trpc";
import type { Express } from "express";

export async function createExperienceHttpFixture(app: Express, apiHost: (id: string) => string) {
  const server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  const { port } = server.address() as AddressInfo;
  const visit = (
    host: string,
    path: string,
    options: {
      cookie?: string;
      origin?: string;
      method?: string;
      body?: unknown;
      headers?: Record<string, string>;
    } = {}
  ) =>
    new Promise<Response>((resolve, reject) => {
      const req = httpRequest(
        {
          hostname: "127.0.0.1",
          port,
          path:
            path.startsWith("/trpc/") && options.body
              ? `${path}${path.includes("?") ? "&" : "?"}batch=1`
              : path,
          method: options.method ?? "GET",
          headers: {
            host,
            ...options.headers,
            ...(options.cookie ? { cookie: options.cookie } : {}),
            ...(options.origin ? { origin: options.origin } : {}),
            ...(options.body ? { "content-type": "application/json" } : {}),
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk) => chunks.push(chunk));
          res.on("end", () =>
            resolve(
              new Response(Buffer.concat(chunks), {
                status: res.statusCode,
                headers: Object.fromEntries(
                  Object.entries(res.headers).map(([key, value]) => [
                    key,
                    Array.isArray(value) ? value.join(", ") : (value ?? ""),
                  ])
                ),
              })
            )
          );
        }
      );
      req.on("error", reject);
      req.end(
        options.body
          ? JSON.stringify(
              path.startsWith("/trpc/")
                ? { "0": transformer.serialize(options.body) }
                : options.body
            )
          : undefined
      );
    });
  const login = async (id: string, userId = "person") => {
    const response = await visit(apiHost(id), "/api/auth/sign-in/email", {
      method: "POST",
      origin: `https://${id}.example.test`,
      body: { email: `${userId}@example.test`, password: "Original-Password-123" },
    });
    expect(response.status).toBe(200);
    const cookies = response.headers.getSetCookie();
    return cookies.map((cookie) => cookie.split(";")[0]).join("; ");
  };
  return { server, visit, login };
}
