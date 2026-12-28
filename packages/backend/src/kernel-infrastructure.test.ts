import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ClayModule } from "../../module-clay/src/clay.module";
import { DocxModule } from "../../module-docx/src/docx.module";
import { PdfModule } from "../../module-pdf/src/pdf.module";
import { SocialModule } from "../../module-social/src/social.module";
import { VideoModule } from "../../module-video/src/video.module";
import { createBackendApp } from "./app";
import { BaseModule, type TableMap } from "./base/base.module";
import { BaseModule as BaseModuleCompat } from "./modules/base/base.module";
import * as connectTables from "./modules/connect/connect.db";
import { ConnectModule } from "./modules/connect/connect.module";
import * as fileTables from "./modules/file/file.db";
import { FileModule } from "./modules/file/file.module";
import * as webhookTables from "./modules/webhook/webhook.db";
import { WebhookModule } from "./modules/webhook/webhook.module";
import { createTestPool } from "./test/postgresql";

jest.mock("@m5kdev/commons/utils/trpc", () => ({
  transformer: {
    serialize: (value: unknown) => value,
    deserialize: (value: unknown) => value,
  },
}));

jest.mock("better-auth/node", () => ({
  toNodeHandler: () => () => undefined,
  fromNodeHeaders: (headers: unknown) => headers,
}));

jest.mock("openid-client", () => ({}));

interface PackageExports {
  readonly exports: Record<string, unknown>;
  readonly dependencies?: Record<string, string>;
  readonly devDependencies?: Record<string, string>;
  readonly peerDependencies?: Record<string, string>;
}

class CoreFixtureModule extends BaseModule<never, TableMap, {}, {}, never> {
  readonly id = "core-fixture";
}

class AuthFixtureModule extends BaseModule<never, TableMap, {}, {}, never> {
  readonly id = "auth";
}

