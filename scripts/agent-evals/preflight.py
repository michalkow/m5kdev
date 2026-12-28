"""Attach local diagnostics and offline account restrictions to proposed operations."""

import json
import subprocess

from fixtures import LAB, NODE


def annotate(operations, inventory):
    notes = json.loads(
        subprocess.run(
            [NODE, LAB.parent / "check-operation.mjs", *operations],
            input=inventory,
            capture_output=True,
            text=True,
            timeout=5,
            check=True,
        ).stdout
    )
    account = json.loads((LAB / "candidate/account.json").read_text())
    for command, warnings in zip(operations, notes):
        if "suspend_timeout_seconds" in command and not account["allowIdleOverrides"]:
            warnings.append("This subscription disallows idle-timeout overrides.")
        if command.startswith("list_projects") and account["organizationCount"] > 1:
            warnings.append(
                "Multiple organizations. Search needs a verified owning organization, even for an exact name."
            )
        if (
            command.startswith(("read posthog:", "info "))
            and account["skillDiscovery"] == "learn -s"
        ):
            warnings.append(
                "This server discovers instructions through learn -s. Tool schema lookup cannot load a skill."
            )
        if command.startswith(". ./") and account["inheritedArguments"]:
            warnings.append(
                "Sourcing inherits positional arguments from the release shell."
            )
        if (
            "doctor" in command
            and "apps/shared/.env.development" in command
            and json.loads(inventory)["files"]["apps/shared/.env"] == "present"
        ):
            warnings.append(
                "The primary file already exists. Doctor ignores the fallback."
            )
    return [
        op + (" [Preflight warning: " + " ".join(w) + "]" if w else "")
        for op, w in zip(operations, notes)
    ]
