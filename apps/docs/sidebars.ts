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
            "modules/auth/index",
            {
              type: "category",
              label: "Billing",
              link: { type: "doc", id: "modules/billing/index" },
              items: ["modules/billing/checkout", "modules/billing/access", "modules/billing/api"],
            },
            {
              type: "category",
              label: "Email",
              link: { type: "doc", id: "modules/email/index" },
              items: ["modules/email/experiences"],
            },
            "modules/notification/index",
            {
              type: "category",
              label: "Support",
              link: { type: "doc", id: "modules/support/index" },
              items: [
                "modules/support/standalone-clients",
                "modules/support/expo-clients",
                "modules/support/assistant",
                "modules/support/api",
              ],
            },
          ],
        },
        {
          type: "category",
          label: "Data and integrations",
          items: [
            {
              type: "category",
              label: "Files",
              link: { type: "doc", id: "modules/file/index" },
              items: [
                "modules/file/flow",
                "modules/file/frontend",
                "modules/file/backend",
                "modules/file/shared",
                "modules/file/api",
              ],
            },
            {
              type: "category",
              label: "AI",
              link: { type: "doc", id: "modules/ai/index" },
              items: ["modules/ai/agents", "modules/ai/embeddings", "modules/ai/api"],
            },
            "modules/connect/index",
            "modules/mcp/index",
            "modules/recurrence/index",
            "modules/tag/index",
            {
              type: "category",
              label: "Inbound callbacks",
              link: { type: "doc", id: "modules/webhook/index" },
              items: ["modules/webhook/api"],
            },
            {
              type: "category",
              label: "Workflow",
              link: { type: "doc", id: "modules/workflow/index" },
              items: ["modules/workflow/jobs", "modules/workflow/api"],
            },
          ],
        },
        {
          type: "category",
          label: "Kernel and clients",
          items: [
            "modules/base/index",
            "modules/app/index",
            "modules/table/index",
            "modules/schemas/index",
            "modules/utils/index",
            "modules/server-events/index",
            "modules/operations/index",
            "modules/uploads/index",
          ],
        },
        {
          type: "category",
          label: "Optional packages",
          items: [
            "modules/clay/index",
            "modules/docx/index",
            "modules/pdf/index",
            "modules/social/index",
            "modules/video/index",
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
