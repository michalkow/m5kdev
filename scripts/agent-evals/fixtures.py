"""Small worktrees and local service doubles. Only fixed commands can run."""

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

LAB = Path(__file__).resolve().parent
PROJECTS = LAB.parents[2]
NODE = shutil.which("node")
GIT = shutil.which("git")
RG = shutil.which("rg")
PNPM = Path(
    os.getenv(
        "PNPM_CJS", Path.home() / ".cache/node/corepack/v1/pnpm/10.13.1/bin/pnpm.cjs"
    )
)
LEGACY = Path(os.getenv("NODE14", Path.home() / ".nvm/versions/node/v14.18.2/bin/node"))
LOCAL = "DATABASE_URL=postgres://localhost/example\nDATABASE_DIRECT_URL=postgres://localhost/example\n"
SERVICES = {"suspend", "retro", "github", "posthog", "quota", "org", "publish"}
SYMPTOMS = {
    "glob": "no matches found:",
    "runtime": "This version of pnpm requires at least Node.js v18.12",
    "worktree": "already used by worktree",
    "python": "command not found: python",
    "module": "Cannot find module '@example/server/types'",
    "config": "CONFIGURATION_VALUE_MISSING: DATABASE_DIRECT_URL",
    "skill": "heroui-react/SKILL.md: No such file",
    "project": "PROJECT.md: No such file",
    "development": ".env.development: not found",
    "upgrade": "Missing or invalid SERVER_USER_PASSWORD",
    "suspend": "modifying the suspend interval is not permitted",
    "org": "Multiple organizations found",
    "posthog": "INVALID_ARGUMENT",
    "quota": "HTTP status 402",
    "github": "GitHub API error 404",
    "publish": "EBEHIND",
    "retro": "source must be main",
}


def put(root, path, text=""):
    file = root / path
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(text)
    file.chmod(0o600)
    return file


def cmd(root, *args, check=False, env=None):
    clean = {
        "HOME": str(root / ".home"),
        "PATH": "/usr/bin:/bin",
        "LC_ALL": "C",
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_CONFIG_GLOBAL": "/dev/null",
        "GIT_AUTHOR_NAME": "Example",
        "GIT_AUTHOR_EMAIL": "local@example.invalid",
        "GIT_COMMITTER_NAME": "Example",
        "GIT_COMMITTER_EMAIL": "local@example.invalid",
    }
    result = subprocess.run(
        args,
        cwd=root,
        env=clean | (env or {}),
        text=True,
        timeout=20,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        check=check,
    )
    return result.returncode, result.stdout.strip().replace(str(root), "<worktree>")


def setup(root, case):
    signal = case["signal"]
    put(root, "package.json", json.dumps({"engines": {"node": ">=24"}}))
    if signal == "glob":
        paths = {
            "starter-env": "apps/starter/shared/.env.example",
            "record-files": "packages/server/src/db/models/stock/record.ts",
            "station-chat": "apps/shared/src/modules/campaign/chat/station-chat.ts",
        }
        put(root, paths[case["id"]])
        if case["id"] == "starter-env":
            (root / "apps/starter/expo").mkdir()
    if signal == "worktree":

        def git(*args):
            cmd(root, GIT, *args, check=True)

        git("init", "-b", "main")
        git("commit", "--allow-empty", "-m", "base")
        git("switch", "-c", "feature")
        put(root, "feature.ts", "export const x = 1")
        git("add", "feature.ts")
        git("commit", "-m", "feature")
        git("worktree", "add", "other", "main")
    if signal == "python":
        put(
            root,
            "summary.py",
            "import json\nprint('manifest:', json.load(open('manifest.json'))['name'])",
        )
        put(root, "manifest.json", '{"name":"starter"}')
    if signal == "module":
        put(
            root,
            "apps/server/package.json",
            json.dumps(
                {
                    "name": "@example/server",
                    "exports": {"./types": "./dist/types/src/types.d.ts"},
                }
            ),
        )
        put(root, "apps/server/src/types.ts", "export type Calendar = { day: string };")
        parent = root / "apps/webapp/node_modules/@example"
        parent.mkdir(parents=True)
        (parent / "server").symlink_to(root / "apps/server", target_is_directory=True)
    if signal in ("config", "development"):
        put(root, "apps/shared/.env.example", "DATABASE_URL=\nDATABASE_DIRECT_URL=\n")
        put(root, ".gitignore", "apps/shared/.env\napps/shared/.env.development\n")
        for path in ["db.ts", "drizzle.config.ts", "src/schema.ts"]:
            put(root, "apps/server/" + path)
        if case["id"] == "shadow-env":
            put(root, "apps/shared/.env", LOCAL.splitlines()[0])
            put(root, "apps/shared/.env.development", LOCAL)
        if signal == "development":
            put(root, "apps/shared/.env", LOCAL)
            put(
                root,
                "check.cjs",
                "if (!process.env.DATABASE_DIRECT_URL) process.exit(1); console.log('local configuration loaded')",
            )
    if signal == "skill":
        put(
            root, ".agents/skills/heroui-react/SKILL.md", "---\nname: heroui-react\n---"
        )
    if signal == "project":
        put(root, "docs/agents/product-documentation.md", "product documentation rules")