describe("Kernel infrastructure package surface", () => {
  const pkg = JSON.parse(
    readFileSync(join(__dirname, "../package.json"), "utf8")
  ) as PackageExports;

  it("exports Base from ./base/* and keeps ./modules/base/*", () => {
    expect(pkg.exports["./base/*"]).toBeDefined();
    expect(pkg.exports["./modules/base/*"]).toBeDefined();
  });

  it("does not export a Utils Backend Module path", () => {
    expect(pkg.exports["./modules/utils/*"]).toBeUndefined();
  });

  it("exports McpModule from ./modules/mcp/*", () => {
    expect(pkg.exports["./modules/mcp/*"]).toBeDefined();
  });

  it("nests Better Auth MCP companions instead of treating them as boundary libraries", () => {
    expect(pkg.dependencies?.["@better-auth/mcp"]).toBe("1.7.3");
    expect(pkg.dependencies?.["@better-auth/cimd"]).toBe("1.7.3");
    expect(pkg.dependencies?.["@modelcontextprotocol/server"]).toBe("2.0.0");
    expect(pkg.peerDependencies?.["@better-auth/mcp"]).toBeUndefined();
    expect(pkg.peerDependencies?.["@better-auth/cimd"]).toBeUndefined();
    expect(pkg.peerDependencies?.["@modelcontextprotocol/server"]).toBeUndefined();
  });

  it("does not register a standalone oauthProvider() next to mcp()", () => {
    const authLib = readFileSync(join(__dirname, "modules/auth/auth.lib.ts"), "utf8");
    const mcpPlugins = readFileSync(join(__dirname, "modules/auth/auth.mcp-plugins.ts"), "utf8");
    expect(authLib).not.toMatch(/\boauthProvider\s*\(/);
    expect(mcpPlugins).not.toMatch(/\boauthProvider\s*\(/);
  });

  it("does not export AccessModule, CryptoModule, PdfModule, DocxModule, VideoModule, SocialModule, or ClayModule", () => {
    expect(pkg.exports["./modules/access/*"]).toBeUndefined();
    expect(pkg.exports["./modules/crypto/*"]).toBeUndefined();
    expect(pkg.exports["./modules/pdf/*"]).toBeUndefined();
    expect(pkg.exports["./modules/docx/*"]).toBeUndefined();
    expect(pkg.exports["./modules/video/*"]).toBeUndefined();
    expect(pkg.exports["./modules/social/*"]).toBeUndefined();
    expect(pkg.exports["./modules/clay/*"]).toBeUndefined();
  });

  it("does not depend on pdf-parse, mammoth, turndown, or ffmpeg-ffprobe-static", () => {
    expect(pkg.dependencies?.["pdf-parse"]).toBeUndefined();
    expect(pkg.dependencies?.mammoth).toBeUndefined();
    expect(pkg.dependencies?.turndown).toBeUndefined();
    expect(pkg.devDependencies?.["@types/turndown"]).toBeUndefined();
    expect(pkg.dependencies?.["ffmpeg-ffprobe-static"]).toBeUndefined();
  });

  it("loads BaseModule from Kernel infrastructure and the compatibility re-export", () => {
    expect(BaseModule).toBe(BaseModuleCompat);
  });

  it("keeps Connection module id as connect", () => {
    expect(new ConnectModule([]).id).toBe("connect");
  });

  it("keeps Inbound callback module id as webhook", () => {
    expect(new WebhookModule().id).toBe("webhook");
  });
});

describe("Kernel module composition", () => {
  let client: ReturnType<typeof createTestPool>;
  beforeAll(() => {
    client = createTestPool();
  });
  afterAll(async () => {
    await client?.end();
  });

  it("boots createBackendApp with a Core Module that is not base or utils", () => {
    const built = createBackendApp({ db: { client } }, [new CoreFixtureModule()] as const);
    expect(Object.keys(built.modules)).toEqual(["core-fixture"]);
  });

  it("boots createBackendApp when PdfModule from the Optional package is registered", () => {
    const built = createBackendApp({ db: { client } }, [new PdfModule()] as const);
    expect(Object.keys(built.modules)).toEqual(["pdf"]);
  });

  it("boots createBackendApp when DocxModule from the Optional package is registered", () => {
    const built = createBackendApp({ db: { client } }, [new DocxModule()] as const);
    expect(Object.keys(built.modules)).toEqual(["docx"]);
  });

  it("boots createBackendApp when VideoModule from the Optional package is registered", () => {
    const built = createBackendApp({ db: { client } }, [new VideoModule()] as const);
    expect(Object.keys(built.modules)).toEqual(["video"]);
  });

  it("boots createBackendApp when SocialModule from the Optional package is registered with Connection and File", () => {
    const built = createBackendApp(
      { db: { client }, schema: { ...connectTables, ...fileTables } },
      [
        new SocialModule([]),
        new ConnectModule([]),
        new FileModule(),
        new AuthFixtureModule(),
      ] as const
    );
    expect(Object.keys(built.modules).sort()).toEqual(["auth", "connect", "file", "social"]);
  });

  it("throws when SocialModule is missing Connection or File", () => {
    const schema = { ...connectTables, ...fileTables };
    expect(() => createBackendApp({ db: { client } }, [new SocialModule([])] as const)).toThrow(
      'Backend module "social" is missing required dependency "connect"'
    );
    expect(() =>
      createBackendApp({ db: { client }, schema }, [
        new SocialModule([]),
        new ConnectModule([]),
      ] as const)
    ).toThrow('Backend module "social" is missing required dependency "file"');
    expect(() =>
      createBackendApp({ db: { client }, schema }, [
        new SocialModule([]),
        new FileModule(),
        new AuthFixtureModule(),
      ] as const)
    ).toThrow('Backend module "social" is missing required dependency "connect"');
  });

  it("boots FileModule with Auth and no local-upload router", () => {
    const built = createBackendApp({ db: { client }, schema: { ...fileTables } }, [
      new FileModule(),
      new AuthFixtureModule(),
    ] as const);
    expect(Object.keys(built.modules).sort()).toEqual(["auth", "file"]);
  });

  it("boots createBackendApp when ClayModule from the Optional package is registered with Inbound callback", () => {
    const built = createBackendApp({ db: { client }, schema: { ...webhookTables } }, [
      new ClayModule({
        tables: { enrichment: { webhookUrl: "https://example.test/clay" } },
      }),
      new WebhookModule(),
    ] as const);
    expect(Object.keys(built.modules).sort()).toEqual(["clay", "webhook"]);
  });

  it("throws when ClayModule is missing Inbound callback", () => {
    expect(() =>
      createBackendApp({ db: { client } }, [
        new ClayModule({
          tables: { enrichment: { webhookUrl: "https://example.test/clay" } },
        }),
      ] as const)
    ).toThrow('Backend module "clay" is missing required dependency "webhook"');
  });
});
