import { spawnSync } from "node:child_process";

// Explicit loopback destinations only; never inherit a consuming app's hosted env file.
for (const name of ["TEST_DATABASE_URL", "TEST_REDIS_URL"]) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must name explicitly owned disposable local infrastructure`);
  const target = new URL(value);
  const protocols = name === "TEST_DATABASE_URL" ? ["postgres:", "postgresql:"] : ["redis:"];
  if (!protocols.includes(target.protocol)) throw new Error(`${name} has an unsupported protocol`);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(target.hostname))
    throw new Error(`${name} must use a loopback host`);
  if (
    name === "TEST_DATABASE_URL" &&
    ["host", "hostaddr", "service"].some((key) => target.searchParams.has(key))
  )
    throw new Error("Database URL must not override its loopback host");
}
function run(args, extra = {}) {
  const result = spawnSync(args[0], args.slice(1), {
    stdio: "inherit",
    env: { ...process.env, ...extra },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
if (!process.argv.includes("--built")) {
  for (const name of ["commons", "backend", "frontend", "web-ui"])
    run(["pnpm", "--filter", `@m5kdev/${name}`, "build"]);
  run(["pnpm", "--filter", "@m5kdev/experience-reference", "build"]);
}
for (const topology of ["local", "shared"])
  run(
    [
      "pnpm",
      "--filter",
      "@m5kdev/experience-reference",
      "test",
      ...(process.argv.includes("--full") ? [] : ["--grep", "internal Test plans"]),
    ],
    {
      REFERENCE_TOPOLOGY: topology,
      REFERENCE_ARTIFACT_ROOT:
        process.env.REFERENCE_ARTIFACT_ROOT ?? "/tmp/m5kdev-test-plan-reference",
    }
  );
