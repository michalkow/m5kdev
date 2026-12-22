import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { command, git, ReleaseError, retry } from "./commands";
import { inspect, verify } from "./health";
import { fetchHead, github, promote, tree } from "./promotion";
import {
  branch,
  deploymentChain,
  environmentFile,
  type Target,
  targetFor,
  verifyDestination,
} from "./target";

interface Deployment {
  sha: string;
  app: string;
  label: string;
  fingerprint: string;
  secrets?: boolean;
  attempted?: boolean;
  deployed?: boolean;
  health?: Awaited<ReturnType<typeof verify>>;
  pr?: string;
}
interface Timing {
  stage: string;
  startedAt: string;
  elapsedMs?: number;
  outcome?: "completed" | "failed" | "interrupted";
}

type Save = (stage: string, previousOutcome?: "failed") => void;

interface Release {
  timings?: Timing[];
  mode: string;
  stage: string;
  source?: string;
  failure?: { category: string; message: string };
  deployments: Record<string, Deployment>;
}

async function checkout(root: string, sha: string, work: (dir: string) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), "m5kdev-release-"));
  try {
    git(root, "worktree", "add", "--quiet", "--detach", dir, sha);
    try {
      await work(dir);
    } finally {
      git(root, "worktree", "remove", "--force", dir);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function report(state: Release) {
  return {
    ...state,
    deployments: Object.fromEntries(
      Object.entries(state.deployments).map(([key, { fingerprint: _, ...info }]) => [key, info])
    ),
  };
}

function preflight(root: string, chain: string[], files: Map<string, string>) {
  const targets = deploymentChain(root);
  if (chain.some((name) => !targets.includes(name)))
    throw new ReleaseError(
      "Deployment environments changed. Check the committed app configuration."
    );
  const apps = new Set<string>();
  for (const name of chain) {
    const target = targetFor(root, name, files.get(name) as string);
    if (apps.has(target.app)) throw new ReleaseError(`Duplicate Fly app ${target.app}.`);
    apps.add(target.app);
    console.error(`${name} → ${target.app}`);
  }
}

async function deploy(dir: string, target: Target, record: Deployment, save: Save) {
  const name = target.environment;
  const env = { ...process.env, M5KDEV_RELEASE_IMAGE_LABEL: record.label };
  const run = (action: string) => command(dir, "pnpm", [`app:${action}:${name}`], env);
  if (target.scripts[`app:preflight:${name}`]) {
    save(`${name}.preflight`);
    run("preflight");
  }
  if (!record.secrets) {
    save(`${name}.secrets`);
    await retry(() => run("secrets"));
    record.secrets = true;
  }
  if (!record.deployed) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      if (record.attempted && (await inspect(dir, target, record.label)).updated > 0) break;
      record.attempted = true;
      save(`${name}.deploy`);
      try {
        run("deploy");
        break;
      } catch (error) {
        if (!(error instanceof ReleaseError)) throw error;
        // Unknown post-deploy hooks may enforce more than Fly health.
        // Never reinterpret a permanent hook failure as a successful rollout.
        if (!error.transient && error.category !== "readiness") {
          record.attempted = false;
          throw error;
        }
        if ((await inspect(dir, target, record.label)).updated > 0) break;
        if (!error.transient || attempt === 3) throw error;
        save(`${name}.retry`, "failed");
        console.error(`Retrying ${name} deployment (${attempt + 1}/3).`);
        await new Promise((resolve) => setTimeout(resolve, attempt * 5000));
      }
    }
    record.deployed = true;
  }
  delete record.health;
  save(`${name}.health`);
  const health = await verify(dir, target, record.label);
  if (target.scripts[`app:readiness:${name}`]) run("readiness");
  record.health = health;
  save(`${name}.healthy`);
}

