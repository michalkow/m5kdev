import { spawnSync } from "node:child_process";

export function run(args, env = {}) {
  const result = spawnSync(args[0], args.slice(1), {
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

export function buildExperiencePackages() {
  for (const name of ["commons", "backend", "frontend", "web-ui"])
    run(["pnpm", "--filter", `@m5kdev/${name}`, "build"]);
}
