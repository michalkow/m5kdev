import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runCli } from "../runCli";
import { updateManagedRepo } from "../update";

describe("local product deployment", () => {
  const original = process.cwd();
  let dir: string;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "m5k-deploy-"));
    process.chdir(dir);
  });
  afterEach(async () => {
    process.chdir(original);
    await fs.rm(dir, { recursive: true, force: true });
  });
  const create = (...flags: string[]) =>
    runCli(["create", "side", "--yes", "--skip-git", "--skip-install", ...flags]);
  const read = (name: string) => fs.readFile(path.join("side", name), "utf8");
  const update = (localDeploy?: boolean, dryRun = false) =>
    updateManagedRepo({
      repoRoot: path.resolve("side"),
      dryRun,
      localDeploy,
      skipInstall: true,
      yes: true,
      assertClean: async () => undefined,
    });

  it("omits all workflows, preserves optional branches and persists local mode", async () => {
    await create("--local-deploy", "--docs-host", "standalone", "--environments", "both");
    const scripts = JSON.parse(await read("package.json")).scripts;
    expect(scripts["app:release:full"]).toBe("node scripts/app-release.mjs full");
    expect(scripts["app:release:migrations"]).toBe("node scripts/app-release.mjs migrations");
    expect(scripts["app:deploy:canary"]).toBeDefined();
    expect(await read("scripts/app-release.mjs")).toContain("--frozen-lockfile");
    expect(await read("docs/deployment.md")).toContain("app:release:full");
    expect(await read("docs/deployment.md")).not.toContain("m5k:");
    expect(await read("AGENTS.md")).not.toContain("deploy from GitHub Actions");
    expect(await read("README.md")).not.toContain("## GitHub Actions deployment");
    expect(await read("GLOSSARY.md")).not.toContain("deployed by GitHub Actions on merge");
    const migrations = await read("docs/agents/database-migrations.md");
    expect(migrations).toContain("pnpm app:release:migrations");
    expect(migrations).toContain("separate approved migration process");
    expect(migrations).toContain("Migrations already merged to `main` are frozen");
    expect(migrations).not.toMatch(/GitHub Actions|CI fails|m5k:/);
    expect((await update()).conflicts).toEqual([]);
    await expect(fs.stat("side/.github/workflows")).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("reports pending committed SQL from read-only transactions and deduplicates Canary", async () => {
    await create("--local-deploy", "--environments", "both");
    const cwd = path.resolve("side");
    const git = (...args: string[]) =>
      execFileSync(
        "git",
        [
          "-c",
          "core.hooksPath=/dev/null",
          "-c",
          "commit.gpgsign=false",
          "-c",
          "user.name=Fixture",
          "-c",
          "user.email=test@example.invalid",
          ...args,
        ],
        { cwd, encoding: "utf8", stdio: "pipe" }
      ).trim();
    git("init", "-q", "-b", "main");
    git("remote", "add", "origin", ".");
    git("add", ".m5kdev.json", "apps/server/drizzle-postgresql");
    git("commit", "-qm", "fixture");
    for (const name of ["development", "staging", "canary", "production"]) {
      const host = name === "canary" ? "production" : name;
      const url = `postgresql://test:secret@${host}.example/test`;
      await fs.writeFile(
        `side/apps/shared/.env.${name}`,
        `APP_ENV=${name}\nAPP_SLUG=side\nDATABASE_URL=${url}\nDATABASE_DIRECT_URL=${url}`
      );
    }
    const deps = path.join(cwd, "apps/server/node_modules");
    await fs.mkdir(deps, { recursive: true });
    await fs.symlink(
      path.resolve(__dirname, "../../../backend/node_modules/dotenv"),
      path.join(deps, "dotenv"),
      "junction"
    );
    const migrations = "apps/server/drizzle-postgresql";
    const { entries } = JSON.parse(await read(`${migrations}/meta/_journal.json`)) as {
      entries: { tag: string; when: number }[];
    };
    const tags = entries.map(({ tag }) => tag);
    const [first] = entries;
    if (!first) throw new Error("Expected committed migrations");
    const applied = {
      hash: createHash("sha256")
        .update(await read(`${migrations}/${first.tag}.sql`))
        .digest("hex"),
      created_at: first.when,
    };
    await fs.writeFile(
      path.join(deps, "pg.js"),
      `
      const { appendFileSync } = require("node:fs");
      exports.Client = class {
        constructor({ host }) { this.host = host; }
        async connect() {}
        async query(sql, params) {
          appendFileSync("queries.jsonl", JSON.stringify([this.host, sql, params]) + "\\n");
          if (sql === "BEGIN READ ONLY") { this.readOnly = true; return; }
          if (!this.readOnly || !sql.startsWith("SELECT ")) throw Error("unsafe query");
          if (sql.includes("to_regclass"))
            return { rows: [{ journal: this.host === "development.example" ? null : "drizzle.__drizzle_migrations" }] };
          return { rows: [${JSON.stringify(applied)}] };
        }
        async end() {}
      };`
    );
    const run = () =>
      spawnSync(process.execPath, ["scripts/release-migrations.mjs"], {
        cwd,
        env: { PATH: process.env.PATH, HOME: dir },
        encoding: "utf8",
      });
    const report = run();
    expect(report.status).toBe(2);
    const queries = (await read("queries.jsonl"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const begin = "BEGIN READ ONLY";
    const journal = "SELECT to_regclass('drizzle.__drizzle_migrations') AS journal";
    const history =
      "SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at LIMIT $1";
    expect(queries).toEqual([
      ["development.example", begin, null],
      ["development.example", journal, null],
      ["staging.example", begin, null],
      ["staging.example", journal, null],
      ["staging.example", history, [tags.length + 1]],
      ["production.example", begin, null],
      ["production.example", journal, null],
      ["production.example", history, [tags.length + 1]],
    ]);
    expect(JSON.parse(report.stdout)).toMatchObject({
      source: git("rev-parse", "HEAD"),
      databases: [
        { environments: ["development"], applied: 0, pending: tags },
        { environments: ["staging"], applied: 1, pending: tags.slice(1) },
        { environments: ["canary", "production"], applied: 1, pending: tags.slice(1) },
      ],
    });
    expect(report.stdout).not.toContain("secret");
    await fs.appendFile("side/apps/shared/.env.production", "?host=override.example");
    expect(run()).toMatchObject({
      status: 1,
      stdout: "",
      stderr: expect.not.stringContaining("secret"),
    });
  }, 30000);

  it("refuses an outdated Fly before bootstrap and pins a verified executable", async () => {
    await create("--local-deploy");
    const bin = path.resolve("bin");
    await fs.mkdir(bin);
    const launch = () =>
      spawnSync(process.execPath, ["scripts/app-release.mjs", "doctor"], {
        cwd: "side",
        env: { PATH: bin },
        encoding: "utf8",
      });
    await fs.writeFile("bin/pnpm", '#!/bin/sh\necho "$M5KDEV_FLY_BIN" "$@"', { mode: 0o755 });
    await fs.writeFile("bin/fly", "#!/bin/sh\necho fly v0.3.101 darwin/amd64", { mode: 0o755 });
    expect(launch()).toMatchObject({
      status: 1,
      stdout: "",
      stderr: expect.stringContaining("0.5.31"),
    });
    await fs.writeFile("bin/fly", "#!/bin/sh\necho fly v0.5.31 darwin/arm64");
    expect(launch()).toMatchObject({
      status: 0,
      stdout: expect.stringContaining(`${path.join(bin, "fly")} exec m5kdev-app-release doctor`),
    });
  });

  it("switches managed workflows off and on without affecting user workflows", async () => {
    await create();
    const workflow = ".github/workflows/deploy-app.yml";
    const source = await read(workflow);
    await fs.writeFile("side/.github/workflows/custom.yml", "custom");
    expect((await update(true, true)).conflicts).toEqual([]);
    expect(await read(workflow)).toBe(source);
    expect((await update(true)).applied).toBe(true);
    await expect(read(workflow)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await fs.readdir("side/.github/workflows")).toEqual(["custom.yml"]);
    expect(await read("package.json")).toContain("app:release:full");
    expect((await update(false)).applied).toBe(true);
    expect(await read(workflow)).toBe(source);
    expect(await read("package.json")).not.toContain("app:release:full");
  });

  it("protects customized Actions files", async () => {
    await create();
    await fs.appendFile("side/.github/workflows/check.yml", "\n# custom\n");
    expect((await update(true)).conflicts).toContainEqual(
      expect.objectContaining({ path: ".github/workflows/check.yml" })
    );
    expect(await read(".github/workflows/check.yml")).toContain("# custom");
  });

  it("rejects local product deploys for Landing alone", async () => {
    await expect(create("--local-deploy", "--platform", "landing")).rejects.toThrow("product app");
  });
});