async function execute(root: string, state: Release, save: Save) {
  const configured = deploymentChain(root);
  const full = state.mode === "full";
  const chain = full ? configured : [state.mode];
  if (!full && !configured.includes(state.mode))
    throw new ReleaseError(`Use ${configured.join(", ")} or full.`);
  save("preflight");
  const files = new Map(chain.map((name) => [name, environmentFile(root, name)]));
  await retry(() => command(root, "fly", ["auth", "whoami"]));
  if (full) await retry(() => github(root)("pr", "list", "--limit", "1", "--json", "number"));
  const head = await fetchHead(root, branch(chain[0]));
  if (state.source && head !== state.source)
    throw new ReleaseError(
      "The source branch advanced. Start a new release to verify the new commit."
    );
  state.source = head;
  if (!full && configured.indexOf(state.mode) > 0) {
    const source = await fetchHead(root, branch(configured[configured.indexOf(state.mode) - 1]));
    if (!git(root, "log", "--format=%T", source).split("\n").includes(tree(root, head)))
      throw new ReleaseError("This branch has no matching source tree on the preceding branch.");
  }
  let sha = head;
  for (const [index, name] of chain.entries()) {
    const previous = state.deployments[name];
    let pr = previous?.pr;
    if (index > 0) {
      save(`${name}.promotion`);
      const result = await promote(root, branch(chain[index - 1]), sha, branch(name));
      sha = result.sha;
      pr = result.url ?? pr;
    }
    if (previous && previous.sha !== sha)
      throw new ReleaseError(`${name} changed. Start a new release.`);
    save(`${name}.checkout`);
    await checkout(root, sha, async (dir) => {
      if (deploymentChain(dir).join() !== configured.join())
        throw new ReleaseError("Local and committed deployment modes or environments differ.");
      if (index === 0) preflight(dir, chain, files);
      const contents = files.get(name) as string;
      const target = targetFor(dir, name, contents);
      if (previous && (previous.fingerprint !== target.fingerprint || previous.app !== target.app))
        throw new ReleaseError(`${name} inputs changed. Start a new release.`);
      const record = previous ?? {
        sha,
        app: target.app,
        pr,
        label: `m5k-${sha.slice(0, 12)}-${randomUUID()}`,
        fingerprint: target.fingerprint,
      };
      state.deployments[name] = record;
      save(`${name}.install`);
      if (
        !record.deployed ||
        target.scripts[`app:readiness:${name}`] ||
        target.scripts[`app:preflight:${name}`]
      )
        await retry(() => command(dir, "pnpm", ["install", "--frozen-lockfile"]));
      verifyDestination(dir, target.file);
      const file = join(dir, target.file);
      writeFileSync(file, contents, { mode: 0o600, flag: "wx" });
      try {
        if (git(dir, "status", "--porcelain"))
          throw new ReleaseError("Installation changed the release checkout.");
        await deploy(dir, target, record, save);
      } finally {
        rmSync(file, { force: true });
      }
    });
  }
  save("complete");
}

// One journal per repository, shared by linked worktrees and excluded from builds.
export async function release(root: string, mode: string) {
  const chain = deploymentChain(root);
  if (mode === "doctor") {
    preflight(root, chain, new Map(chain.map((name) => [name, environmentFile(root, name)])));
    return { stage: "validated", environments: chain };
  }
  const path = join(
    git(root, "rev-parse", "--path-format=absolute", "--git-common-dir"),
    "m5kdev-release.json"
  );
  function read(): Release {
    if (!existsSync(path)) throw new ReleaseError("No previous local release.");
    return JSON.parse(readFileSync(path, "utf8"));
  }
  if (mode === "status") return report(read());
  if (![...chain, "full", "resume"].includes(mode))
    throw new ReleaseError(`Use ${chain.join(", ")}, full, doctor, status or resume.`);
  const lock = `${path}.lock`;
  try {
    writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
  } catch {
    throw new ReleaseError(`Check the running release before removing ${lock}.`);
  }
  try {
    const state: Release = mode === "resume" ? read() : { mode, stage: "start", deployments: {} };
    delete state.failure;
    state.timings ??= [];
    const timings = state.timings;
    const previous = timings.at(-1);
    if (previous && !previous.outcome) previous.outcome = "interrupted";
    let active: Timing | undefined;
    let start = 0;
    const save: Save = (stage, previousOutcome) => {
      const now = performance.now();
      if (active) {
        active.elapsedMs = Math.round(now - start);
        active.outcome = state.failure || previousOutcome ? "failed" : "completed";
      }
      if (!state.failure && stage !== "complete") {
        start = now;
        active = { stage, startedAt: new Date().toISOString() };
        timings.push(active);
      }
      console.error(stage);
      state.stage = stage;
      writeFileSync(`${path}.tmp`, JSON.stringify(state), { mode: 0o600 });
      renameSync(`${path}.tmp`, path);
    };
    try {
      await execute(root, state, save);
    } catch (error) {
      const failure =
        error instanceof ReleaseError
          ? error
          : new ReleaseError(
              "Check the release inputs and command responses.",
              false,
              "configuration"
            );
      failure.stage = state.stage;
      state.failure = { category: failure.category, message: failure.message };
      save(state.stage);
      throw failure;
    }
    return report(state);
  } finally {
    rmSync(lock, { force: true });
  }
}
