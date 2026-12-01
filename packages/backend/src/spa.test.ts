import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import { ExperienceRegistry, experienceMiddleware } from "./experience";
import { mountSpa } from "./spa";

it("serves one branded artifact and public bootstrap per approved authority", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "experience-spa-"));
  await writeFile(
    path.join(root, "index.html"),
    '<html><head><title>Baked</title></head><body><main id="root"></main></body></html>'
  );
  await writeFile(path.join(root, "asset.js"), "asset bytes");
  await writeFile(path.join(root, "download"), "extensionless asset");
  const registry = new ExperienceRegistry({
    defaultExperience: "one",
    brands: { one: { name: "One" }, two: { name: 'Two <safe> & "quoted"' } },
    definitions: Object.fromEntries(
      ["one", "two"].map((id) => [
        id,
        {
          product: "shared",
          brand: id,
          webOrigin: `https://${id}.example`,
          apiOrigin: `https://${id}.example`,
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
        text: "</script><script>bad()</script>",
      }),
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test port");
  const visit = (
    host: string,
    pathname: string,
    accept = "text/html"
  ): Promise<{ status: number; body: string; headers: import("node:http").IncomingHttpHeaders }> =>
    new Promise((resolve, reject) => {
      const req = request(
        { host: "127.0.0.1", port: address.port, path: pathname, headers: { host, accept } },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer) => chunks.push(chunk));
          res.on("end", () =>
            resolve({
              status: res.statusCode ?? 0,
              body: Buffer.concat(chunks).toString(),
              headers: res.headers,
            })
          );
        }
      );
      req.on("error", reject).end();
    });
  try {
    for (const id of ["one", "two"]) {
      const page = await visit(`${id}.example`, "/deep/link");
      expect(page.status).toBe(200);
      expect(page.headers["cache-control"]).toBe("private, no-store");
      expect(page.headers.vary).toContain("Host");
      expect(page.headers.vary).toContain("Origin");
      expect(page.body).not.toContain("<script>bad()");
      const encoded = page.body.match(
        /<script id="app-experience" type="application\/json">(.*?)<\/script>/
      )?.[1];
      expect(JSON.parse(encoded ?? "{}")).toMatchObject({
        experience: { id },
        application: { selected: id, text: "</script><script>bad()</script>" },
      });
      const fetched = await visit(`${id}.example`, "/app/bootstrap");
      expect(JSON.parse(fetched.body)).toEqual(JSON.parse(encoded ?? "{}"));
    }
    expect((await visit("two.example", "/")).body).toContain(
      "<title>Two &lt;safe&gt; &amp; &quot;quoted&quot;</title>"
    );
    expect((await visit("unknown.example", "/")).status).toBe(400);
    expect((await visit("one.example", "/asset.js")).body).toBe("asset bytes");
    expect((await visit("one.example", "/download")).body).toBe("extensionless asset");
    for (const route of [
      "/api/missing",
      "/trpc/missing",
      "/stripe/webhook",
      "/mcp",
      "/app/missing",
      "/healthz",
      "/missing.js",
    ])
      expect((await visit("one.example", route)).status).toBe(404);
    for (const index of [
      "/index.html",
      "/INDEX.HTML",
      "/Index.html",
      "/%49ndex.Html",
      "/%69ndex.html",
      "/nested/../index.html",
      "/%2e/index.html",
    ]) {
      const page = await visit("one.example", index);
      expect(page.status).toBe(200);
      expect(page.body).toContain('id="app-experience"');
      const unacceptable = await visit("one.example", index, "application/json");
      expect(unacceptable.status).toBe(406);
      expect(unacceptable.body).not.toContain("<title>Baked</title>");
    }
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
    await rm(root, { recursive: true, force: true });
  }
});
