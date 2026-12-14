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

function validName(file, layer) {
  const [module, ...folders] = file.split("/");
  const name = folders.pop();
  if (!name?.startsWith(`${module}.`) || !name.endsWith(".ts")) return false;
  const parts = name.slice(module.length + 1, -3).split(".");
  if (parts.some((part) => !/^[\w-]+$/.test(part))) return false;
  const folder = folders.join("/");
  if (parts.at(-1) === "test") {
    if (folder === "" || folder === "tests") return true;
    // Colocated prompt tests follow the same naming rules as the factory or helper.
    parts.pop();
  }
  const role = parts.pop();
  const roles = layer === "server" ? server : shared;
  if (!roles.includes(role) || parts.length > 1) return false;
  if (role === "prompt" || (role === "utils" && parts[0] === "prompt")) {
    return layer === "server" && folder === "prompts";
  }
  return folder === "";
}

for (const layer of ["server", "shared"]) {
  const root = `${layer}/src/modules`;
  const directory = path.join(apps, root);
  for (const entry of readdirSync(directory, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (entry.isDirectory() || !/\.[cm]?[jt]sx?$/i.test(entry.name)) continue;
    const file = path
      .relative(directory, path.join(entry.parentPath, entry.name))
      .split(path.sep)
      .join("/");
    if (baseline.has(`${root}/${file}`) || validName(file, layer)) continue;
    console.error(
      `${root}/${file}: expected <module>[.<subject>].<role>.ts. See AGENTS.md for roles and prompt folders.`
    );
    process.exitCode = 1;
  }
}
