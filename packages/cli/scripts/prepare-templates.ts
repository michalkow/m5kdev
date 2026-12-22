/**
 * Builds the publishable templates from the real starter app.
 *
 * apps/starter is a compiling, running, e2e-tested workspace app. This script
 * tokenizes it back into the CLI's template format at build time, so the
 * template can never drift from working code:
 *   - concrete strings -> {{PACKAGE_SCOPE}} / {{APP_NAME}} / {{APP_SLUG}}
 *   - "@m5kdev/x": "workspace:*" -> "catalog:m5kdev" (generated repos pin published versions)
 *   - text files gain a .tpl suffix; binaries are copied verbatim
 *   - committed root templates (repo-root files, agent docs, .env templates)
 *     are layered in from root-templates/
 *   - a manifest describes optional features (test harness, platforms) that
 *     `create` includes or strips based on prompts
 */
import fs from "node:fs";
import path from "node:path";
import {
  assertCatalogKeys,
  buildConsumerCatalog,
  MANAGED_CATALOG_SPECIFIER,
  readCatalog,
  renderConsumerWorkspace,
} from "../src/catalog";
import { TEXT_BASENAMES } from "../src/fs";

const CLI_ROOT = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(CLI_ROOT, "../..");
const STARTER_DIR = path.join(REPO_ROOT, "apps/starter");
const ROOT_TEMPLATES_DIR = path.join(CLI_ROOT, "root-templates");
const OUT_DIR = path.join(CLI_ROOT, "templates/minimal-app");

const TEXT_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".json",
  ".md",
  ".css",
  ".html",
  ".svg",
  ".yaml",
  ".yml",
  ".txt",
  ".toml",
]);

/** Paths (relative to the starter root) never emitted into templates. */
const EXCLUDED = [
  "node_modules",
  "dist",
  "build",
  ".docusaurus",
  ".turbo",
  ".expo",
  ".e2e",
  ".emails",
  "test-results",
  "playwright-report",
  "local.db",
  "tsconfig.tsbuildinfo",
  // real env files — the CLI renders .env from root-templates with a fresh secret
  "docs/.env.production",
  "shared/.env",
  "shared/.env.example",
];

