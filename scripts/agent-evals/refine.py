"""Re-run only changed prompts. Record exactly which trial decisions were reused."""

import hashlib
import json
import sys

from run import cases, choose, messages
from score import trials


def refine(path):
    suite = {c["id"]: c for c in cases()}
    for trial in trials(path):
        case = suite[trial["case"]]
        prompt, _ = messages(case, "files", trial["seed"])
        digest = hashlib.sha256(json.dumps(prompt).encode()).hexdigest()[:16]
        if trial["arm"] != "checked":
            raise ValueError("Expected the checked run")
        if digest == trial["prompt"]:
            trial.update(arm="files", reused="checked")
        else:
            trial = choose(case, "files", trial["seed"], trial["model"])
        print(json.dumps(trial), flush=True)


if __name__ == "__main__":
    from pathlib import Path

    refine(Path(sys.argv[1]) if len(sys.argv) > 1 else Path("checked"))
