import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Render the shipped component with the app's real Tailwind/HeroUI CSS. No app
// server, user session, network access or hosted integrations are needed.
const root = fileURLToPath(new URL("../", import.meta.url));
const requireUI = createRequire(path.join(root, "packages/web-ui/package.json"));
const { SupportMessageList } = requireUI(
  "./dist/src/modules/support/components/SupportMessageList.js"
);
const requireE2E = createRequire(path.join(root, "apps/starter/e2e/package.json"));
const requireTailwind = createRequire(requireUI.resolve("@tailwindcss/vite"));
const { compile } = requireTailwind("@tailwindcss/node");
const { createElement } = requireUI("react");
const { renderToStaticMarkup } = requireUI("react-dom/server");
const { createInstance } = requireUI("i18next");
const { I18nextProvider } = requireUI("react-i18next");
const { chromium, expect } = requireE2E("@playwright/test");
const output = path.join(os.tmpdir(), "m5kdev-support-markdown");
await mkdir(output, { recursive: true });
const i18n = createInstance();
await i18n.init({
  lng: "en",
  resources: {
    en: {
      "web-ui": JSON.parse(
        await readFile(path.join(root, "packages/web-ui/translations/en/web-ui.json"), "utf8")
      ),
    },
  },
});
const message = {
  id: "markdown",
  authorKind: "ai",
  authorUserId: null,
  visibility: "public",
  acceptedAt: new Date(0),
  publishedAt: new Date(0),
  redactedAt: null,
  body: "Open **Settings**.\n\n1. Choose *Employees*.\n2. Select `Add employee`.\n\n[Read the team guide](https://help.example.com/team)\n\n```js\nconst employee = 'a deliberately long code line that must scroll within the message bubble without widening the conversation';\n```\n\n![Tracking](https://tracker.example.com/pixel.png)\n\n<script>alert(1)</script>",
  publishedBody: null,
  renditions: [],
  citations: [],
  attachmentIds: [],
  source: "ai",
};
const transcript = renderToStaticMarkup(
  createElement(
    I18nextProvider,
    { i18n },
    createElement(SupportMessageList, { messages: [message] })
  )
);
const content = `<main class="mx-auto w-full max-w-sm bg-background p-4 text-foreground">${transcript}</main>`;
const cssPath = path.join(root, "apps/starter/webapp/src/index.css");
const compiler = await compile(await readFile(cssPath, "utf8"), {
  base: path.dirname(cssPath),
  onDependency() {},
});
const candidates = [...content.matchAll(/class="([^"]*)"/g)].flatMap((match) =>
  match[1].replaceAll("&amp;", "&").split(/\s+/)
);
const css = compiler.build(candidates);
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const theme of ["light", "dark"]) {
    for (const width of [360, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const requests = [];
      await page.route("**/*", (route) => {
        requests.push(route.request().url());
        return route.abort();
      });
      await page.setContent(
        `<!doctype html><html class="${theme}"><head><style>${css}</style></head><body>${content}</body></html>`
      );
      await expect(page.locator("strong")).toHaveText("Settings");
      await expect(page.locator("ol li")).toHaveCount(2);
      await expect(page.getByRole("link", { name: "Read the team guide" })).toHaveAttribute(
        "href",
        "https://help.example.com/team"
      );
      await expect(page.locator("img, script")).toHaveCount(0);
      const layout = await page.evaluate(() => {
        const pre = document.querySelector("pre");
        return {
          pageFits: document.documentElement.scrollWidth <= innerWidth,
          codeScrolls:
            pre.scrollWidth > pre.clientWidth && getComputedStyle(pre).overflowX === "auto",
          listStyle: getComputedStyle(document.querySelector("ol")).listStyleType,
          linkDecoration: getComputedStyle(document.querySelector("a")).textDecorationLine,
        };
      });
      assert.deepEqual(layout, {
        pageFits: true,
        codeScrolls: true,
        listStyle: "decimal",
        linkDecoration: "underline",
      });
      assert.deepEqual(requests, [], "Rendering must not load remote content");
      await page.screenshot({ path: path.join(output, `${theme}-${width}.png`), fullPage: true });
      await page.close();
    }
  }
  await writeFile(
    path.join(output, "result.json"),
    JSON.stringify(
      { passed: true, themes: ["light", "dark"], widths: [360, 1280], hostedCalls: 0 },
      null,
      2
    )
  );
  console.log(
    `PASS built Support Markdown transcript: formatting, safe links, no remote images, bounded code at 360/1280px in light/dark; artifacts: ${output}`
  );
} finally {
  await browser.close();
}
