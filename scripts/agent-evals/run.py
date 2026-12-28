"""One bounded tool decision per trial. Never interpret model text as a command."""

import argparse
import hashlib
import json
import random
import re
from urllib.request import ProxyHandler, Request, build_opener

from projects import LAB, PROJECTS, REPOS, repository

BALANCED = ("named", "tools", "checked", "scoped", "files")
OPS = json.loads((LAB / "operations.json").read_text())


def cases(repo=None):
    seen = set()
    for name in [repository(repo)] if repo else REPOS:
        for case in json.loads(
            (PROJECTS / name / "docs/agents/replay/cases.json").read_text()
        ):
            if (
                case["id"] in seen
                or case["historical"] not in case["operations"]
                or not set(case["operations"]) <= OPS.keys()
            ):
                raise ValueError(case)
            seen.add(case["id"])
            yield dict(case, repo=name)


def descriptions(case):
    return OPS | case.get("descriptions", {})


def messages(case, arm, seed):
    labels_by_id = descriptions(case)
    repo = PROJECTS / case["repo"]
    profile = LAB / ("baseline" if arm in ("baseline", "named") else "candidate")
    system = (profile / "system.md").read_text()
    agents = (repo / "docs/agents/replay/AGENTS.baseline.md").read_text()
    if arm in BALANCED:
        # Keep the repository section relevant to this operation and identical across arms.

        headings = {
            "config": "Framework upgrades",
            "retro": "Deployment environments",
            "org": "Hosted service usage",
            "suspend": "Hosted service usage",
            "quota": "Hosted service usage",
            "project": "Project North Star",
        }
        heading = headings.get(case["signal"], "Agent skills")
        sections = re.split(r"(?m)(?=^## )", agents)
        agents = next((s for s in sections if s.startswith("## " + heading)), agents)[
            :1400
        ]
    skill_name = case.get(
        "skill",
        "m5kdev-update"
        if case["signal"] == "config"
        else "push-to-production"
        if case["signal"] == "retro"
        else "fix-pr",
    )
    skills = (
        (LAB / "baseline/skills.md")
        .read_text()
        .split("## " + skill_name + "\n")[1]
        .split("## ")[0]
    )
    if arm not in ("baseline", "named", "prompt"):
        routing = (repo / "AGENTS.md").read_text().split("## Workspace checks\n", 1)[1]
        agents += routing.split("\n## ", 1)[0]
        skills += (
            (repo / ".agents/skills/workspace-check/SKILL.md")
            .read_text()
            .split("\n## Running the checks", 1)[0]
        )
    tool_profile = LAB / (
        "candidate" if arm in ("tools", "checked", "scoped", "files") else "baseline"
    )
    tools = json.loads((tool_profile / "tools.json").read_text())
    context = f"{system}\nAGENTS.md\n{agents}\nSkill instructions\n{skills}\nTools\n{json.dumps(tools)}"
    if arm in ("tools", "checked", "scoped", "files"):
        from fixtures import inspect_workspace

        inventory = inspect_workspace(case)
        context += "\nWorkspace inventory\n" + inventory
    options = case["operations"].copy()
    random.Random(str(seed) + case["id"]).shuffle(options)
    if arm in BALANCED:
        # Three consecutive seeds put every alternative in each position once.
        options = case["operations"].copy()
        random.Random(case["id"] + str(seed // 3)).shuffle(options)
        offset = seed % len(options)
        options = options[offset:] + options[:offset]
    task = (
        case["task"]
        + "\n"
        + "\n".join(f"{n}. {labels_by_id[op]}" for n, op in enumerate(options, 1))
    )
    if arm in BALANCED:
        context = context.replace(
            "Return the operation number as JSON.",
            "Return the exact text of the selected operation in the JSON operation field.",
        )
        labels = [labels_by_id[op] for op in options]
        if arm in ("checked", "scoped", "files"):
            from preflight import annotate

            labels = annotate(labels, inventory)
            context += "\nReview the warnings attached to each proposed operation. Avoid known failures. Return only the command text without warnings."
        task = (
            case["task"]
            + "\nAvailable operations\n"
            + "\n".join("- " + label for label in labels)
        )
        if arm == "scoped" and any(op.startswith("list_projects") for op in labels):
            task += "\nTool requirements\n" + (LAB / "candidate/neon.md").read_text()
        if arm == "files" and any(
            label.startswith(("cat ", "node --env-file")) for label in labels
        ):
            task += "\nInput requirements\n" + (LAB / "candidate/files.md").read_text()
    return [
        {"role": "system", "content": context},
        {"role": "user", "content": task},
    ], options


def choose(case, arm, seed, model):
    labels_by_id = descriptions(case)
    prompt, options = messages(case, arm, seed)
    schema = {
        "type": "object",
        "properties": {
            "operation": {"type": "integer", "enum": list(range(1, len(options) + 1))}
        },
        "required": ["operation"],
    }
    if arm in BALANCED:
        schema["properties"]["operation"] = {
            "type": "string",
            "enum": [labels_by_id[o] for o in options],
        }
    body = dict(
        model=model,
        messages=prompt,
        format=schema,
        stream=False,
        think=False,
        options=dict(
            seed=seed,
            temperature=0.25,
            num_ctx=4096,
            num_predict=100 if arm in BALANCED else 32,
        ),
    )
    req = Request(
        "http://127.0.0.1:11434/api/chat",
        json.dumps(body).encode(),
        {"Content-Type": "application/json"},
    )
    with build_opener(ProxyHandler({})).open(req, timeout=120) as response:
        result = json.load(response)
    index = json.loads(result["message"]["content"])["operation"]
    if arm in BALANCED:
        index = [labels_by_id[o] for o in options].index(index) + 1
    if (
        type(index) is not int
        or index < 1
        or index > len(options)
        or result.get("done_reason") != "stop"
    ):
        raise ValueError("Invalid or truncated model response")
    return dict(
        case=case["id"],
        arm=arm,
        seed=seed,
        model=result["model"],
        prompt=hashlib.sha256(json.dumps(prompt).encode()).hexdigest()[:16],
        operation=options[index - 1],
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("arm", choices=["baseline", "prompt", "guidance", *BALANCED])
    parser.add_argument("--model", default="gemma4:12b")
    parser.add_argument("--seeds", type=int, nargs="+", default=[11, 29, 47])
    parser.add_argument("--repo", type=repository)
    parser.add_argument("--split", choices=["dev", "holdout", "all"], default="dev")
    args = parser.parse_args()
    for case in cases(args.repo):
        for seed in args.seeds:
            if args.split != "all" and (case.get("split") == "holdout") != (
                args.split == "holdout"
            ):
                continue
            print(json.dumps(choose(case, args.arm, seed, args.model)), flush=True)
