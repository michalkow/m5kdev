#!/usr/bin/env node
import { ReleaseError } from "./commands";
import { release } from "./runner";

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1) throw new ReleaseError("Use one environment or release command at a time.");
  console.log(JSON.stringify(await release(process.cwd(), args[0] ?? "development"), null, 2));
}
main().catch((error) => {
  console.error(
    JSON.stringify({
      status: "failed",
      stage: error instanceof ReleaseError ? error.stage : undefined,
      category: error instanceof ReleaseError ? error.category : "configuration",
      message:
        error instanceof ReleaseError
          ? error.message
          : "Check the managed app configuration, release journal and command responses.",
    })
  );
  process.exitCode = 1;
});
