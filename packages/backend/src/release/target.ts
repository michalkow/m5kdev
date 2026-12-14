import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { parse as parseEnv } from "dotenv";
import { parse as parseToml } from "smol-toml";
import { git, ReleaseError } from "./commands";

export const branch = (environment: string) =>
  environment === "development" ? "main" : environment;

export function deploymentChain(root: string): string[] {
  const state = JSON.parse(readFileSync(join(root, ".m5kdev.json"), "utf8"));
  const features: string[] = state.template.features;
  if (!features.includes("local-deploy"))
    throw new ReleaseError("This app uses GitHub Actions. Select local deployment first.");
  for (const ext of ["yml", "yaml"]) {
    if (existsSync(join(root, `.github/workflows/deploy-app.${ext}`)))
      throw new ReleaseError(
        "An app deployment workflow is still installed. Resolve deployment ownership before releasing."
      );
  }
  return [
    "development",
    ...["staging", "canary"].filter((e) => features.includes(`env-${e}`)),
    "production",
  ];
}

export function environmentFile(root: string, environment: string) {
  const file = `apps/shared/.env.${environment}`;
  const override = process.env[`M5KDEV_ENV_${environment.toUpperCase()}`];
  const primary = git(root, "worktree", "list", "--porcelain", "-z")
    .split("\0")[0]
    .slice("worktree ".length);
  const candidates = override ? [resolve(root, override)] : [join(root, file), join(primary, file)];
  const selected = candidates.find((path) => existsSync(path));
  if (!selected || !lstatSync(selected).isFile())
    throw new ReleaseError(`Missing ${file} for ${environment}. Checked ${candidates.join(", ")}.`);
  if (!override) git(selected === candidates[0] ? root : primary, "check-ignore", "-q", file);
  return readFileSync(selected, "utf8");
}

export function targetFor(root: string, environment: string, contents: string) {
  const config = `apps/shared/fly.${environment}.toml`;
  const file = `apps/shared/.env.${environment}`;
  const scripts = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).scripts;
  for (const action of ["deploy", "secrets"]) {
    const script = scripts[`app:${action}:${environment}`];
    if (!script) throw new ReleaseError(`Missing app:${action}:${environment}.`);
    for (const [, flag, value] of script.matchAll(/--(config|env)(?:=|\s+)(\S+)/g)) {
      if (value !== (flag === "env" ? file : config))
        throw new ReleaseError(`Unexpected --${flag} in app:${action}:${environment}.`);
    }
  }
  if (!existsSync(join(root, config)) || !existsSync(join(root, "apps/shared/Dockerfile")))
    throw new ReleaseError(`Check ${config} and apps/shared/Dockerfile.`);
  const toml = parseToml(readFileSync(join(root, config), "utf8"));
  const app = toml.app;
  if (typeof app !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(app))
    throw new ReleaseError(`Invalid Fly app in ${config}.`);
  const service = toml.http_service as
    | { auto_stop_machines?: string | boolean; min_machines_running?: number; checks?: unknown[] }
    | undefined;
  const min = service?.min_machines_running ?? 0;
  const env = parseEnv(contents);
  if (Boolean(env.POSTHOG_API_KEY?.trim()) !== Boolean(env.POSTHOG_PROJECT_ID?.trim()))
    throw new ReleaseError(`Set POSTHOG_API_KEY and POSTHOG_PROJECT_ID together in ${file}.`);
  const slug = JSON.parse(readFileSync(join(root, ".m5kdev.json"), "utf8")).template.context
    .appSlug;
  if (env.APP_ENV !== environment || env.APP_SLUG !== slug)
    throw new ReleaseError(`Check APP_ENV and APP_SLUG in ${file}.`);
  const missing = [
    "DATABASE_URL",
    "REDIS_URL",
    "BETTER_AUTH_SECRET",
    "VITE_APP_URL",
    "VITE_SERVER_URL",
  ].filter((key) => !env[key]?.trim());
  if (missing.length) throw new ReleaseError(`Missing ${missing.join(", ")} in ${file}.`);
  const url = URL.parse(env.VITE_SERVER_URL);
  if (url?.protocol !== "https:" || url.username || url.password || url.search || url.hash)
    throw new ReleaseError(`Expected an HTTPS server URL in ${file}.`);
  return {
    environment,
    file,
    app,
    scripts,
    min,
    checks: service?.checks?.length ?? 0,
    mayStop: min === 0 && [true, "stop", "suspend"].includes(service?.auto_stop_machines ?? false),
    healthUrl: new URL("/healthz", url),
    fingerprint: createHash("sha256").update(contents).digest("hex"),
  };
}
export type Target = ReturnType<typeof targetFor>;

// Never write secrets through a tracked file or a directory symlink.
export function verifyDestination(root: string, file: string) {
  if (
    realpathSync(join(root, "apps/shared")) !== join(realpathSync(root), "apps/shared") ||
    existsSync(join(root, file)) ||
    !readFileSync(join(root, ".dockerignore"), "utf8").split(/\r?\n/).includes("**/.env*")
  )
    throw new ReleaseError(`Unsafe destination or missing Docker exclusion for ${file}.`);
  git(root, "check-ignore", "-q", file);
}
