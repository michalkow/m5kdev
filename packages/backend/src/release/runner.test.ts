import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as commands from "./commands";
import { release } from "./runner";

const { git, ReleaseError } = commands;
let root: string;
let repo: string;
let caller: string;
let origin: string;
const names = ["development", "production"];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "release-fixture-"));
  repo = join(root, "repo");
  origin = join(root, "origin");
  caller = join(root, "caller");
  git(root, "init", "-q", "--bare", "-b", "main", origin);
  git(root, "init", "-q", "-b", "main", repo);
  for (const [key, value] of Object.entries({
    "user.name": "Fixture",
    "user.email": "test@example.test",
    "commit.gpgsign": "false",
    "core.hooksPath": "/dev/null",
  }))
    git(repo, "config", key, value);
  git(repo, "remote", "add", "origin", origin);
  mkdirSync(join(repo, "apps/shared"), { recursive: true });
  const write = (file: string, data: string) => writeFileSync(join(repo, file), data);
  write(
    ".m5kdev.json",
    JSON.stringify({ template: { features: ["local-deploy"], context: { appSlug: "demo" } } })
  );
  write(".gitignore", "**/.env*\n");
  write(".dockerignore", "**/.env*\n");
  write("apps/shared/Dockerfile", "FROM scratch");
  const scripts: Record<string, string> = {};
  for (const name of names) {
    write(
      `apps/shared/fly.${name}.toml`,
      `app="demo-${name}"\n[http_service]\nauto_stop_machines="stop"\n`
    );
    write(
      `apps/shared/.env.${name}`,
      `APP_ENV=${name}\nAPP_SLUG=demo\nBETTER_AUTH_SECRET=private-fixture\nDATABASE_URL=mock\nREDIS_URL=mock\nVITE_APP_URL=https://test.invalid\nVITE_SERVER_URL=https://test.invalid`
    );
    for (const action of ["deploy", "secrets"]) scripts[`app:${action}:${name}`] = "example";
  }
  write("package.json", JSON.stringify({ scripts }));
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", "first");
  git(repo, "branch", "production");
  write("code", "tested");
  git(repo, "add", "code");
  git(repo, "commit", "-qm", "second");
  git(repo, "push", "-q", "origin", "main", "production");
  git(repo, "worktree", "add", "-q", "--detach", caller, "HEAD");
  writeFileSync(join(caller, "code"), "dirty user work");
  jest
    .spyOn(commands, "git")
    .mockImplementation((cwd, ...args) =>
      args[0] === "remote" ? "https://github.com/acme/demo.git" : git(cwd, ...args)
    );
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

function simulate(failure: string, move = false) {
  let fail = failure;
  const events: string[] = [];
  const labels = new Map<string, string>();
  const head = git(repo, "rev-parse", "HEAD");
  const base = git(repo, "rev-parse", "production");
  jest.spyOn(commands, "command").mockImplementation((cwd, tool, args, env) => {
    if (tool === "pnpm") {
      events.push(args[0]);
      if (args[0] === "install") return "";
      const name = args[0].split(":")[2];
      expect(readFileSync(join(cwd, `apps/shared/.env.${name}`), "utf8")).toContain(
        "private-fixture"
      );
      if (fail === args[0]) {
        fail = "";
        throw new ReleaseError("fixture failure");
      }
      if (args[0].includes("deploy"))
        labels.set(`demo-${name}`, String(env?.M5KDEV_RELEASE_IMAGE_LABEL));
      return "";
    }
    if (tool === "fly") {
      if (args[0] === "auth") return "user";
      const tag = labels.get(args[3]);
      return JSON.stringify(tag ? [{ id: "machine", state: "stopped", image_ref: { tag } }] : []);
    }
    if (tool === "gh") {
      events.push(`pr:${args[1]}`);
      if (args[1] === "list") return "[]";
      if (args[1] === "create") return "https://github.com/acme/demo/pull/1";
      if (args[1] === "view")
        return JSON.stringify({
          headRefOid: move ? base : head,
          baseRefOid: base,
          headRefName: "main",
          baseRefName: "production",
          isCrossRepository: false,
          mergeable: "MERGEABLE",
          statusCheckRollup: [],
        });
      if (args[1] === "merge") {
        expect(args).toContain("--match-head-commit");
        expect(args).toContain(head);
        const merge = git(
          repo,
          "commit-tree",
          git(repo, "rev-parse", "HEAD^{tree}"),
          "-p",
          base,
          "-p",
          head,
          "-m",
          "release"
        );
        git(repo, "push", "-q", "origin", `${merge}:production`);
        return "";
      }
    }
    throw new Error("Unexpected command");
  });
  return events;
}

