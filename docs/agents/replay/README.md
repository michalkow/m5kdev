# Agent decision fixtures

Run from the root of this checkout with the shared m5kdev lab available.

```sh
python3 scripts/agent-evals/score.py --repo m5kdev
```

This checks that the historical choices reproduce the recorded errors and that the same tasks have working alternatives. Edit [cases.json](cases.json) for the tasks. [AGENTS.baseline.md](AGENTS.baseline.md) preserves the original context excerpts. The current [workspace skill](../../../.agents/skills/workspace-check/SKILL.md) and [repository instructions](../../../AGENTS.md) supply the candidate guidance.

For fresh model trials and a multi-project comparison, see `m5kdev/scripts/agent-evals/README.md`. The lab uses synthetic worktrees and simulated hosted operations.

Regrade the saved model decisions from the repository root with the following command.

```sh
REPLAY_PROJECTS=m5kdev python3 scripts/agent-evals/compare.py
```
