import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

// Resolve exactly as a consuming app does, through the published package export maps.
const require = createRequire(
  new URL("../apps/experience-reference/package.json", import.meta.url)
);
const express = require("express");
const { chromium } = require("@playwright/test");
const { mountSpa } = require("@m5kdev/backend/spa");
const { ExperienceRegistry, experienceMiddleware } = require("@m5kdev/backend/experience");
const { createAppearanceScript } = require("@m5kdev/web-ui/appearance");
const { loadExperienceBootstrap } = require("@m5kdev/frontend/modules/app/experience");
assert.equal(
  typeof require("@m5kdev/frontend/modules/file/uploadInventoriedFile").uploadInventoriedFile,
  "function"
);

const root = await mkdtemp(path.join(tmpdir(), "m5kdev-startup-"));
let server;
let browser;
try {
  await writeFile(
    path.join(root, "index.html"),
    `<html><head><title>Baked</title><style>[data-brand=one]{--accent:red}[data-brand=two]{--accent:blue}</style><script>${createAppearanceScript()}</script></head><body><output id="first-render"></output><script>document.getElementById('first-render').textContent = document.documentElement.dataset.brand + ':' + document.documentElement.dataset.theme;</script></body></html>`
  );
  await writeFile(path.join(root, "asset.js"), "asset bytes");
  const registry = new ExperienceRegistry({
    defaultExperience: "one",
    brands: {
      one: { name: "One", themeKey: "one" },
      two: { name: 'Two <safe> & "quoted"', themeKey: "two" },
    },
    definitions: Object.fromEntries(
      ["one", "two"].map((id) => [
        id,
        {
          product: "shared",
          brand: id,
          webOrigin: `https://${id}.example.test`,
          apiOrigin: `https://${id}.example.test`,
        },
      ])
    ),
  });
  const app = express();
  app.use(experienceMiddleware(registry));
  mountSpa(app, {
    root,
    document: {
      application: (experience) => ({
        selected: experience.id,
        text: "</script><script>throw new Error('injected')</script>",
      }),
    },
  });
  server = await new Promise((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  const visit = (host, pathname, accept = "text/html") =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          host: "127.0.0.1",
          port: server.address().port,
          path: pathname,
          headers: { host, accept },
        },
        (res) => {
          const chunks = [];
          res.on("data", (chunk) => chunks.push(chunk));
          res.on("end", () =>
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: Buffer.concat(chunks).toString(),
            })
          );
        }
      );
      req.on("error", reject).end();
    });
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL, headless: true });
  const results = [];
  for (const id of ["one", "two"]) {
    const host = `${id}.example.test`;
    const document = await visit(host, "/deep/link");
    assert.equal(document.status, 200);
    assert.equal(document.headers["cache-control"], "private, no-store");
    assert.match(document.headers.vary, /Host/);
    assert.match(document.headers.vary, /Origin/);
    const encoded = document.body.match(
      /<script id="app-experience" type="application\/json">(.*?)<\/script>/
    )[1];
    const embedded = await loadExperienceBootstrap({
      serialized: encoded,
      expectedExperienceId: id,
      parseApplication: (value) => value,
    });
    assert.equal(embedded.application.selected, id);
    assert.deepEqual(JSON.parse((await visit(host, "/app/bootstrap")).body), embedded);
    const page = await browser.newPage({ colorScheme: "dark" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // All browser traffic is fulfilled from our actual loopback HTTP output or aborted.
    await page.route("**/*", (route) =>
      route.request().resourceType() === "document"
        ? route.fulfill({
            status: document.status,
            headers: { "content-type": "text/html" },
            body: document.body,
          })
        : route.abort()
    );
    await page.goto(`https://${host}/deep/link`);
    assert.equal(await page.locator("#first-render").textContent(), `${id}:dark`);
    assert.equal(
      await page
        .locator("html")
        .evaluate((element) => getComputedStyle(element).getPropertyValue("--accent")),
      id === "one" ? "red" : "blue"
    );
    assert.deepEqual(errors, []);
    results.push({
      experience: id,
      firstRender: `${id}:dark`,
      application: embedded.application.selected,
    });
    await page.close();
  }
  assert.equal((await visit("one.example.test", "/asset.js")).body, "asset bytes");
  for (const index of ["/index.html", "/INDEX.HTML", "/Index.html", "/%49ndex.Html"]) {
    const document = await visit("one.example.test", index);
    assert.equal(document.status, 200);
    assert.match(document.body, /id="app-experience"/);
    assert.equal(document.headers["cache-control"], "private, no-store");
    assert.equal((await visit("one.example.test", index, "application/json")).status, 406);
  }
  for (const reserved of [
    "/api/missing",
    "/trpc/missing",
    "/mcp",
    "/stripe/webhook",
    "/missing.js",
  ])
    assert.equal((await visit("one.example.test", reserved)).status, 404);
  assert.equal((await visit("unknown.example.test", "/")).status, 400);
  const evidence = {
    results,
    reservedPaths: "404",
    unknownHost: "400",
    indexAliases: "branded HTML or 406",
    artifacts: "built package exports",
    externalRequests: 0,
  };
  const artifacts = process.env.STARTUP_ARTIFACT_ROOT ?? "/tmp/m5kdev-experience-startup";
  await mkdir(artifacts, { recursive: true });
  await writeFile(path.join(artifacts, "summary.json"), JSON.stringify(evidence, null, 2));
  console.log(JSON.stringify(evidence));
} finally {
  await browser?.close();
  if (server)
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  await rm(root, { recursive: true, force: true });
}
