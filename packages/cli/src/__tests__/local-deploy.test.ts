import { spawnSync } from "node:child_process";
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
    expect(await read("scripts/release-migrations.mjs")).toContain("BEGIN READ ONLY");
    expect(scripts["app:deploy:canary"]).toBeDefined();
    expect(await read("scripts/app-release.mjs")).toContain("--frozen-lockfile");
    expect(await read("docs/deployment.md")).toContain("app:release:full");
    expect(await read("docs/deployment.md")).not.toContain("m5k:");
    expect(await read("AGENTS.md")).not.toContain("deploy from GitHub Actions");
    expect(await read("README.md")).not.toContain("## GitHub Actions deployment");
    expect((await update()).conflicts).toEqual([]);
    await expect(fs.stat("side/.github/workflows")).rejects.toMatchObject({ code: "ENOENT" });
  });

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
