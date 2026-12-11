import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type * as Preset from "@docusaurus/preset-classic";
import type { Config } from "@docusaurus/types";
import { themes as prismThemes } from "prism-react-renderer";

const config: Config = {
  title: "m5kdev",
  tagline: "Build web and Expo apps with m5kdev",
  url: process.env.DOCUSAURUS_URL ?? "https://m5kdev.local",
  baseUrl: process.env.DOCUSAURUS_BASE_URL ?? "/",
  organizationName: "michalkow",
  projectName: "m5kdev",
  onBrokenLinks: "throw",
  onBrokenAnchors: "throw",
  markdown: {
    hooks: {
      onBrokenMarkdownLinks: "throw",
    },
  },
  trailingSlash: false,
  future: {
    faster: {
      swcJsLoader: true,
    },
  },
  i18n: {
    defaultLocale: "en",
    locales: ["en"],
  },

  presets: [
    [
      "classic",
      {
        docs: {
          routeBasePath: "/",
          exclude: ["**/AGENTS.md"],
          sidebarPath: "./sidebars.ts",
          editUrl: "https://github.com/michalkow/m5kdev/tree/main/apps/docs/",
        },
        blog: false,
        theme: {
          customCss: "./src/css/custom.css",
        },
      } satisfies Preset.Options,
    ],
  ],

  plugins: [
    () => ({
      name: "verify-rendered-docs",
      postBuild({ outDir }) {
        // Docusaurus can emit its error boundary as HTML after a failed route import.
        for (const page of readdirSync(outDir, { recursive: true, encoding: "utf8" })) {
          if (!page.endsWith(".html") || page === "404.html") continue;
          const html = readFileSync(join(outDir, page), "utf8");
          if (!/<article[\s>]/.test(html)) {
            throw new Error(`Missing rendered documentation article in ${page}`);
          }
        }
      },
    }),
  ],

  themeConfig: {
    navbar: {
      title: "m5kdev",
      items: [
        {
          type: "docSidebar",
          sidebarId: "docsSidebar",
          position: "left",
          label: "Docs",
        },
        {
          href: "https://github.com/michalkow/m5kdev",
          label: "GitHub",
          position: "right",
        },
      ],
    },
    footer: {
      style: "dark",
      links: [
        {
          title: "Docs",
          items: [
            {
              label: "Create an app",
              to: "/guides/getting-started",
            },
            {
              label: "Modules",
              to: "/modules",
            },
            {
              label: "Upgrades",
              to: "/upgrades",
            },
          ],
        },
        {
          title: "Project",
          items: [
            {
              label: "GitHub",
              href: "https://github.com/michalkow/m5kdev",
            },
          ],
        },
      ],
      copyright: `Copyright (c) ${new Date().getFullYear()} m5kdev.`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
