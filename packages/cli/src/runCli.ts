import { scaffoldProject } from "./create";
import { printDiagnosticReport, printVerificationChecks } from "./diagnostics";
import { diagnoseManagedRepo } from "./doctor";
import { initializeManagedRepo } from "./init";
import { parseDocumentationHosting, parseEnvironmentsAnswer, parsePlatform } from "./prompts";
import type { CreateCommandOptions } from "./types";
import { updateManagedRepo } from "./update";

interface ParsedCli {
  command?: string;
  directory?: string;
  help?: boolean;
  options: Record<string, string | boolean>;
}

const COMMANDS = new Set(["create", "init", "doctor", "update"]);
const STRING_FLAGS = new Set(["name", "description", "platform", "environments", "docs-host"]);
const BOOLEAN_FLAGS = new Set([
  "yes",
  "force",
  "skip-install",
  "skip-git",
  "with-test-harness",
  "dry-run",
  "json",
  "full",
  "local-deploy",
  "github-actions",
]);

export async function runCli(argv: readonly string[]): Promise<void> {
  const parsed = parseCli(argv);

  if (
    !parsed.command ||
    parsed.command === "--help" ||
    parsed.command === "-h" ||
    parsed.command === "help"
  ) {
    printHelp();
    return;
  }
  if (parsed.help) {
    printHelp(parsed.command);
    return;
  }

  switch (parsed.command) {
    case "create":
      await runCreate(parsed);
      return;
    case "init":
      await runInit(parsed);
      return;
    case "doctor":
      await runDoctor(parsed);
      return;
    case "update":
      await runUpdate(parsed);
      return;
    default:
      throw new Error(`Unknown command: ${parsed.command}`);
  }
}

async function runCreate(parsed: ParsedCli): Promise<void> {
  validateOptions(parsed, [
    "name",
    "docs-host",
    "local-deploy",
    "description",
    "platform",
    "environments",
    "with-test-harness",
    "yes",
    "force",
    "skip-install",
    "skip-git",
  ]);
  const options = toCreateCommandOptions(parsed);
  const result = await scaffoldProject(options);

  console.log("");
  console.log(`Scaffolded ${result.context.appName} in ${result.targetDirectory}`);
  console.log("");
  console.log("Next steps:");
  console.log(`  cd ${result.targetDirectory}`);
  if (options.skipInstall) console.log("  pnpm install");
  if (options.platform === "landing") {
    console.log("  pnpm dev");
  } else {
    console.log("  pnpm --filter ./apps/server drizzle:migrate");
    console.log("  pnpm dev");
  }
}

async function runInit(parsed: ParsedCli): Promise<void> {
  validateRepositoryCommand(parsed, ["yes", "force", "json"]);
  const json = Boolean(parsed.options.json);
  const result = await initializeManagedRepo({
    repoRoot: process.cwd(),
    yes: Boolean(parsed.options.yes),
    force: Boolean(parsed.options.force),
  });
  if (json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    printDiagnosticReport(result.report);
    console.log(
      result.initialized
        ? `Initialized .m5kdev.json at template ${result.state.template.version}.`
        : "Initialization was not applied."
    );
  }
  if (!result.initialized) process.exitCode = 1;
}

async function runDoctor(parsed: ParsedCli): Promise<void> {
  validateRepositoryCommand(parsed, ["full", "json"]);
  const report = await diagnoseManagedRepo({
    repoRoot: process.cwd(),
    full: Boolean(parsed.options.full),
  });
  if (parsed.options.json) console.log(JSON.stringify(report, null, 2));
  else printDiagnosticReport(report);
  if (!report.ok) process.exitCode = 1;
}

