import { setTimeout as sleep } from "node:timers/promises";
import { command, git, ReleaseError, retry } from "./commands";

export async function fetchHead(root: string, branch: string) {
  await retry(() =>
    git(
      root,
      "fetch",
      "--quiet",
      "--no-tags",
      "origin",
      `+refs/heads/${branch}:refs/remotes/origin/${branch}`
    )
  );
  return git(root, "rev-parse", `origin/${branch}`);
}

export function github(root: string) {
  const remote = git(root, "remote", "get-url", "origin");
  const match = remote.match(
    /^(?:https:\/\/github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([\w.-]+\/[\w.-]+?)(?:\.git)?$/i
  );
  if (!match) throw new ReleaseError("Full releases require a GitHub origin and the gh CLI.");
  return (...args: string[]) => command(root, "gh", [...args, "--repo", `github.com/${match[1]}`]);
}

export function tree(root: string, commit: string) {
  return git(root, "rev-parse", `${commit}^{tree}`);
}

export async function promote(root: string, source: string, sha: string, base: string) {
  const gh = github(root);
  const target = await fetchHead(root, base);
  const ancestor = git(root, "merge-base", sha, target);
  if (ancestor === sha) {
    if (tree(root, sha) !== tree(root, target))
      throw new ReleaseError(`${base} differs from tested ${source}.`);
    return { sha: target };
  }
  if ((await fetchHead(root, source)) !== sha)
    throw new ReleaseError(`${source} advanced. Start a new release.`);
  const existing = JSON.parse(
    await retry(() =>
      gh(
        "pr",
        "list",
        "--base",
        base,
        "--head",
        source,
        "--state",
        "open",
        "--json",
        "url,isCrossRepository"
      )
    )
  ).find((pr: { isCrossRepository: boolean }) => pr.isCrossRepository === false);
  const url: string =
    existing?.url ??
    gh(
      "pr",
      "create",
      "--base",
      base,
      "--head",
      source,
      "--title",
      `Release ${source} to ${base}`,
      "--body",
      git(root, "log", "-100", "--oneline", `${target}..${sha}`)
    );
  console.error(`Promotion ${url}`);
  const deadline = Date.now() + 15 * 60_000;
  while (true) {
    const pr = JSON.parse(
      await retry(() =>
        gh(
          "pr",
          "view",
          url,
          "--json",
          "headRefOid,headRefName,baseRefName,baseRefOid,isCrossRepository,mergeable,reviewDecision,isDraft,statusCheckRollup"
        )
      )
    );
    if (
      pr.headRefOid !== sha ||
      pr.baseRefOid !== target ||
      pr.isCrossRepository !== false ||
      pr.headRefName !== source ||
      pr.baseRefName !== base
    )
      throw new ReleaseError(`Promotion changed at ${url}. Recheck source and target.`);
    if (
      pr.isDraft ||
      pr.mergeable === "CONFLICTING" ||
      ["CHANGES_REQUESTED", "REVIEW_REQUIRED"].includes(pr.reviewDecision)
    )
      throw new ReleaseError(`Resolve conflicts, draft status or required reviews on ${url}.`);
    let waiting = pr.mergeable !== "MERGEABLE";
    for (const check of pr.statusCheckRollup ?? []) {
      const result = check.conclusion || check.state;
      if (
        [
          "FAILURE",
          "ERROR",
          "TIMED_OUT",
          "CANCELLED",
          "ACTION_REQUIRED",
          "STARTUP_FAILURE",
          "STALE",
        ].includes(result)
      )
        throw new ReleaseError(`A check failed on ${url}.`);
      if (!["SUCCESS", "SKIPPED", "NEUTRAL"].includes(result)) waiting = true;
    }
    if (!waiting) break;
    if (Date.now() > deadline)
      throw new ReleaseError(`Checks pending on ${url}. Resume when ready.`);
    await sleep(15_000);
  }
  // An empty check list is normal with Actions disabled. GitHub enforces branch rules.
  if (git(root, "merge-tree", "--write-tree", target, sha) !== tree(root, sha))
    throw new ReleaseError(`Promotion would change the tested source tree on ${url}.`);
  gh("pr", "merge", url, "--merge", "--match-head-commit", sha);
  const merged = await fetchHead(root, base);
  if (git(root, "rev-parse", `${merged}^2`) !== sha || tree(root, merged) !== tree(root, sha))
    throw new ReleaseError(`Expected the tested merge commit on ${base}. Check ${url}.`);
  return { sha: merged, url };
}
