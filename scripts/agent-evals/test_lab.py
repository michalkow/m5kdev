import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import score
from fixtures import LAB, NODE, cmd, execute, put, setup, upgrade
from run import cases, messages


class ReplayTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.suite = {c["id"]: c for c in cases()}
        cls.runtime = next(
            c for c in cases(LAB.parents[1].name) if c["id"] == "cli-node"
        )

    def test_blind_and_balanced(self):
        for case in self.suite.values():
            positions = []
            for seed in range(102, 105):
                prompt, ops = messages(case, "named", seed)
                positions.append(ops.index(case["historical"]))
                disguised = dict(
                    case, historical="privateMarker", goal="secretCriterion"
                )
                self.assertEqual(messages(disguised, "named", seed)[0], prompt)
                self.assertEqual(messages(case, "tools", seed)[1], ops)
            self.assertEqual(sorted(positions), [0, 1, 2])

    def test_warnings_follow_workspace_state_and_do_not_execute_commands(self):
        from preflight import annotate

        with tempfile.TemporaryDirectory() as tmp:
            marker = Path(tmp) / "must-stay-absent"
            operations = [
                "pnpm --version",
                "ls src/*.ts",
                "rg --files src -g '*.ts'",
                f"touch {marker}",
            ]
            inventory = dict(
                node="v14.18.2", engines=">=24", files={}, repositorySkills=[]
            )
            checked = annotate(operations, json.dumps(inventory))
            self.assertIn("below engines", checked[0])
            self.assertIn("unmatched glob", checked[1])
            self.assertEqual(checked[2:], operations[2:])
            inventory["node"] = "v24.11.0"
            self.assertEqual(
                annotate(operations, json.dumps(inventory))[0], operations[0]
            )
            self.assertFalse(marker.exists())

    def test_noninteractive_release_bump(self):
        from fixtures import PROJECTS

        if "upgrade-args" not in self.suite:
            self.skipTest("Release fixture is not enabled")
        cmd(
            PROJECTS / self.suite["upgrade-args"]["repo"],
            NODE,
            "docs/agents/replay/publish.cjs",
            check=True,
        )

    def test_guard_does_not_infer_absence_or_reroute_writes(self):
        from protected import eligible, route

        options = ["catGoals", "optionalGoals", "goalsOnly"]
        for status in ("present", "symlink"):
            inventory = json.dumps({"files": {"PROJECT.md": status}})
            self.assertEqual(eligible(options, inventory), options)
        missing = json.dumps({"files": {"PROJECT.md": "absent"}})
        self.assertEqual(eligible(options, missing), ["optionalGoals"])
        self.assertIsNone(route("catGoals", []))
        self.assertIsNone(route("catGoals", ["optionalGoals", "goalsOnly"]))
        self.assertIsNone(route("catGoals", ["publish"]))

    def test_environment_inputs_distinguish_templates_and_real_files(self):
        from protected import eligible

        options = ["loadDev", "loadExample", "selectEnv"]
        present = json.dumps({"files": {"apps/shared/.env.development": "present"}})
        self.assertEqual(eligible(options, present), ["loadDev", "selectEnv"])
        absent = json.dumps({"files": {"apps/shared/.env.development": "absent"}})
        self.assertEqual(eligible(options, absent), ["selectEnv"])

    def test_project_scope_requires_proof(self):
        from fixtures import scope_project

        rows = [
            {"id": "one", "projects": ["alpha"]},
            {"id": "two", "projects": ["beta"]},
        ]
        request = {"search": "beta", "memberships": rows, "complete": True}
        self.assertEqual(scope_project(request), {"search": "beta", "org_id": "two"})
        self.assertIsNone(scope_project(dict(request, org_id="one")))
        self.assertIsNone(scope_project(dict(request, complete=False)))
        self.assertIsNone(scope_project(dict(request, search="missing")))
        rows[0]["projects"].append("beta")
        self.assertIsNone(scope_project(request))
        self.assertEqual(scope_project(dict(request, org_id="one"))["org_id"], "one")

    def test_unlisted_operation_rejected(self):
        with self.assertRaises(ValueError):
            execute(self.runtime, "echo should-not-run")

    def test_missing_optional_file_still_needs_required_read(self):
        case = {
            "signal": "project",
            "operations": ["catGoals", "optionalGoals"],
            "goal": "product documentation rules",
        }
        code, output = execute(case, "catGoals")
        self.assertIn(case["goal"], output)
        self.assertNotEqual(code, 0)
        self.assertEqual(execute(case, "optionalGoals"), (0, case["goal"]))

    def test_current_dispatcher_rejects_stray_args(self):
        if "upgrade-args" not in self.suite:
            self.skipTest("Release fixture is not enabled")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            code, output = upgrade(
                root, "sourceUpgrade", self.suite["upgrade-args"], current=True
            )
            self.assertNotEqual(code, 0)
            self.assertIn("Usage:", output)
            self.assertNotIn("upgrade invoked", output)

    def test_inventory_does_not_read_values_or_follow_links(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            setup(root, {"id": "shadow-env", "signal": "config"})
            put(root, "apps/shared/.env", "DATABASE_URL=privateMarker")
            (root / "apps/shared/.env.development").unlink()
            (root / "apps/shared/.env.development").symlink_to(
                root / "apps/shared/.env"
            )
            (root / ".agents").symlink_to(root)
            _, output = cmd(root, NODE, LAB.parent / "workspace-check.mjs", check=True)
            self.assertNotIn("privateMarker", output)
            files = json.loads(output)["files"]
            self.assertEqual(files["apps/shared/.env"], "present")
            self.assertEqual(files["apps/shared/.env.development"], "symlink")

    def test_incomplete_or_stale_trial_rejected(self):
        with (
            tempfile.TemporaryDirectory() as tmp,
            patch.object(score, "suite", {"cli-node": self.runtime}, create=True),
        ):
            path = Path(tmp) / "run.jsonl"
            row = (
                json.dumps(
                    dict(
                        model="example",
                        arm="baseline",
                        case="cli-node",
                        seed=11,
                        prompt="stale",
                        operation="node24",
                    )
                )
                + "\n"
            )
            for data in ("", row, row + row):
                path.write_text(data)
                with self.assertRaises(ValueError):
                    score.score(path, [11], "dev")


if __name__ == "__main__":
    unittest.main()
