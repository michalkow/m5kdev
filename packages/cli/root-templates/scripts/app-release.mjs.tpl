import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

function run(args) {
  const result = spawnSync("pnpm", args, { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!existsSync("node_modules/.bin/m5kdev-app-release")) {
  run(["install", "--frozen-lockfile"]);
}
run(["exec", "m5kdev-app-release", ...process.argv.slice(2)]);
