"""Read-only local census. Export aggregate counts and opaque evidence locators only."""

import json
import re
import sqlite3
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path

HOME = Path.home()
from projects import REPOS

# Match concrete tool diagnostics. Ordinary nonzero greps and test failures are excluded.
SIGNALS = {
    "glob": r"(?m)^zsh:\d+: no matches found:",
    "path": r"(?m)^(?:cat|rg|sed|ls): [^\n]+: No such file or directory",
    "project": r"(?m)^cat: PROJECT\.md: No such file or directory",
    "skill": r"(?m)^(?:cat|sed|rg): .*?/heroui-react/SKILL.md: No such file",
    "runtime": r"ERROR: This version of pnpm requires at least Node.js",
    "python": r"pyenv: python: command not found|zsh:\d+: command not found: python\b",
    "worktree": r"fatal: .*already (?:used by worktree|checked out at)",
    "module": r"(?:Error: Cannot find module|Error \[ERR_MODULE_NOT_FOUND\])",
    "config": r"\[CONFIGURATION_VALUE_MISSING\] DATABASE_DIRECT_URL is required",
    "development": r"node: (?:apps|\.\.)/shared/\.env.development: not found",
    "org": r"Multiple organizations found. Please specify the org_id",
    "suspend": r"modifying the suspend interval is not permitted",
    "quota": r"NeonDbError: Server error \(HTTP status 402\)",
    "github": r"GitHub API error 40[34]:",
    "behind": r"lerna ERR! EBEHIND",
    "server-types": r"Cannot find module '@[^/]+/server/types'",
    "posthog-read": r"read posthog:(?://)?investigating-error-issue",
    "publish": r"npm ERR! Failed at the [^ ]+@.* publish script",
    "upgrade": r"Missing or invalid SERVER_USER_PASSWORD",
    "posthog": r"INVALID_ARGUMENT",
}
patterns = {k: re.compile(v) for k, v in SIGNALS.items()}
counts = Counter()
hits = defaultdict(set)
examples = {}
dates = []
sources = Counter()
skipped = Counter()


def project(path):
    return next(
        (r for r in REPOS if re.search(rf"(?:^|[-/]){re.escape(r)}(?:$|[-/])", path)),
        None,
    )


def observe(source, repo, session, event, output, tool="", date=""):
    for name, pattern in patterns.items():
        if name == "posthog" and "posthog" not in tool.lower():
            continue
        if pattern.search(output):
            key = (source, repo, name)
            counts[key] += 1
            hits[key].add(session)
            examples.setdefault(
                key, (date[:10], sha256(event.encode()).hexdigest()[:16])
            )


def t3():
    db = sqlite3.connect(
        (HOME / ".t3/userdata/statev2.sqlite").as_uri() + "?mode=ro", uri=True
    )
    projects = {
        i: Path(p).name
        for i, p in db.execute(
            "SELECT project_id,workspace_root FROM projection_projects"
        )
    }
    threads = {}
    for tid, pid, date in db.execute(
        "SELECT thread_id,project_id,created_at FROM orchestration_v2_projection_threads WHERE deleted_at IS NULL"
    ):
        sources["T3 visible"] += 1
        if projects.get(pid) in REPOS:
            threads[tid] = projects[pid]
            dates.append(date[:10])
            sources["T3/" + projects[pid]] += 1
    for tid, kind, event, data, date in db.execute(
        """SELECT thread_id,type,turn_item_id,payload_json,updated_at
           FROM orchestration_v2_projection_turn_items WHERE status='failed'
           AND type IN ('command_execution','dynamic_tool') ORDER BY rowid"""
    ):
        if tid in threads:
            d = json.loads(data)
            sources["T3 failed " + kind] += 1
            if "posthog" in d.get("toolName", "") and "INVALID_ARGUMENT" in str(
                d.get("output")
            ):
                observe(
                    "T3", threads[tid], tid, event, str(d.get("input") or {}), date=date
                )
            observe(
                "T3",
                threads[tid],
                tid,
                event,
                str(d.get("output") or ""),
                d.get("toolName", ""),
                date,
            )
    for tid, data in db.execute(
        "SELECT thread_id,payload_json FROM orchestration_v2_projection_messages WHERE role='user'"
    ):
        if tid in threads:
            msg = json.loads(data)
            if msg.get("createdBy") == "user":
                sources["T3 user messages"] += 1
                if re.search(
                    r"\$retro\b|\bstill\b|wrong (?:place|n file|branch)|you forgot|you missed|why did you|nie działa|nadal ",
                    msg["text"],
                    re.I,
                ):
                    sources["T3 correction/retro leads"] += 1
    db.close()


