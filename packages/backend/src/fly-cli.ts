import { FlyCommandError } from "./fly";

export function exitWithFlyError(error: unknown): never {
  if (error instanceof FlyCommandError) {
    if (error.message) console.error(error.message);
    process.exit(error.exitCode);
  }
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
