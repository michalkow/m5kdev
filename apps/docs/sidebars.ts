import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { SidebarsConfig } from "@docusaurus/plugin-content-docs";

const upgradeFiles = readdirSync(join(__dirname, "docs/guides"))
  .filter((name) => name.endsWith("-migration.md") || name === "frontend-web-ui-split.md")
  .sort((a, b) => b.localeCompare(a, "en", { numeric: true }));

const releases = new Map<string, string[]>();
for (const filename of upgradeFiles) {
  const version = /^v(\d+\.\d+)\./.exec(filename)?.[1];
  const label = version ? `${version}.x` : "Earlier changes by topic";
  const items = releases.get(label) ?? [];
  items.push(`guides/${filename.slice(0, -3)}`);
  releases.set(label, items);
}

function moduleSection(id: string, label: string, ...guides: string[]) {
  return {
    type: "category" as const,
    label,
    link: { type: "doc" as const, id: `modules/${id}/index` },
    items: [...guides, "api"].map((page) => `modules/${id}/${page}`),
  };
}

const sidebars: SidebarsConfig = {
  docsSidebar: [
    "intro",
    "guides/getting-started",
    {
      type: "category",
      label: "Guides",
      link: { type: "generated-index", slug: "/category/guides" },
      items: [
        "guides/organizations-and-members",
        "guides/list-query-and-match-query",
        "guides/fly-deploy",
        "guides/deployment-environments",
        "guides/local-releases",
        "guides/module-documentation",
      ],
    },
    {
      type: "category",
      label: "Module reference",
      link: { type: "doc", id: "modules/index" },
      items: [
        {
          type: "category",
          label: "Accounts and communication",
          items: [
            moduleSection("auth", "Auth"),
            moduleSection("billing", "Billing", "checkout", "access"),
            moduleSection("email", "Email", "experiences"),
            moduleSection("notification", "Notifications"),
            moduleSection("support", "Support", "standalone-clients", "expo-clients", "assistant"),
          ],
        },
        {
          type: "category",
          label: "Data and integrations",
          items: [
            moduleSection("file", "Files", "flow", "frontend", "backend", "shared"),
            moduleSection("ai", "AI", "agents", "embeddings", "testing"),
            moduleSection("connect", "Connections"),
            moduleSection("mcp", "MCP tools"),
            moduleSection("recurrence", "Recurrence"),
            moduleSection("tag", "Tags"),
            moduleSection("webhook", "Inbound callbacks"),
            moduleSection("workflow", "Workflow", "jobs", "recovery"),
          ],
        },
        {
          type: "category",
          label: "Kernel and clients",
          items: [
            moduleSection("base", "Module composition"),
            moduleSection("app", "App shell"),
            moduleSection("table", "Tables"),
            moduleSection("schemas", "List schemas"),
            moduleSection("utils", "Query helpers"),
            moduleSection("server-events", "Server events"),
            moduleSection("operations", "Operation status"),
            moduleSection("uploads", "Temporary storage"),
          ],
        },
        {
          type: "category",
          label: "Optional packages",
          items: [
            moduleSection("clay", "Clay"),
            moduleSection("docx", "Word documents"),
            moduleSection("pdf", "PDF"),
            moduleSection("social", "Social publishing"),
            moduleSection("video", "Video"),
          ],
        },
      ],
    },
    {
      type: "category",
      label: "Package reference",
      link: { type: "doc", id: "packages/index" },
      items: [
        "packages/cli",
        "packages/backend",
        "packages/commons",
        "packages/frontend",
        "packages/web-ui",
        "packages/expo",
        "packages/email",
        "packages/config",
      ],
    },
    {
      type: "category",
      label: "Upgrade guides",
      link: { type: "doc", id: "upgrades" },
      items: Array.from(releases, ([label, items]) => ({
        type: "category" as const,
        label,
        items,
      })),
    },
  ],
};

export default sidebars;