def providers():
    from compression import zstd

    for source, glob in [
        ("Codex", ".codex/*sessions/**/*.jsonl*"),
        ("Claude", ".claude/projects/**/*.jsonl"),
        ("Cursor", ".cursor/projects/*/agent-transcripts/**/*.jsonl"),
    ]:
        for f in sorted(HOME.glob(glob)):
            repo = project(str(f.parent))
            if source != "Codex" and not repo:
                continue
            try:
                with zstd.open(f, "rt") if f.suffix == ".zst" else f.open() as stream:
                    if source == "Codex":
                        repo = project(
                            json.loads(next(stream))["payload"].get("cwd", "")
                        )
                        if not repo:
                            continue
                    sources[source + "/" + repo] += 1
                    previous = None
                    for n, line in enumerate(stream):
                        if (
                            source == "Codex"
                            and 'tool_call_output"' not in line
                            and '"function_call_output"' not in line
                        ):
                            continue
                        entry = json.loads(line)
                        if source == "Codex":
                            d = entry["payload"]
                            if d.get("type") in (
                                "function_call_output",
                                "custom_tool_call_output",
                            ):
                                sources["Codex tool outputs"] += 1
                                data = d.get("output", "")
                                if isinstance(data, list):
                                    data = "\n".join(
                                        b.get("text", "")
                                        for b in data
                                        if isinstance(b, dict)
                                    )
                                observe(
                                    source,
                                    repo,
                                    f.name,
                                    d.get("call_id") or str(n),
                                    str(data),
                                    date=entry.get("timestamp", ""),
                                )
                        else:
                            for block in (entry.get("message") or {}).get(
                                "content", []
                            ):
                                if not isinstance(block, dict):
                                    continue
                                if block.get("type") == "tool_use":
                                    sources[source + " calls"] += 1
                                    action = (block.get("name"), block.get("input"))
                                    if previous == action:
                                        sources[
                                            source + " identical adjacent calls"
                                        ] += 1
                                    previous = action
                                if block.get("type") == "tool_result":
                                    sources[source + " outputs"] += 1
                                    data = block.get("content", "")
                                    if isinstance(data, list):
                                        data = "\n".join(
                                            b.get("text", "")
                                            for b in data
                                            if isinstance(b, dict)
                                        )
                                    observe(
                                        source,
                                        repo,
                                        f.name,
                                        block.get("tool_use_id") or str(n),
                                        str(data),
                                        date=entry.get("timestamp", ""),
                                    )
            except (OSError, ValueError, StopIteration, KeyError, zstd.ZstdError):
                skipped[source] += 1


if __name__ == "__main__":
    t3()
    providers()
    print(
        json.dumps(
            {
                "coverage": dict(sorted(sources.items())),
                "skipped": dict(skipped),
                "T3 creation range": [min(dates), max(dates)],
                "columns": [
                    "source",
                    "project",
                    "signal",
                    "matches",
                    "distinct threads or files",
                    "example date",
                    "event hash",
                ],
                "signals": [
                    [*k, counts[k], len(hits[k]), *examples[k]] for k in sorted(counts)
                ],
            },
            indent=2,
        )
    )