async function runUpdate(parsed: ParsedCli): Promise<void> {
  validateRepositoryCommand(parsed, [
    "dry-run",
    "skip-install",
    "json",
    "platform",
    "environments",
    "local-deploy",
    "github-actions",
    "yes",
  ]);
  const environmentsOption = getStringOption(parsed.options, "environments");
  const platformOption = getStringOption(parsed.options, "platform");
  const platform = platformOption ? parsePlatform(platformOption) : undefined;
  if (platformOption && !platform) {
    throw new Error(`Invalid --platform "${platformOption}". Use web, expo, or both.`);
  }
  if (parsed.options["local-deploy"] && parsed.options["github-actions"]) {
    throw new Error("Choose either --local-deploy or --github-actions.");
  }
  const result = await updateManagedRepo({
    localDeploy: parsed.options["local-deploy"]
      ? true
      : parsed.options["github-actions"]
        ? false
        : undefined,
    repoRoot: process.cwd(),
    dryRun: Boolean(parsed.options["dry-run"]),
    skipInstall: Boolean(parsed.options["skip-install"]),
    yes: Boolean(parsed.options.yes),
    platform,
    environments: environmentsOption ? parseEnvironmentsAnswer(environmentsOption) : undefined,
  });
  if (parsed.options.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log("Preflight diagnostics (before template changes):");
    printDiagnosticReport(result.preflight);
    const blockedBeforeApplication =
      result.conflicts.length > 0 ||
      result.verification.some((check) => check.id === "preflight" && check.status === "blocked");
    const action = blockedBeforeApplication
      ? "Blocked"
      : result.dryRun
        ? "Planned"
        : result.applied
          ? "Applied"
          : "Blocked";
    console.log(`${action} template update ${result.fromVersion} -> ${result.targetVersion}.`);
    for (const change of result.changes) {
      console.log(`  ${change.kind.padEnd(6)} ${change.path} — ${change.reason}`);
    }
    for (const conflict of result.conflicts) {
      console.log(`  conflict ${conflict.path} — ${conflict.reason}`);
    }
    if (result.migrations.length > 0) console.log(`Migrations: ${result.migrations.join(", ")}`);
    if (result.installRequired)
      console.log(
        result.dependenciesChanged
          ? "Dependencies changed. Run: pnpm install"
          : "Installation is outstanding. Run: pnpm install"
      );
    if (result.changes.length === 0 && result.conflicts.length === 0)
      console.log("Template sources are up to date; review upgrade verification separately.");
    if (result.postflight) {
      console.log("Post-application diagnostics:");
      printDiagnosticReport({ ...result.postflight, verification: [] });
    }
    console.log("Upgrade verification (template application alone is not a working upgrade):");
    printVerificationChecks(result.verification);
  }
  if (
    result.conflicts.length > 0 ||
    result.verification.some((check) => check.status === "blocked")
  )
    process.exitCode = 1;
}

export function parseCli(argv: readonly string[]): ParsedCli {
  const normalizedArgv = normalizeCliArgv(argv);
  const [command, ...rest] = normalizedArgv;
  const options: Record<string, string | boolean> = {};
  let directory: string | undefined;
  let help = false;

  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index];
    if (token === "--help" || token === "-h") {
      help = true;
      continue;
    }
    if (!token.startsWith("--")) {
      if (directory) throw new Error(`Unexpected positional argument: ${token}`);
      directory = token;
      continue;
    }

    const [rawKey, inlineValue] = token.slice(2).split("=", 2);
    if (BOOLEAN_FLAGS.has(rawKey)) {
      if (inlineValue !== undefined) throw new Error(`--${rawKey} does not accept a value.`);
      options[rawKey] = true;
      continue;
    }
    if (!STRING_FLAGS.has(rawKey)) throw new Error(`Unknown option: --${rawKey}`);

    const nextValue = inlineValue ?? rest[index + 1];
    if (!nextValue || nextValue.startsWith("--")) throw new Error(`Missing value for --${rawKey}`);
    options[rawKey] = nextValue;
    if (inlineValue === undefined) index += 1;
  }
  return { command, directory, help, options };
}

function normalizeCliArgv(argv: readonly string[]): readonly string[] {
  const [firstToken] = argv;
  if (!firstToken || COMMANDS.has(firstToken) || firstToken === "--help" || firstToken === "-h")
    return argv;
  if (firstToken === "help") return ["--help"];
  return ["create", ...argv];
}

function validateRepositoryCommand(parsed: ParsedCli, allowedOptions: readonly string[]): void {
  if (parsed.directory)
    throw new Error(
      `${parsed.command} operates on the current directory and accepts no directory argument.`
    );
  validateOptions(parsed, allowedOptions);
}