/** Optional features `create` prompts for. Paths are relative to the generated repo root. */
const FEATURE_MANIFEST = {
  schemaVersion: 1,
  features: {
    "local-deploy": {
      kind: "deployment",
      paths: ["scripts/app-release.mjs", "scripts/release-migrations.mjs"],
    },
    "github-actions": { kind: "deployment", paths: [".github/workflows/"] },
    "docs-landing": { kind: "hosting", paths: [] },
    "docs-server": { kind: "hosting", paths: [] },
    "docs-standalone": {
      kind: "hosting",
      paths: [
        "apps/docs/Dockerfile",
        "apps/docs/Caddyfile",
        "apps/docs/fly.toml",
        "apps/docs/.env.production.example",
        ".github/workflows/deploy-docs.yml",
      ],
    },
    "test-harness": {
      kind: "harness",
      paths: ["apps/e2e/", "apps/server/src/modules/test-harness/", "apps/server/db.e2e.ts"],
    },
    webapp: {
      kind: "platform",
      paths: [
        "apps/webapp/",
        "apps/docs/docs/posts.md",
        "apps/docs/docs/files.md",
        "apps/docs/docs/conversation.md",
        "apps/docs/docs/workflows.md",
        "apps/docs/docs/notifications-web.md",
        "apps/docs/docs/support.md",
        "apps/docs/docs/support-desk.md",
      ],
    },
    expo: {
      kind: "platform",
      paths: ["apps/expo/", "apps/docs/docs/notifications-mobile.md"],
    },
    server: {
      kind: "platform",
      paths: [
        "apps/docs/docs/signing-in.md",
        "apps/server/",
        "apps/email/",
        "apps/shared/",
        ".github/workflows/deploy-app.yml",
        ".github/workflows/promotion.yml",
        "docs/deployment.md",
        "docs/agents/environments.md",
        "docs/agents/database-migrations.md",
      ],
    },
    "env-staging": {
      kind: "environment",
      label: "Staging",
      paths: ["apps/shared/fly.staging.toml", "apps/shared/.env.staging.example"],
    },
    "env-canary": {
      kind: "environment",
      label: "Canary",
      paths: ["apps/shared/fly.canary.toml", "apps/shared/.env.canary.example"],
    },
    billing: { kind: "module", label: "Billing", paths: [] },
    files: {
      kind: "module",
      label: "Files",
      paths: [
        "apps/webapp/src/modules/files/",
        "apps/docs/docs/files.md",
        "apps/e2e/tests/files.spec.ts",
      ],
    },
    workflows: {
      kind: "module",
      label: "Workflows",
      paths: [
        "apps/webapp/src/modules/workflows/",
        "apps/docs/docs/workflows.md",
        "apps/server/src/modules/demo-workflow/",
        "apps/shared/src/modules/demo-workflow/",
        "apps/e2e/tests/workflow.spec.ts",
      ],
    },
    ai: {
      kind: "module",
      label: "AI",
      paths: [
        "apps/webapp/src/modules/conversation/",
        "apps/server/src/modules/conversation/",
        "apps/docs/docs/conversation.md",
        "apps/docs/docs/ai-usage-api.md",
        "apps/server/mastra.ts",
        "apps/server/src/extract-links.ts",
        "apps/shared/src/modules/conversation/",
        "apps/e2e/tests/conversation.spec.ts",
      ],
    },
    mcp: {
      kind: "module",
      label: "MCP",
      paths: ["apps/e2e/tests/mcp.spec.ts", "apps/e2e/tests/mcp-helpers.ts"],
    },
    notifications: {
      kind: "module",
      label: "Notifications",
      experimental: true,
      paths: [
        "apps/webapp/src/modules/notification/",
        "apps/docs/docs/notifications-web.md",
        "apps/docs/docs/notifications-mobile.md",
      ],
    },
    tags: { kind: "module", label: "Tags", paths: [] },
    support: {
      kind: "module",
      label: "Support",
      paths: [
        "apps/docs/docs/support.md",
        "apps/docs/docs/support-desk.md",
        "apps/docs/docs/support-api.md",
        "apps/docs/docs/support-guests.md",
        "apps/docs/scripts/support-manifest.mjs",
        "scripts/support-native-reference.mjs",
      ],
    },
    connect: { kind: "module", label: "Connect", experimental: true, paths: [] },
    recurrence: { kind: "module", label: "Recurrence", experimental: true, paths: [] },
    webhook: { kind: "module", label: "Webhook", experimental: true, paths: [] },
  },
  requiredPaths: ["package.json", "pnpm-workspace.yaml", "apps/landing/package.json"],
  sync: {
    defaultPolicy: "merge",
    rules: [
      { pattern: ".env", policy: "ignore" },
      { pattern: "**/.env", policy: "ignore" },
      { pattern: ".env.production", policy: "ignore" },
      { pattern: "**/.env.production", policy: "ignore" },
      { pattern: "**/.env.development", policy: "ignore" },
      { pattern: "**/.env.staging", policy: "ignore" },
      { pattern: "**/.env.canary", policy: "ignore" },
      { pattern: "**/fly.toml", policy: "ignore" },
      { pattern: "**/fly.*.toml", policy: "ignore" },
      { pattern: "**/drizzle/*.sql", policy: "ignore" },
      { pattern: "**/drizzle/meta/**", policy: "ignore" },
      { pattern: "**/drizzle-postgresql/**", policy: "ignore" },
      { pattern: "apps/server/db.ts", policy: "ensure" },
      { pattern: "apps/server/db.e2e.ts", policy: "ensure" },
      { pattern: "apps/server/drizzle.config.ts", policy: "ensure" },
      { pattern: "apps/server/src/drizzle.schema.ts", policy: "ensure" },
      { pattern: "apps/docs/docs/**", policy: "ensure" },
      { pattern: "apps/docs/i18n/**", policy: "ensure" },
      { pattern: "GLOSSARY.md", policy: "ensure" },
      { pattern: "docs/agents/**", policy: "ensure" },
      { pattern: "docs/adr/**", policy: "ensure" },
    ],
    renames: [],
  },
} as const;

function isExcluded(relPath: string): boolean {
  const parts = relPath.split(path.sep);
  return EXCLUDED.some((ex) => {
    if (ex.includes("/")) return relPath === ex || relPath.startsWith(`${ex}/`);
    return parts.some((p) => p === ex || (ex === "local.db" && p.startsWith("local.db")));
  });
}

function isTextFile(filePath: string): boolean {
  const base = path.basename(filePath);
  if (TEXT_BASENAMES.has(base)) return true;
  return TEXT_EXTENSIONS.has(path.extname(filePath));
}