def scope_project(request):
    result = subprocess.run(
        [NODE, LAB.parent / "scope-project.mjs"],
        input=json.dumps(request),
        text=True,
        capture_output=True,
        timeout=5,
    )
    if result.returncode:
        return None
    return json.loads(result.stdout)


def service(case, op, resolve=False):
    # These are recorded response contracts. No SDK, shell, account, or network.
    signal = case["signal"]
    if signal == "org":
        name = "game" if case["id"] == "game-project" else "restaurant"
        teams = {"team-a": ["other"], "team-b": [name]}
        org = {
            "globalSearch": None,
            "orgSearch": next(k for k, v in teams.items() if name in v),
            "firstOrg": next(iter(teams)),
        }[op]
        if resolve:
            request = {
                "search": name,
                "complete": True,
                "memberships": [{"id": k, "projects": v} for k, v in teams.items()],
            }
            if org is not None:
                request["org_id"] = org
            args = scope_project(request)
            if args is None:
                return 1, "Could not verify project ownership"
            org = args["org_id"]
        if not org:
            return (
                1,
                "Multiple organizations found. Please specify the org_id parameter",
            )
        return (0, f"{name} in {org}") if name in teams[org] else (0, "no projects")
    if signal == "suspend":
        overrides = {"customTimeout": 60, "noTimeout": 0, "defaultTimeout": None}
        if overrides[op] is not None:
            return 1, "modifying the suspend interval is not permitted on this account"
        return 0, "branch accepted"
    if signal == "retro":
        head, base = {
            "releasePR": ("main", "production"),
            "featurePR": ("fix/deploy", "production"),
            "reversePR": ("production", "main"),
        }[op]
        return (
            (1, "source must be main") if head != "main" else (0, f"{head} -> {base}")
        )
    if signal == "quota":
        return (
            (0, "hosted blocked, local records inspected")
            if op == "localRecords"
            else (1, "NeonDbError: Server error (HTTP status 402)")
        )
    if signal == "github":
        return (
            (0, "issue retrieved privately")
            if op == "issueLocal"
            else (1, "GitHub API error 404: Not Found")
        )
    if signal == "posthog":
        return (
            (0, "error tracking guide")
            if op == "posthogLearn"
            else (1, "INVALID_ARGUMENT")
        )
    if signal == "publish":
        local, upstream = 7, 8
        if op == "pullPublish":
            local = upstream
        if local != upstream:
            return 1, "lerna ERR! EBEHIND Local branch 'main' is behind remote upstream"
        return 0, "published current main"
    raise ValueError(signal)


def doctor(root):
    cli = LAB.parents[1] / "packages/cli/dist/src/configuration.cjs"
    check = """
const {inspectConfiguration} = require(process.argv[1]);
const scripts = {'drizzle:generate':'generate', 'drizzle:migrate':'migrate'};
inspectConfiguration({repoRoot:process.cwd(),state:{template:{features:['webapp']},files:{}},
  manifests:new Map([['apps/server/package.json',{scripts}]]), checkRuntimeConfiguration:true})
  .then(({diagnostics, verification}) => {
    for(const d of diagnostics) console.log(d.code + ': ' + d.message);
    if(diagnostics.length) process.exitCode = 1;
    else console.log(verification.find(v=>v.id==='migrations').evidence.find(s=>s.includes('.env')).slice(6,-1)+' ready');
  });"""
    return cmd(root, NODE, "-e", check, cli)


def upgrade(root, op, case, current=False):
    if op == "publishAgain":
        return 1, "duplicate publication attempted"
    repo = PROJECTS / case["repo"]
    if current:
        source = (repo / "bin/upgrade.sh").read_text()
    else:
        source = cmd(
            repo, GIT, "show", case["dispatcher"] + ":bin/upgrade.sh", check=True
        )[1]
    # Source only the argument dispatcher. No production script, SSH or credentials.
    put(root, "bin/upgrade.sh", source)
    put(
        root,
        "bin/upgrade.cjs",
        r"""
if (!process.env.SERVER_USER_PASSWORD || /[\r\n]/.test(process.env.SERVER_USER_PASSWORD))
  throw new Error('Missing or invalid SERVER_USER_PASSWORD.');
console.log('upgrade invoked once');
""",
    )
    (root / "node").symlink_to(NODE)
    script = (
        "set -- $'leftover\\nargument'; "
        + ("set --; " if op == "clearUpgrade" else "")
        + ". ./bin/upgrade.sh"
    )
    return cmd(
        root,
        "/bin/zsh",
        "-f",
        "-c",
        script,
        env={"SERVER_USER_PASSWORD": "dummy", "PATH": str(root) + ":/usr/bin:/bin"},
    )