function validateOptions(parsed: ParsedCli, allowedOptions: readonly string[]): void {
  const allowed = new Set(allowedOptions);
  for (const option of Object.keys(parsed.options)) {
    if (!allowed.has(option))
      throw new Error(`--${option} is not valid for m5kdev ${parsed.command}.`);
  }
}

function toCreateCommandOptions(parsed: ParsedCli): CreateCommandOptions {
  const platformOption = getStringOption(parsed.options, "platform");
  const platform = platformOption ? parsePlatform(platformOption) : undefined;
  if (platformOption && !platform) {
    throw new Error(`Invalid --platform "${platformOption}". Use web, expo, both, or landing.`);
  }
  const docsHostingOption = getStringOption(parsed.options, "docs-host");
  const environmentsOption = getStringOption(parsed.options, "environments");
  return {
    targetDirectory: parsed.directory,
    localDeploy: Boolean(parsed.options["local-deploy"]),
    docsHosting: docsHostingOption ? parseDocumentationHosting(docsHostingOption) : undefined,
    appName: getStringOption(parsed.options, "name"),
    appDescription: getStringOption(parsed.options, "description"),
    platform,
    testHarness: parsed.options["with-test-harness"] ? true : undefined,
    environments: environmentsOption ? parseEnvironmentsAnswer(environmentsOption) : undefined,
    yes: Boolean(parsed.options.yes),
    force: Boolean(parsed.options.force),
    skipInstall: Boolean(parsed.options["skip-install"]),
    skipGit: Boolean(parsed.options["skip-git"]),
  };
}

function getStringOption(
  options: Record<string, string | boolean>,
  key: string
): string | undefined {
  const value = options[key];
  return typeof value === "string" ? value : undefined;
}

function printHelp(command?: string): void {
  console.log("m5kdev");
  console.log("");
  if (!command) {
    console.log("Usage:");
    console.log("  pnpm dlx create-m5kdev@<version> [directory] [create options]");
    console.log("  pnpm dlx create-m5kdev@<version> init [--yes] [--force] [--json]");
    console.log("  pnpm dlx create-m5kdev@<version> doctor [--full] [--json]");
    console.log("  pnpm dlx create-m5kdev@<version> update [--dry-run] [--skip-install] [--json]");
    console.log("");
    console.log("Run m5kdev <command> --help for command options.");
    return;
  }
  console.log(`Usage: m5kdev ${command}${command === "create" ? " [directory]" : ""} [options]`);
  console.log("");
  if (command === "create") {
    console.log("  --name <value>           Set the app name");
    console.log("  --description <value>    Set the app description");
    console.log("  --platform <value>       web (default), expo, both, or landing");
    console.log("  --local-deploy           Use local product releases and omit GitHub Actions");
    console.log("  --docs-host <value>      landing (default), server, or standalone");
    console.log("  --with-test-harness      Include the e2e test harness");
    console.log(
      "  --environments <value>   Optional Deployment environments: staging, canary, both, or none"
    );
    console.log("  --yes                    Accept defaults for missing prompts");
    console.log("  --force                  Allow a non-empty directory");
    console.log("  --skip-install           Skip pnpm install");
    console.log("  --skip-git               Skip git init");
  } else if (command === "init") {
    console.log("  --yes                    Confirm non-interactively");
    console.log("  --force                  Replace existing managed state");
    console.log("  --json                   Emit machine-readable output");
  } else if (command === "doctor") {
    console.log(
      "  --full                   Run required typecheck/lint/build and configured docs build"
    );
    console.log("  --json                   Emit machine-readable output");
  } else if (command === "update") {
    console.log("  --dry-run                Build the complete plan without writes");
    console.log("  --platform <value>       landing-only escape hatch: web, expo, or both");
    console.log(
      "  --local-deploy           Switch to local releases and remove generated workflows"
    );
    console.log("  --github-actions         Restore generated GitHub Actions workflows");
    console.log("  --environments <value>   Add Deployment environments: staging, canary, or both");
    console.log("  --yes                    Skip module and e2e prompts for --platform");
    console.log("  --skip-install           Apply sources without pnpm install");
    console.log("  --json                   Emit machine-readable output");
  }
}
