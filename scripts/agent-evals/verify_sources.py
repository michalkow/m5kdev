"""Confirm local event hashes against failed T3 calls. Never print raw history."""

import json
import sqlite3
from hashlib import sha256
from pathlib import Path

from mine import patterns
from run import LAB, PROJECTS, cases


def verify():
    local = LAB / "private/original-cases.json"
    overrides = (
        {c["id"]: c["source"] for c in json.loads(local.read_text())}
        if local.exists()
        else {}
    )
    events = {}
    for case in cases():
        source = overrides.get(case["id"], case["source"])
        if "event" in source:
            events[source["event"]] = dict(case, source=source)
    if not events:
        print("No private event identifiers configured")
        return
    database = Path.home() / ".t3/userdata/statev2.sqlite"
    db = sqlite3.connect(database.as_uri() + "?mode=ro", uri=True)
    for event, kind, date, path, body in db.execute("""
        SELECT i.turn_item_id,i.type,i.updated_at,p.workspace_root,i.payload_json
        FROM orchestration_v2_projection_turn_items i
        JOIN orchestration_v2_projection_threads t ON i.thread_id=t.thread_id
        JOIN projection_projects p ON t.project_id=p.project_id
        WHERE i.status='failed' AND t.deleted_at IS NULL
          AND i.type IN ('command_execution','dynamic_tool')
    """):
        key = sha256(event.encode()).hexdigest()[:16]
        if key not in events:
            continue
        case = events.pop(key)
        info = case["source"]
        output = str(json.loads(body).get("output") or "")
        signal = {"publish": "behind", "module": "server-types"}.get(
            case["signal"], case["signal"]
        )
        if (Path(path).name, kind, date[:10]) != (
            case["repo"],
            info["type"],
            info["date"],
        ) or not patterns[signal].search(output):
            raise ValueError(f"History mismatch for {case['id']}")
        print(case["id"], "verified")
    db.close()
    if events:
        raise ValueError(
            "Missing evidence for " + ", ".join(c["id"] for c in events.values())
        )
    for c in cases():
        if "control" in c["source"]:
            workflow = PROJECTS / c["repo"] / c["source"]["control"]
            if '.head.ref == "main"' not in workflow.read_text():
                raise ValueError(
                    "Recheck promotion control against the current workflow"
                )
            print(c["id"], "workflow control")


if __name__ == "__main__":
    verify()