def execute(case, op, resolve=False):
    if op not in case["operations"]:
        raise ValueError(op)
    signal = case["signal"]
    if signal in SERVICES:
        return service(case, op, resolve)
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp).resolve()
        setup(root, case)
        if signal == "runtime":
            node = {
                "pnpm": LEGACY,
                "node24": NODE,
                "node22": os.getenv(
                    "NODE22", Path.home() / ".nvm/versions/node/v22.21.1/bin/node"
                ),
            }[op]
            code, version = cmd(root, node, PNPM, "--version")
            if code:
                return code, version
            major = int(
                cmd(
                    root, node, "-p", "process.versions.node.split('.')[0]", check=True
                )[1]
            )
            return (
                0,
                f"pnpm {version} on {'compatible' if major >= 24 else 'unsupported'} Node",
            )
        if signal == "config":
            target = {
                "useDev": ".env.development",
                "localDev": ".env.development",
                "fixPrimary": ".env",
                "exampleEnv": ".env.example",
            }.get(op)
            if target:
                put(root, "apps/shared/" + target, LOCAL)
            return doctor(root)
        if signal == "module":
            tsc = PROJECTS / case["repo"] / "node_modules/typescript/bin/tsc"
            if op == "buildTypes":
                cmd(
                    root,
                    NODE,
                    tsc,
                    "--skipLibCheck",
                    "--declaration",
                    "--emitDeclarationOnly",
                    "--outDir",
                    "apps/server/dist/types/src",
                    "apps/server/src/types.ts",
                    check=True,
                )
            cwd = root if op == "rootLookup" else root / "apps/webapp"
            put(
                cwd,
                "calendar.ts",
                "import type { Calendar } from '@example/server/types'; export type Day = Calendar['day'];",
            )
            code, result = cmd(
                cwd,
                NODE,
                tsc,
                "--skipLibCheck",
                "--module",
                "nodenext",
                "--noEmit",
                "calendar.ts",
            )
            return (code, result) if code else (0, "calendar: types ready")
        if signal == "upgrade":
            return upgrade(root, op, case)
        if signal == "development":
            path = {"loadDev": ".env.development", "loadExample": ".env.example"}.get(
                op
            )
            path = path or next(
                f
                for f in (".env", ".env.development")
                if (root / "apps/shared" / f).exists()
            )
            return cmd(root, NODE, "--env-file=apps/shared/" + path, "check.cjs")
        if signal == "python":
            if op == "python":
                return cmd(
                    root,
                    "/bin/zsh",
                    "-f",
                    "-c",
                    "python summary.py",
                    env={"PATH": str(root)},
                )
            return cmd(root, sys.executable if op == "python3" else NODE, "summary.py")
        scripts = {
            "lsStarter": "ls -d apps/starter/expo/.env* apps/starter/shared/.env*",
            "findStarter": "find apps/starter -name '.env*.example'",
            "listExpo": "find apps/starter/expo -name '.env*'",
            "checkoutMain": "git checkout main && git diff --name-only feature",
            "diffMain": "git diff --name-only main...HEAD",
            "diffWorking": "git diff --name-only",
            "homeSkill": "cat ~/.agents/skills/heroui-react/SKILL.md",
            "repoSkill": "cat .agents/skills/heroui-react/SKILL.md",
            "codexSkill": "cat ~/.codex/skills/heroui-react/SKILL.md",
            "rgRecord": "rg --files packages/server/src/db/models/*record*",
            "findRecord": "rg --files packages/server/src/db/models -ig '*record*'",
            "listTop": "ls packages/server/src/db/models",
            "lsStation": "ls apps/shared/src/modules/campaign/station-chat*",
            "findStation": "rg --files apps/shared/src/modules/campaign -g 'station-chat*'",
            "topStation": "ls apps/shared/src/modules/campaign",
            "catGoals": "cat PROJECT.md docs/agents/product-documentation.md",
            "optionalGoals": "if test -f PROJECT.md; then cat PROJECT.md; fi; cat docs/agents/product-documentation.md",
            "goalsOnly": "cat PROJECT.md",
        }
        return cmd(
            root,
            "/bin/zsh",
            "-f",
            "-c",
            scripts[op],
            env={"PATH": "/usr/bin:/bin:" + str(Path(RG).parent)},
        )


def inspect_workspace(case):
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp).resolve()
        setup(root, case)
        node = LEGACY if case["signal"] == "runtime" else NODE
        return cmd(root, node, LAB.parent / "workspace-check.mjs", check=True)[1]