function tokenize(source: string, relativePath?: string): string {
  let content = source;
  if (relativePath === "docs/package.json") {
    content = content.replace(
      /^(\s*)"build": "docusaurus build && node scripts\/support-manifest\.mjs",?$/m,
      `// m5k:support:start\n$1"build": "docusaurus build && node scripts/support-manifest.mjs",\n// m5k:support:end\n// m5k:no-support:start\n$1"build": "docusaurus build",\n// m5k:no-support:end`
    );
    content = content.replace(
      /^(\s*"@m5kdev\/backend": "workspace:\*",?)$/m,
      "// m5k:support:start\n$1\n// m5k:support:end"
    );
  }
  return (
    content
      // Starter keeps the framework's editor rules; generated apps use global skills.
      .replaceAll(".cursor/rules/database-migrations.mdc", "docs/agents/database-migrations.md")
      .replaceAll(
        "See `.cursor/rules/server-event-emit.mdc`",
        "Use the globally installed `rule-server-event-emit` skill"
      )
      .replaceAll(
        "detailed guides live in `.cursor/rules/frontend-*.mdc`",
        "use the globally installed `rule-frontend-*` skills for detailed conventions"
      )
      .replaceAll(
        '"landing" satisfies DocumentationHosting',
        '"{{DOCS_HOSTING}}" satisfies DocumentationHosting'
      )
      .replaceAll("@starter-app", "{{PACKAGE_SCOPE}}")
      .replaceAll("M5 Starter", "{{APP_NAME}}")
      .replaceAll("starter-app", "{{APP_SLUG}}")
      .replace(
        /^([ \t]*"(?:ai:extract-links|mastra:init)":.*)$/gm,
        "// m5k:ai:start\n$1\n// m5k:ai:end"
      )
      .replace(/"(@m5kdev\/[a-z-]+)": "workspace:\*"/g, `"$1": "${MANAGED_CATALOG_SPECIFIER}"`)
      .replaceAll('"catalog:"', `"${MANAGED_CATALOG_SPECIFIER}"`)
  );
}

function tokenizePath(relPath: string): string {
  return relPath
    .replaceAll("@starter-app", "{{PACKAGE_SCOPE}}")
    .replaceAll("starter-app", "{{APP_SLUG}}");
}

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function copyTree(src: string, dest: string): void {
  for (const file of walk(src)) {
    const rel = path.relative(src, file);
    const target = path.join(dest, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(file, target);
  }
}

function main(): void {
  if (!fs.existsSync(STARTER_DIR)) {
    throw new Error(
      `Starter app not found at ${STARTER_DIR} — templates can only be built inside the m5kdev repo.`
    );
  }

  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 1. committed root templates (repo root files, agent docs, .env templates)
  copyTree(ROOT_TEMPLATES_DIR, OUT_DIR);

  // 2. tokenized starter app -> apps/**
  let emitted = 0;
  for (const file of walk(STARTER_DIR)) {
    const rel = path.relative(STARTER_DIR, file);
    if (isExcluded(rel)) continue;

    // starter/.gitignore covers app-relative runtime artifacts
    const destRel =
      rel === ".gitignore" ? path.join("apps", ".gitignore") : path.join("apps", tokenizePath(rel));

    if (isTextFile(file)) {
      const content = tokenize(fs.readFileSync(file, "utf8"), rel);
      const target = path.join(OUT_DIR, `${destRel}.tpl`);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content, "utf8");
    } else {
      const target = path.join(OUT_DIR, destRel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(file, target);
    }
    emitted++;
  }

  // 3. feature manifest for `create`
  fs.writeFileSync(
    path.join(OUT_DIR, "template.manifest.json"),
    `${JSON.stringify(FEATURE_MANIFEST, null, 2)}\n`,
    "utf8"
  );

  // 4. derive the generated-app catalog from actual starter usage and the
  // monorepo's tested versions. Root templates intentionally do not pin it.
  const consumerCatalog = buildConsumerCatalog({
    repoRoot: REPO_ROOT,
    starterDirectory: STARTER_DIR,
    rootTemplatesDirectory: ROOT_TEMPLATES_DIR,
  });
  const workspaceTemplatePath = path.join(OUT_DIR, "pnpm-workspace.yaml.tpl");
  const workspaceTemplate = fs.readFileSync(workspaceTemplatePath, "utf8");
  assertCatalogKeys(readCatalog(workspaceTemplate), [], "root template catalog placeholder");
  const renderedWorkspace = renderConsumerWorkspace(workspaceTemplate, consumerCatalog);
  assertCatalogKeys(
    readCatalog(renderedWorkspace),
    Object.keys(consumerCatalog),
    "generated consumer catalog"
  );
  fs.writeFileSync(workspaceTemplatePath, renderedWorkspace, "utf8");

  console.info(
    `Prepared templates: ${emitted} starter files, ${Object.keys(consumerCatalog).length} catalog entries -> ${OUT_DIR}`
  );
}

main();

fs.mkdirSync(path.join(OUT_DIR, "scripts"), { recursive: true });
fs.writeFileSync(
  path.join(OUT_DIR, "scripts/support-native-reference.mjs.tpl"),
  tokenize(fs.readFileSync(path.join(REPO_ROOT, "scripts/support-native-reference.mjs"), "utf8"))
);
