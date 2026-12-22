import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync } from "node:fs";
import { delimiter, dirname, isAbsolute, join } from "node:path";

// Use the first executable on the operator's PATH. Never silently change installations.
function pinFly() {
  const name = process.platform === "win32" ? "fly.exe" : "fly";
  const binary = (process.env.PATH ?? "")
    .split(delimiter)
    .filter(isAbsolute)
    .map((dir) => join(dir, name))
    .find((path) => {
      try {
        accessSync(path, constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });
  const result = binary && spawnSync(binary, ["version"], { encoding: "utf8", timeout: 5000 });
  const version =
    result?.status === 0 && result.stdout.match(/^fly(?:ctl)? v(\d+)\.(\d+)\.(\d+)(?:\s|$)/);
  // 0.5.31 is the tested floor for staging quoted dotenv values.
  if (
    !version ||
    (+version[1] === 0 && (+version[2] < 5 || (+version[2] === 5 && +version[3] < 31)))
  ) {
    console.error(`Use stable Fly CLI >= 0.5.31. Check PATH (selected ${binary ?? "none"}).`);
    process.exit(1);
  }
  console.error(`Fly ${version.slice(1).join(".")} at ${binary}`);
  process.env.M5KDEV_FLY_BIN = binary;
  process.env.PATH = dirname(binary) + delimiter + process.env.PATH;
}

function run(args) {
  const result = spawnSync("pnpm", args, { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!["status", "migrations"].includes(process.argv[2])) pinFly();

if (!existsSync("node_modules/.bin/m5kdev-app-release")) {
  run(["install", "--frozen-lockfile"]);
}
if (process.argv[2] === "migrations") {
  run(["exec", "node", "scripts/release-migrations.mjs"]);
} else {
  // Hooks run in detached checkouts. Resolve other environments as the caller did.
  process.env.M5KDEV_RELEASE_ROOT = process.cwd();
  run(["exec", "m5kdev-app-release", ...process.argv.slice(2)]);
}
