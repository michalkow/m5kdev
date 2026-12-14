import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const apps = path.resolve(import.meta.dirname, "..");
const shared = ["constants", "schema", "types", "utils"];
const server = [
  ...shared,
  "module",
  "db",
  "dto",
  "repository",
  "service",
  "trpc",
  "router",
  "grants",
  "jobs",
  "tools",
  "providers",
  "middleware",
  "config",
  "mastra",
  "prompt",
];

const { values } = parseArgs({ options: { base: { type: "string" } } });
const baseline = new Set();
if (values.base !== undefined) {
  const paths = execFileSync(
    "git",
    [
      "ls-tree",
      "-rz",
      "--name-only",
      "--end-of-options",
      values.base,
      "--",
      "server/src/modules",
      "shared/src/modules",
    ],
    { cwd: apps, encoding: "utf8" }
  );
  for (const file of paths.split("\0")) baseline.add(file);
}

function validName(file, roles) {
  const [module, ...folders] = file.split("/");
  const name = folders.pop();
  if (!name?.startsWith(`${module}.`) || !name.endsWith(".ts")) return false;
  const parts = name.slice(module.length + 1, -3).split(".");
  if (parts.some((part) => !/^[\w-]+$/.test(part))) return false;
  const role = parts.pop();
  const folder = folders.join("/");
  if (role === "test") return folder === "" || folder === "tests";
  if (!roles.includes(role) || parts.length > 1) return false;
  if (role === "prompt" || (role === "utils" && parts[0] === "prompt")) {
    return roles === server && folder === "prompts";
  }
  return folder === "";
}

for (const [layer, roles] of Object.entries({ server, shared })) {
  const root = `${layer}/src/modules`;
  for (const entry of readdirSync(path.join(apps, root), {
    recursive: true,
    withFileTypes: true,
  })) {
    if (entry.isDirectory() || !/\.[cm]?[jt]sx?$/i.test(entry.name)) continue;
    const file = path
      .relative(path.join(apps, root), path.join(entry.parentPath, entry.name))
      .split(path.sep)
      .join("/");
    if (baseline.has(`${root}/${file}`) || validName(file, roles)) continue;
    console.error(`${root}/${file}: expected <module>[.<subject>].<role>.ts (see AGENTS.md)`);
    process.exitCode = 1;
  }
}
