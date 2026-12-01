import { createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { hashPassword } from "better-auth/crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import express from "express";
import { ok } from "neverthrow";
import { ExperienceRegistry } from "../../../experience";
import { ExperienceFlowSigner } from "../../../experience-flows";
import { experienceConfig, prepareExperienceTables } from "../../../test/experience.fixtures";
import { createTestPool } from "../../../test/postgresql";
import * as authTables from "../../auth/auth.db";
import { createBetterAuth } from "../../auth/auth.lib";
import * as oauthTables from "../../auth/auth.oauth.db";
import { createMcpExpressHandler } from "../mcp.http";

const RESOURCE = "https://radar.example.test/mcp";
const ISSUER = "https://radar.example.test/api/auth";

async function fixture(
  options: {
    basePath?: string;
    staticBaseURL?: string;
    registryOnly?: boolean;
    resource?: string;
    presentation?: "entered" | "default";
    sharedApi?: boolean;
  } = {}
) {
  const client = createTestPool();
  const schema = { ...authTables, ...oauthTables };
  await prepareExperienceTables(client, schema);
  const selectedConfig = options.sharedApi
    ? {
        ...experienceConfig,
        definitions: Object.fromEntries(
          Object.entries(experienceConfig.definitions).map(([id, definition]) => [
            id,
            { ...definition, apiOrigin: "https://shared-api.example.test" },
          ])
        ),
      }
    : experienceConfig;
  const auth = createBetterAuth({
    orm: drizzle(client, { schema }),
    schema,
    services: {},
    app: options.staticBaseURL
      ? {
          urls: {
            web: "https://radar.example.test",
            api: options.staticBaseURL,
          },
        }
      : {
          experienceRegistry: new ExperienceRegistry(selectedConfig),
          ...(!options.registryOnly
            ? {
                urls: {
                  web: "https://radar.example.test",
                  api: "https://radar.example.test",
                },
              }
            : {}),
        },
    mcp: { resource: options.resource ?? RESOURCE, presentation: options.presentation },
    experienceFlows: new ExperienceFlowSigner(
      new ExperienceRegistry(selectedConfig),
      "mcp-experience-secret-at-least-thirty-two-characters"
    ),
    options: {
      secret: "mcp-experience-secret-at-least-thirty-two-characters",
      rateLimit: { enabled: false },
      basePath: options.basePath,
    },
  });
  await auth.$context;
  return {
    auth,
    close: () => client.end(),
    signIn: async () => {
      const orm = drizzle(client, { schema });
      await orm.insert(authTables.users).values({
        id: "presentation-user",
        name: "Presentation User",
        email: "presentation@example.test",
        emailVerified: true,
        role: "user",
      });
      await orm.insert(authTables.accounts).values({
        id: "presentation-credentials",
        accountId: "presentation-user",
        providerId: "credential",
        userId: "presentation-user",
        password: await hashPassword("Presentation-Password-123"),
      });
      return auth.handler(
        new Request("https://horeka.example.test/api/auth/sign-in/email", {
          method: "POST",
          headers: { "content-type": "application/json", origin: "https://horeka.example.test" },
          body: JSON.stringify({
            email: "presentation@example.test",
            password: "Presentation-Password-123",
          }),
        })
      );
    },
    registerClient: async () => {
      await drizzle(client, { schema })
        .insert(oauthTables.oauthClients)
        .values({
          clientId: "presentation-client",
          redirectUris: ["http://localhost/callback"],
          grantTypes: ["authorization_code"],
          responseTypes: ["code"],
          tokenEndpointAuthMethod: "none",
        });
    },
  };
}

async function protectedServer(
  auth: ReturnType<typeof createBetterAuth>,
  options: { issuer?: string; resource?: string } = {}
) {
  const app = express();
  app.use(express.json());
  app.post(
    "/mcp",
    createMcpExpressHandler({
      auth,
      resource: options.resource ?? RESOURCE,
      issuer: options.issuer ?? `https://radar.example.test${auth.options.basePath ?? "/api/auth"}`,
      tools: [],
      serverName: "Canonical MCP",
      invoke: async () => ok(null),
    })
  );
  const server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`;
  return {
    url,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      ),
  };
}

describe("canonical MCP identity with dynamic auth domains", () => {
  it("uses explicit canonical Auth issuer when the protected resource has a different origin", async () => {
    const resource = "https://resource.example.test/mcp";
    const f = await fixture({ resource });
    const server = await protectedServer(f.auth, { resource, issuer: ISSUER });
    const nativeFetch = globalThis.fetch;
    const keyRequests: string[] = [];
    const boundary = jest.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (new URL(url).hostname.endsWith(".example.test")) {
        keyRequests.push(url);
        return url === `${ISSUER}/jwks`
          ? f.auth.handler(new Request(url))
          : new Response("Unexpected issuer", { status: 404 });
      }
      return nativeFetch(input, init);
    });
    try {
      const api = f.auth.api as unknown as {
        signJWT(input: {
          headers: Headers;
          body: { payload: Record<string, unknown> };
        }): Promise<{ token: string }>;
      };
      const issued = await api.signJWT({
        headers: new Headers({
          host: "horeka.example.test",
          origin: "https://horeka.example.test",
        }),
        body: { payload: { sub: "person", aud: resource, client_id: "client" } },
      });
      expect(JSON.parse(Buffer.from(issued.token.split(".")[1], "base64url").toString()).iss).toBe(
        ISSUER
      );
      const response = await fetch(server.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization: `Bearer ${issued.token}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-11-25",
            capabilities: {},
            clientInfo: { name: "separate-resource", version: "1" },
          },
        }),
      });
      expect(response.status).toBe(200);
      expect(keyRequests).toEqual([`${ISSUER}/jwks`]);
    } finally {
      boundary.mockRestore();
      await server.close();
      await f.close();
    }
  });
  it("fails composition when dynamic Auth has no explicit canonical MCP issuer", async () => {
    const f = await fixture();
    try {
      expect(() =>
        createMcpExpressHandler({
          auth: f.auth,
          resource: RESOURCE,
          tools: [],
          serverName: "Missing issuer",
          invoke: async () => ok(null),
        })
      ).toThrow("Dynamic Auth requires an explicit canonical MCP issuer");
    } finally {
      await f.close();
    }
  });

  it("signs framework tokens on another brand with the canonical issuer and advertised key", async () => {
    const f = await fixture();
    try {
      const api = f.auth.api as unknown as {
        signJWT(input: {
          headers: Headers;
          body: { payload: Record<string, unknown> };
        }): Promise<{ token: string }>;
      };
      const issued = await api.signJWT({
        headers: new Headers({
          host: "horeka.example.test",
          origin: "https://horeka.example.test",
        }),
        body: {
          payload: { sub: "person-1", aud: RESOURCE, client_id: "client-1" },
        },
      });
      const [header, payload, signature] = issued.token.split(".");
      expect(JSON.parse(Buffer.from(payload, "base64url").toString()).iss).toBe(ISSUER);
      const keySet = await f.auth.handler(new Request(`${ISSUER}/jwks`));
      const { keys } = await keySet.json();
      const { kid } = JSON.parse(Buffer.from(header, "base64url").toString());
      const key = keys.find((candidate: { kid: string }) => candidate.kid === kid);
      expect(
        verify(
          null,
          Buffer.from(`${header}.${payload}`),
          createPublicKey({ key, format: "jwk" }),
          Buffer.from(signature, "base64url")
        )
      ).toBe(true);
    } finally {
      await f.close();
    }
  });
  it("verifies token signatures, canonical issuer, audience and expiry before initializing MCP", async () => {
    const f = await fixture();
    const server = await protectedServer(f.auth);
    const { privateKey, publicKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
    });
    const jwk = {
      ...publicKey.export({ format: "jwk" }),
      kid: "experience-mcp",
      alg: "RS256",
    };
    const nativeFetch = globalThis.fetch;
    const jwksRequests: string[] = [];
    const fetchBoundary = jest
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url === `${ISSUER}/jwks`) {
          jwksRequests.push(url);
          return new Response(JSON.stringify({ keys: [jwk] }), {
            headers: { "content-type": "application/json" },
          });
        }
        return nativeFetch(input, init);
      });
    const token = (overrides: Record<string, unknown> = {}) => {
      const header = Buffer.from(JSON.stringify({ alg: "RS256", kid: "experience-mcp" })).toString(
        "base64url"
      );
      const payload = Buffer.from(
        JSON.stringify({
          iss: ISSUER,
          aud: RESOURCE,
          sub: "person-1",
          client_id: "client-1",
          exp: Math.floor(Date.now() / 1000) + 60,
          ...overrides,
        })
      ).toString("base64url");
      const signingInput = `${header}.${payload}`;
      return `${signingInput}.${sign("RSA-SHA256", Buffer.from(signingInput), privateKey).toString("base64url")}`;
    };
    const initialize = (credential: string) =>
      fetch(server.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization: `Bearer ${credential}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-11-25",
            capabilities: {},
            clientInfo: { name: "test", version: "1" },
          },
        }),
      });
    try {
      const allowed = await initialize(token());
      expect(allowed.status).toBe(200);
      expect(await allowed.text()).toContain("Canonical MCP");
      expect(jwksRequests).toEqual([`${ISSUER}/jwks`]);
      for (const credential of [
        token({ iss: "https://horeka.example.test/api/auth" }),
        token({ aud: "https://horeka.example.test/mcp" }),
        token({ exp: 1 }),
        `${token().split(".").slice(0, 2).join(".")}.AAAA`,
      ]) {
        const denied = await initialize(credential);
        expect(denied.status).toBe(401);
        expect(denied.headers.get("www-authenticate")).toContain(
          "https://radar.example.test/.well-known/oauth-protected-resource/mcp"
        );
      }
    } finally {
      fetchBoundary.mockRestore();
      await server.close();
      await f.close();
    }
  });
  it("returns a resource challenge instead of failing when dynamic auth has no global baseURL", async () => {
    const f = await fixture();
    const server = await protectedServer(f.auth);
    try {
      expect((await f.auth.$context).baseURL).toBe("");
      const response = await fetch(server.url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {},
        }),
      });
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toContain(
        "https://radar.example.test/.well-known/oauth-protected-resource/mcp"
      );
    } finally {
      await server.close();
      await f.close();
    }
  });
  it("keeps discovery on the canonical issuer and resource when requested through another brand", async () => {
    const f = await fixture();
    try {
      const metadata = await f.auth.handler(
        new Request("https://horeka.example.test/.well-known/oauth-authorization-server/api/auth")
      );
      expect(metadata.status).toBe(200);
      expect(await metadata.json()).toMatchObject({
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/oauth2/authorize`,
        token_endpoint: `${ISSUER}/oauth2/token`,
        jwks_uri: `${ISSUER}/jwks`,
      });
      const protectedResource = await f.auth.handler(
        new Request("https://horeka.example.test/.well-known/oauth-protected-resource/mcp")
      );
      expect(await protectedResource.json()).toMatchObject({
        resource: RESOURCE,
        authorization_servers: [ISSUER],
      });
    } finally {
      await f.close();
    }
  });
  it.each([
    { basePath: "/identity", expected: "https://radar.example.test/identity" },
    {
      staticBaseURL: "https://radar.example.test/static-auth",
      expected: "https://radar.example.test/static-auth",
    },
    { registryOnly: true, expected: ISSUER },
  ])(
    "uses actual framework-issued custom-path/canonical tokens for discovery/JWKS/protected requests %j",
    async (options) => {
      const before = process.env.VITE_SERVER_URL;
      process.env.VITE_SERVER_URL = "https://wrong-brand.example.test";
      const f = await fixture(options);
      const server = await protectedServer(f.auth);
      const nativeFetch = globalThis.fetch;
      const seen: string[] = [];
      const boundary = jest.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url === `${options.expected}/jwks`) {
          seen.push(url);
          return f.auth.handler(new Request(url));
        }
        return nativeFetch(input, init);
      });
      try {
        const api = f.auth.api as unknown as {
          signJWT(input: {
            headers: Headers;
            body: { payload: Record<string, unknown> };
          }): Promise<{ token: string }>;
        };
        const issued = await api.signJWT({
          headers: new Headers({
            host: "radar.example.test",
            origin: "https://radar.example.test",
          }),
          body: {
            payload: { sub: "person-1", aud: RESOURCE, client_id: "client-1" },
          },
        });
        expect(
          JSON.parse(Buffer.from(issued.token.split(".")[1], "base64url").toString()).iss
        ).toBe(options.expected);
        const discovery = await f.auth.handler(
          new Request(
            `https://radar.example.test/.well-known/oauth-authorization-server${new URL(options.expected).pathname}`
          )
        );
        expect(discovery.status).toBe(200);
        expect((await discovery.json()).issuer).toBe(options.expected);
        const response = await fetch(server.url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
            authorization: `Bearer ${issued.token}`,
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: {
              protocolVersion: "2025-11-25",
              capabilities: {},
              clientInfo: { name: "custom-path", version: "1" },
            },
          }),
        });
        expect(response.status).toBe(200);
        expect(await response.text()).toContain("Canonical MCP");
        expect(seen).toEqual([`${options.expected}/jwks`]);
      } finally {
        boundary.mockRestore();
        await server.close();
        await f.close();
        if (before === undefined) delete process.env.VITE_SERVER_URL;
        else process.env.VITE_SERVER_URL = before;
      }
    }
  );
});

