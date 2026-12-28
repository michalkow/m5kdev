#!/usr/bin/env node
import { parseArgs } from "node:util";
import { runFlySecrets } from "./fly";
import { exitWithFlyError } from "./fly-cli";

function main(): void {
  const { values } = parseArgs({
    options: {
      config: { type: "string" },
      env: { type: "string" },
    },
  });

  if (!values.config || !values.env) {
    console.error("Usage: m5kdev-fly-secrets --config <fly.toml> --env <.env.production>");
    process.exit(1);
  }

  try {
    runFlySecrets({
      config: values.config,
      env: values.env,
    });
  } catch (error) {
    exitWithFlyError(error);
  }
}

main();
