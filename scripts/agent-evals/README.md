# Replay agent decisions

From this directory, reproduce past tooling failures in temporary workspaces and check whether an agent picks a working next step. The four framework examples cover zsh glob expansion, Node compatibility with pnpm, a branch in another worktree and a missing Python alias.

```sh
python3 score.py           # verify each failure and at least one successful alternative
python3 -m unittest        # test the harness
python3 compare.py         # regrade the saved baseline and candidate choices
python3 protected.py       # measure tool-side corrections separately
./run-all.sh               # run fresh local model trials in a new temporary directory
```

The first four commands use no model and require no conversation history. The reference environment is macOS with Git, zsh, ripgrep, Python 3.14 and Node 24. The runtime case also needs a local copy of pnpm 10.13.1 and existing Node 14 and 22 binaries. Set `PNPM_CJS`, `NODE14` and `NODE22` to their paths if they are outside the Corepack and nvm defaults in [fixtures.py](fixtures.py). The old binaries only run the version probe.

Fresh runs use Ollama at 127.0.0.1:11434 and the locally installed gemma4:12b model. Use `MODEL` to select another local model with structured output. Only use trusted checkouts and a local model. The lab passes excerpts of repository instructions to the model.

## Add a project

By default the lab only uses the current framework checkout. Set `REPLAY_PROJECTS` to a space-separated list of trusted sibling checkout names, or put those names in the ignored `projects.local` file. For example, with a sibling app named sample-app that has its own cases, run the following from this directory.

```sh
REPLAY_PROJECTS="m5kdev sample-app" python3 score.py
python3 score.py --repo sample-app
```

Use [the framework examples](../../docs/agents/replay/) as a starting point. Each repository owns its tasks, original instruction excerpts and saved model decisions. Keep case IDs unique across the selected checkouts. Add the `Workspace checks` routing section to the root AGENTS.md and the workspace-check skill to the local skill directory. A project may override an operation's display text with a case's `descriptions` object.

Only enable trusted projects. Some optional fixtures use the app's local TypeScript compiler, the framework CLI build, or the release project's shell dispatcher with a dummy password and stub worker. The release fixture needs local Lerna 3 dependencies and the Git revision specified by its case. Hosted operations use offline doubles.

## Change one variable

1. Edit [cases.json](../../docs/agents/replay/cases.json) to change a task, the offered operations, the historical action or the output required to pass. Keep these fixed while comparing tooling variants. Add new descriptions in [operations.json](operations.json) and bounded implementations in [fixtures.py](fixtures.py). Never run a shell command taken from model output or history.
2. Change [system instructions](candidate/system.md), [tool descriptions](candidate/tools.json), [offline capabilities](candidate/account.json), or the [workspace skill](../../.agents/skills/workspace-check/SKILL.md). Baseline instructions reconstruct working conventions. For the balanced runs the lab loads up to 1,400 characters of relevant repository context and injects the skill directly. The usage appendix is omitted because the harness supplies those results.
3. Reproduce the targeted symptom and the successful alternative with `python3 score.py`. Use the same model and seeds for both arms. Use three consecutive seeds starting at a multiple of three to place each of three operations in every position.

```sh
out=$(mktemp -d)
for arm in named tools checked; do
  python3 run.py "$arm" --split all --seeds 102 103 104 > "$out/$arm.jsonl"
done
python3 compare.py "$out/named.jsonl" "$out/checked.jsonl"
python3 protected.py "$out/checked.jsonl"
```

The named baseline asks for an operation by text. The tools arm adds the candidate guidance and checkout inventory. The checked arm also shows preflight warnings beside the choices. Each trial hides the historical action, grading criteria and source metadata. A pass requires a zero exit and the requested output. Repeated identical operations reuse the local execution result. Prompt hashes protect against stale evidence, including a different runtime in the inventory. Regenerate both sides after changing inputs. These scores measure a single bounded decision, not a complete coding task or skill discovery.

## Check proposed operations

Run the following from the framework root. Quote literal proposals and omit secrets.

```sh
node scripts/workspace-check.mjs | node scripts/check-operation.mjs 'pnpm --version' 'ls src/*.ts'
```

The inventory reports versions, file presence, skills and branch occupancy without reading dotenv values. The checker returns warnings in order and never executes the proposals. It handles common zsh and Node mistakes. It does not parse every shell construct or semver range.

In guarded replay, `--inputs` identifies missing literal inputs and environment templates used as runtime configuration. The lab allows substitution only for a sole remaining alternative in a small read-only allowlist. Other blocked operations stay blocked. The project resolver accepts complete, verified membership metadata on stdin, for example `{"search":"demo","complete":true,"memberships":[{"id":"org-a","projects":["demo"]}]}`. It returns read-only lookup arguments and rejects ambiguous or missing ownership. Count forced substitutions and resolved arguments separately from model successes.

## Optional local evidence

`python3 mine.py > history.json` reads local T3 SQLite data and selected Codex, Claude and Cursor sessions, including compressed JSONL. It emits aggregate matches and hashed locators. A signature is a lead. Logs can repeat prior errors, and provider records can overlap T3. `python3 verify_sources.py` checks configured private event hashes on the originating machine. Keep history exports, cross-project reports, local project lists and raw transcripts out of source control.