it.each(["default", "entered"] as const)(
  "keeps %s MCP presentation without changing the canonical issuer",
  async (presentation) => {
    const f = await fixture({ presentation });
    try {
      await f.registerClient();
      const query = new URLSearchParams({
        client_id: "presentation-client",
        redirect_uri: "http://localhost/callback",
        response_type: "code",
        state: "original",
        nonce: "first-nonce",
        code_challenge: "a".repeat(43),
        code_challenge_method: "S256",
        scope: "openid",
      });
      const url = `https://horeka.example.test/api/auth/oauth2/authorize?${query}`;
      const response = await f.auth.handler(new Request(url));
      const destination = response.headers.get("location") ?? (await response.json()).url;
      expect(new URL(destination).origin).toBe(
        presentation === "entered" ? "https://horeka.example.test" : "https://radar.example.test"
      );
      expect(new URL(destination).pathname).toBe("/login");
      if (presentation === "entered") {
        const cookie = response.headers
          .getSetCookie()
          .find((value) => value.startsWith("m5kdev_mcp_presentation_"));
        expect(cookie).toContain("HttpOnly");
        const pair = cookie?.split(";")[0] ?? "";
        expect((await f.auth.handler(new Request(url, { headers: { cookie: pair } }))).status).toBe(
          response.status
        );
        const altered = pair.slice(0, -1) + (pair.endsWith("a") ? "b" : "a");
        expect(
          (await f.auth.handler(new Request(url, { headers: { cookie: altered } }))).status
        ).toBe(400);
        expect(
          (
            await f.auth.handler(
              new Request(url.replace("horeka.example.test", "radar.example.test"), {
                headers: { cookie: pair },
              })
            )
          ).status
        ).toBe(400);
        const second = await f.auth.handler(
          new Request(url.replace("state=original", "state=second"))
        );
        const secondPair =
          second.headers
            .getSetCookie()
            .find((value) => value.startsWith("m5kdev_mcp_presentation_"))
            ?.split(";")[0] ?? "";
        expect(secondPair.split("=")[0]).not.toBe(pair.split("=")[0]);
        const crossed = `${secondPair.split("=")[0]}=${pair.slice(pair.indexOf("=") + 1)}`;
        expect(
          (
            await f.auth.handler(
              new Request(url.replace("state=original", "state=second"), {
                headers: { cookie: crossed },
              })
            )
          ).status
        ).toBe(400);
        const nonceUrl = url.replace("nonce=first-nonce", "nonce=second-nonce");
        const nonceStarted = await f.auth.handler(new Request(nonceUrl));
        const noncePair =
          nonceStarted.headers
            .getSetCookie()
            .find((value) => value.startsWith("m5kdev_mcp_presentation_"))
            ?.split(";")[0] ?? "";
        expect(noncePair.split("=")[0]).not.toBe(pair.split("=")[0]);
        const nonceCrossed = `${noncePair.split("=")[0]}=${pair.slice(pair.indexOf("=") + 1)}`;
        expect(
          (await f.auth.handler(new Request(nonceUrl, { headers: { cookie: nonceCrossed } })))
            .status
        ).toBe(400);
        const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now() + 601_000);
        try {
          expect(
            (await f.auth.handler(new Request(url, { headers: { cookie: pair } }))).status
          ).toBe(400);
        } finally {
          clock.mockRestore();
        }
        const signedIn = await f.signIn();
        expect(signedIn.status).toBe(200);
        const sessionCookie = signedIn.headers
          .getSetCookie()
          .map((value) => value.split(";")[0])
          .join("; ");
        const consent = await f.auth.handler(
          new Request(
            `https://horeka.example.test/api/auth/oauth2/authorize${new URL(destination).search}`,
            { headers: { cookie: `${pair}; ${sessionCookie}` } }
          )
        );
        const consentUrl = consent.headers.get("location") ?? (await consent.json()).url;
        expect(new URL(consentUrl).origin).toBe("https://horeka.example.test");
        expect(new URL(consentUrl).pathname).toBe("/consent");
      }
      const discovery = await f.auth.handler(
        new Request("https://horeka.example.test/.well-known/oauth-authorization-server/api/auth")
      );
      expect(await discovery.json()).toMatchObject({ issuer: ISSUER });
    } finally {
      await f.close();
    }
  }
);

it("recovers entered presentation on a shared API navigation without an Origin", async () => {
  const f = await fixture({ presentation: "entered", sharedApi: true });
  try {
    await f.registerClient();
    const query = new URLSearchParams({
      client_id: "presentation-client",
      redirect_uri: "http://localhost/callback",
      response_type: "code",
      state: "shared",
      code_challenge: "a".repeat(43),
      code_challenge_method: "S256",
      scope: "openid",
    });
    const url = `https://shared-api.example.test/api/auth/oauth2/authorize?${query}`;
    const start = await f.auth.handler(
      new Request(url, { headers: { origin: "https://horeka.example.test" } })
    );
    expect(new URL(start.headers.get("location") ?? (await start.json()).url).origin).toBe(
      "https://horeka.example.test"
    );
    const cookie = start.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .join("; ");
    const resumed = await f.auth.handler(
      new Request(url, { headers: { cookie, accept: "text/html" } })
    );
    const destination = resumed.headers.get("location") ?? (await resumed.json()).url;
    expect(new URL(destination).origin).toBe("https://horeka.example.test");
  } finally {
    await f.close();
  }
});
