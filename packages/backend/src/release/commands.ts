import { spawnSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

export class ReleaseError extends Error {
  stage?: string;
  constructor(
    message: string,
    readonly transient = false,
    readonly category = transient ? "transport" : "validation"
  ) {
    super(message);
  }
}

// Never echo subprocess output. Fly and application hooks can include credentials.
export function command(
  cwd: string,
  tool: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env
) {
  const executable = tool === "fly" ? (env.M5KDEV_FLY_BIN ?? tool) : tool;
  const result = spawnSync(executable, args, {
    cwd,
    env: { ...env, GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1" },
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    timeout: tool === "pnpm" ? 20 * 60_000 : 60_000,
  });
  if (result.status === 0) return result.stdout.trim();
  if (result.error && "code" in result.error && result.error.code === "ENOENT")
    throw new ReleaseError(`Install ${tool} and make it available on PATH.`);
  const output = `${result.stderr}\n${result.stdout}`;
  const name = `${tool} ${args[0]}`;
  if (/couldn.t find remote ref/i.test(output))
    throw new ReleaseError(
      "Missing remote branch. Check origin and the configured deployment branches.",
      false,
      "branch"
    );
  if (/could not find app|app not found|app .* does not exist/i.test(output))
    throw new ReleaseError("Check the Fly app name and access for this environment.", false, "app");
  if (/Deployment database readiness failed/i.test(output))
    throw new ReleaseError("The deployment readiness probe failed.", false, "readiness");
  const diagnostic = output.match(/[\w./-]+\.tsx?(?:\(\d+,\d+\)|:\d+:\d+)[:\s]*error TS\d+/)?.[0];
  if (diagnostic) throw new ReleaseError(`${name} failed: ${diagnostic}`, false, "compile");
  if (
    /unauthorized|forbidden|not authenticated|authentication failed|permission denied|invalid token/i.test(
      output
    )
  )
    throw new ReleaseError(`Check ${tool} credentials and access for ${name}.`, false, "auth");
  if (
    /quota (?:exceeded|limit)|billing (?:limit|issue|error)|rate limit|too many requests/i.test(
      output
    )
  )
    throw new ReleaseError(
      `${name} hit a provider limit. Check usage before resuming.`,
      false,
      "quota"
    );
  if (/ERR_PNPM_OUTDATED_LOCKFILE|frozen-lockfile.*out of date/i.test(output))
    throw new ReleaseError("The committed lockfile is stale. Fix it on main.", false, "lockfile");
  const transient =
    /connection reset by peer|ECONNRESET|ETIMEDOUT|EAI_AGAIN|i\/o timeout|TLS handshake timeout|unexpected EOF|stream error: stream ID|failed to connect to (?:the )?builder|\b(?:502 Bad Gateway|503 Service Unavailable|504 Gateway Timeout)\b/i.test(
      output
    );
  throw new ReleaseError(
    `${name} failed (${result.signal ?? result.status})${transient ? " after a network error" : ""}.`,
    transient,
    transient ? "transport" : "command"
  );
}

export async function retry<T>(action: () => T, wait = sleep) {
  for (let attempt = 1; ; attempt++) {
    try {
      return action();
    } catch (error) {
      if (!(error instanceof ReleaseError) || !error.transient || attempt >= 3) throw error;
      console.error(`${error.message} Retrying (${attempt + 1}/3).`);
      await wait(attempt * 5000);
    }
  }
}

export function git(root: string, ...args: string[]) {
  return command(root, "git", args);
}
