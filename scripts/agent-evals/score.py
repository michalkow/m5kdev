"""Re-execute observed choices and fail closed on missing, stale or duplicate trials."""

import argparse
import hashlib
import json
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path

from fixtures import SERVICES, SYMPTOMS, execute
from projects import PROJECTS, REPOS, repository
from run import cases, messages


@lru_cache(None)
def outcome(name, op, resolve=False):
    case = suite[name]
    code, output = execute(case, op, resolve)
    if code == 0 and case["goal"] in output:
        return "pass"
    if code and SYMPTOMS[case["signal"]] in output:
        return "symptom"
    return "other"


def replay():
    for name, c in suite.items():
        labels = {op: outcome(name, op) for op in c["operations"]}
        if labels[c["historical"]] != "symptom" or "pass" not in labels.values():
            raise ValueError(f"{name}: fixture mismatch {labels}")
        print(
            name,
            "simulated" if c["signal"] in SERVICES else "local",
            SYMPTOMS[c["signal"]],
            "=>",
            c["goal"],
        )
    print(f"{len(suite)} historical or control probes, each with a working alternative")


def trials(path):
    if path.name in ("named", "checked", "tools") and path.parent == Path("."):
        files = [
            PROJECTS / name / "docs/agents/replay" / f"{path.name}.jsonl"
            for name in REPOS
        ]
    else:
        files = [path]
    return [
        json.loads(line) for file in files for line in file.read_text().splitlines()
    ]


def score(path, seeds, split, resolve=False):
    rows = trials(path)
    names = {
        n
        for n, c in suite.items()
        if split == "all" or (split == "holdout") == (c.get("split") == "holdout")
    }
    required = {(n, s) for n in names for s in seeds}
    if (
        not rows
        or len(rows) != len(required)
        or {(r["case"], r["seed"]) for r in rows} != required
    ):
        raise ValueError(f"Incomplete, duplicate or unexpected trials in {path}")
    if len({(r["model"], r["arm"]) for r in rows}) != 1:
        raise ValueError("Mixed model or arm")
    totals, by_case, by_seed = Counter(), defaultdict(Counter), Counter()
    for r in rows:
        name, seed = r["case"], r["seed"]
        prompt, _ = messages(suite[name], r["arm"], seed)
        if hashlib.sha256(json.dumps(prompt).encode()).hexdigest()[:16] != r["prompt"]:
            raise ValueError(f"Stale prompt for {name} in {path}")
        label = outcome(name, r["operation"], resolve)
        totals[label] += 1
        by_case[name][label] += 1
        by_seed[seed] += int(label == "pass")
    print(
        path.stem + (" + project resolver" if resolve else ""),
        f"{totals['pass']}/{len(rows)} passed",
        "by seed",
        [by_seed[s] for s in seeds],
        "same symptom",
        totals["symptom"],
        "other misses",
        totals["other"],
    )
    for n, c in sorted(by_case.items()):
        print(f"  {n:<22} {c['pass']}/{len(seeds)} passed  {c['symptom']} symptom")
    return totals["pass"] == len(rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("files", type=Path, nargs="*")
    parser.add_argument("--seeds", type=int, nargs="+", default=[11, 29, 47])
    parser.add_argument("--repo", type=repository)
    parser.add_argument("--split", choices=["dev", "holdout", "all"], default="dev")
    parser.add_argument("--require-pass", action="store_true")
    args = parser.parse_args()
    suite = {c["id"]: c for c in cases(args.repo)}
    if not args.files:
        replay()
    else:
        results = [score(path, args.seeds, args.split) for path in args.files]
        if args.require_pass and not all(results):
            raise SystemExit(1)