it("resumes a failed Production build without repeating secrets, promotion or Development", async () => {
  const events = simulate("app:deploy:production");
  await expect(release(caller, "full")).rejects.toThrow("fixture failure");
  expect(await release(caller, "status")).toMatchObject({ stage: "production.deploy" });
  const completed = await release(repo, "resume");
  expect(completed).toMatchObject({ stage: "complete" });
  expect(completed.timings?.filter(({ stage }) => stage === "production.deploy")).toEqual([
    expect.objectContaining({
      outcome: "failed",
      startedAt: expect.any(String),
      elapsedMs: expect.any(Number),
    }),
    expect.objectContaining({
      outcome: "completed",
      startedAt: expect.any(String),
      elapsedMs: expect.any(Number),
    }),
  ]);
  expect(await release(caller, "status")).toEqual(completed);
  expect(events.filter((e) => e.startsWith("app:") || e === "pr:merge")).toEqual([
    "app:secrets:development",
    "app:deploy:development",
    "pr:merge",
    "app:secrets:production",
    "app:deploy:production",
    "app:deploy:production",
  ]);
  expect(readFileSync(join(repo, ".git/m5kdev-release.json"), "utf8")).not.toContain(
    "private-fixture"
  );
  expect(readFileSync(join(caller, "code"), "utf8")).toBe("dirty user work");
  expect(git(repo, "worktree", "list", "--porcelain").match(/^worktree /gm)).toHaveLength(2);
}, 30000);

it("prevents promotion after a Development failure or a moved PR head", async () => {
  const events = simulate("app:deploy:development", true);
  await expect(release(caller, "full")).rejects.toThrow("fixture failure");
  expect(events).not.toContain("pr:create");
  await expect(release(caller, "resume")).rejects.toThrow("Promotion changed");
  expect(events).not.toContain("pr:merge");
  expect(events).not.toContain("app:secrets:production");
}, 30000);

it("rejects a wrong-environment file before secrets or builds", async () => {
  const events = simulate("");
  writeFileSync(join(caller, "apps/shared/.env.production"), "APP_ENV=development\nAPP_SLUG=demo");
  await expect(release(caller, "full")).rejects.toThrow("APP_ENV");
  expect(events.filter((e) => e.startsWith("app:"))).toEqual([]);
});

it("reconciles an accepted release after a transport failure without a second deploy", async () => {
  const events = simulate("");
  const mocked = jest.mocked(commands.command);
  const existing = mocked.getMockImplementation();
  if (!existing) throw new Error("Missing command fixture");
  mocked.mockImplementation((cwd, tool, args, env) => {
    const result = existing(cwd, tool, args, env);
    if (args[0] === "app:deploy:development") throw new ReleaseError("connection reset", true);
    return result;
  });
  expect(await release(caller, "development")).toMatchObject({ stage: "complete" });
  expect(events.filter((e) => e === "app:deploy:development")).toHaveLength(1);
});

it("requires a fresh release for changed environment inputs instead of reusing staged secrets", async () => {
  const events = simulate("app:deploy:development");
  await expect(release(caller, "development")).rejects.toMatchObject({
    stage: "development.deploy",
  });
  const envFile = join(repo, "apps/shared/.env.development");
  writeFileSync(envFile, readFileSync(envFile, "utf8").replace("private-fixture", "rotated"));
  await expect(release(caller, "resume")).rejects.toThrow("inputs changed");
  expect(events.filter((e) => e === "app:deploy:development")).toHaveLength(1);
});

it("does not deploy when an app workflow still owns deployment", async () => {
  mkdirSync(join(caller, ".github/workflows"), { recursive: true });
  writeFileSync(join(caller, ".github/workflows/deploy-app.yml"), "on: push");
  const events = simulate("");
  await expect(release(caller, "full")).rejects.toThrow("deployment workflow");
  expect(events).toHaveLength(0);
});

it("records a transient deployment failure separately from the successful retry", async () => {
  simulate("");
  const mocked = jest.mocked(commands.command);
  const existing = mocked.getMockImplementation();
  if (!existing) throw new Error("Missing command fixture");
  let first = true;
  mocked.mockImplementation((cwd, tool, args, env) => {
    if (args[0] === "app:deploy:development" && first) {
      first = false;
      throw new ReleaseError("connection reset", true);
    }
    return existing(cwd, tool, args, env);
  });
  const result = await release(caller, "development");
  expect(
    result.timings?.filter((t) => t.stage === "development.deploy").map((t) => t.outcome)
  ).toEqual(["failed", "completed"]);
}, 30000);
