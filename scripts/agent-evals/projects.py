"""Only include sibling repositories explicitly trusted by the operator."""

import os
import re
from pathlib import Path

LAB = Path(__file__).resolve().parent
PROJECTS = LAB.parents[2]
LOCAL = LAB / "projects.local"


def repository(name):
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_.-]*", name):
        raise ValueError(f"Expected a sibling checkout name, got {name!r}")
    return name


default = LOCAL.read_text() if LOCAL.exists() else LAB.parents[1].name
REPOS = [
    repository(name) for name in os.environ.get("REPLAY_PROJECTS", default).split()
]
if not REPOS or len(set(REPOS)) != len(REPOS):
    raise ValueError("Provide one or more distinct trusted checkout names")
