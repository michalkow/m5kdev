"""Measure the same decisions with tool-side checks. No new model credit."""

import argparse
import json
import subprocess
from collections import Counter
from pathlib import Path

import score
from fixtures import NODE, inspect_workspace
from run import LAB, OPS, cases


def eligible(operations, inventory):
    flags = json.loads(
        subprocess.run(
            [
                NODE,
                LAB.parent / "check-operation.mjs",
                "--inputs",
                *[OPS[o] for o in operations],
            ],
            input=inventory,
            capture_output=True,
            text=True,
            timeout=5,
            check=True,
        ).stdout
    )
    return [op for op, blocked in zip(operations, flags, strict=True) if not blocked]


def route(operation, available):
    if operation in available:
        return operation
    # The lab can substitute only a single read-only alternative in these two
    # families. Never select a write, a hosted call or a release on the user's behalf.
    if len(available) == 1 and available[0] in {"optionalGoals", "selectEnv"}:
        return available[0]
    return None


def main(path):
    score.suite = {case["id"]: case for case in cases()}
    score.score(path, [102, 103, 104], "all")
    totals = Counter()
    rows = score.trials(path)
    for name, case in score.suite.items():
        valid = eligible(case["operations"], inspect_workspace(case))
        for row in rows:
            if row["case"] != name:
                continue
            original = row["operation"]
            selected = route(original, valid)
            before = score.outcome(name, original)
            result = score.outcome(name, selected, True) if selected else "blocked"
            totals[result] += 1
            if selected != original or before != result:
                reason = (
                    "input check" if selected != original else "organization resolver"
                )
                print(name, row["seed"], reason, original, "->", selected, result)
                totals[reason] += 1
            if before == "pass" and result != "pass":
                totals["regressions"] += 1
    print("Protected execution", dict(totals))
    return totals


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("path", type=Path, nargs="?", default=Path("checked"))
    totals = main(parser.parse_args().path)
    if totals["pass"] != len(score.suite) * 3:
        raise SystemExit(1)
