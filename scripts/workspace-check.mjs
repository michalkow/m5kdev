// Run from the checkout being diagnosed. Report presence only, never dotenv contents.
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

function fileStatus(path) {
  let prefix = ".";
  for (const component of path.split("/")) {
    prefix = join(prefix, component);
    let stat;
    try {
      stat = lstatSync(prefix);
    } catch (error) {
      if (error.code === "ENOENT") return "absent";
      throw error;
    }
    if (stat.isSymbolicLink()) return "symlink";
    if (prefix === path)
      return stat.isFile() ? "present" : stat.isDirectory() ? "directory" : "not a file";
    if (!stat.isDirectory()) return "invalid parent";
  }
}

const root = JSON.parse(readFileSync("package.json", "utf8"));
const paths = [
  "PROJECT.md",
  "apps/shared/.env",
  "apps/shared/.env.development",
  "apps/server/dist/types/src/types.d.ts",
];
const files = Object.fromEntries(paths.map((path) => [path, fileStatus(path)]));
const skills =
  fileStatus(".agents/skills") === "directory"
    ? readdirSync(".agents/skills")
        .filter(
          (name) =>
            /^[a-z0-9-]+$/.test(name) && fileStatus(`.agents/skills/${name}/SKILL.md`) === "present"
        )
        .sort()
    : [];
const result = {
  node: process.version,
  engines: root.engines?.node ?? "unspecified",
  packageManager: root.packageManager ?? "unspecified",
  files,
  repositorySkills: skills,
};
if (existsSync(".git")) {
  const worktrees = execFileSync("git", ["worktree", "list", "--porcelain"], { encoding: "utf8" });
  result.checkedOutBranches = [...worktrees.matchAll(/^branch refs\/heads\/(.+)$/gm)].map(
    (match) => match[1]
  );
}
console.log(JSON.stringify(result, null, 2));
