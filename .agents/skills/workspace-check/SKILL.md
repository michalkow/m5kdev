---
name: workspace-check
description: Check checkout state before resolving missing files, runtime errors, worktree setup or failed provider calls.
---

# Check the active checkout

Run `node scripts/workspace-check.mjs` from the repository root when that trusted framework checkout is available. Otherwise inspect the same facts locally. Check the active Node version against package.json, repository skills, required paths and branches in use. Keep configuration values private.

Use `rg --files <existing directory> -g '<pattern>'` or `find` with a quoted pattern. Check optional paths independently so a missing one cannot cancel required reads.

Use the Node version required by the root manifest before starting pnpm, even if a legacy release changed PATH. Prefer python3 for Python scripts. Inspect other branches with git diff or git show, preserving each checkout.

## Running the checks

Before a command that depends on the runtime, a shell pattern or an optional file, check the proposed command locally when the helpers are available.

```sh
node scripts/workspace-check.mjs | node scripts/check-operation.mjs 'ls src/*.ts'
```

Replace the example with the literal proposed command, quoted without secrets. Resolve warnings before running it. The checker only inspects text. A clean result still requires verifying the actual command.
