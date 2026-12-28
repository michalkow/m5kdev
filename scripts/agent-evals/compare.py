"""Re-run the selected actions, validate the trial matrix and print paired changes."""

import argparse
from collections import Counter
from pathlib import Path

import score
from fixtures import SERVICES
from run import cases


def compare(before, after, seeds, split, resolve=False):
    score.suite = {c["id"]: c for c in cases()}
    trials = []
    for path in (before, after):
        score.score(path, seeds, split, resolve and bool(trials))
        trials.append({(r["case"], r["seed"]): r for r in score.trials(path)})
    groups = {}
    for key, first in trials[0].items():
        last = trials[1][key]
        if first["model"] != last["model"]:
            raise ValueError("Models differ")
        case = score.suite[key[0]]
        labels = [
            score.outcome(key[0], first["operation"]),
            score.outcome(key[0], last["operation"], resolve),
        ]
        for group in (
            "all",
            case.get("split", "dev"),
            "simulated" if case["signal"] in SERVICES else "local",
            case["repo"],
        ):
            counts = groups.setdefault(group, Counter())
            counts["n"] += 1
            counts["before"] += labels[0] == "pass"
            counts["after"] += labels[1] == "pass"
            counts["fixed"] += labels[0] != "pass" and labels[1] == "pass"
            counts["lost"] += labels[0] == "pass" and labels[1] != "pass"
    for group, g in groups.items():
        print(
            f"{group:12} {g['before']:2} -> {g['after']:2} / {g['n']:2}    fixed {g['fixed']}, regressed {g['lost']}"
        )
    return groups


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("before", type=Path, nargs="?", default=Path("named"))
    parser.add_argument("after", type=Path, nargs="?", default=Path("checked"))
    parser.add_argument("--seeds", type=int, nargs="+", default=[102, 103, 104])
    parser.add_argument("--split", choices=["all", "dev", "holdout"], default="all")
    parser.add_argument("--resolve-org", action="store_true")
    args = parser.parse_args()
    compare(args.before, args.after, args.seeds, args.split, args.resolve_org)
