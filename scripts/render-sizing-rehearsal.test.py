import copy
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
APPS = {"api", "worker", "marketing", "developers", "dashboard", "admin"}


class Harness(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.source = HERE.parent / "docker-compose.prod.yml"
        self.out = self.root / "out"
        self.pins = {
            "namespace": "pachal",
            "baseline": {"revision": "a" * 40, "digests": dict.fromkeys(APPS, "sha256:" + "a" * 64)},
            "release": {"revision": "b" * 40, "digests": dict.fromkeys(APPS, "sha256:" + "b" * 64)},
            "fixtures": dict.fromkeys(("postgres", "valkey"), "sha256:" + "c" * 64),
        }

    def run_cli(self):
        pins = self.root / "pins.json"
        pins.write_text(json.dumps(self.pins))
        return subprocess.run(
            [sys.executable, str(HERE / "render-sizing-rehearsal.py"),
             "--compose", str(self.source), "--pins", str(pins), "--out", str(self.out)],
            env={**os.environ, "AWS_SECRET_ACCESS_KEY": "must-not-propagate",
                 "DATABASE_URL": "postgres://live.example", "MAIL_PROVIDER": "ses"},
            text=True, capture_output=True, check=False)

    def test_exact_production_topology_and_offline_guards(self):
        result = self.run_cli()
        self.assertEqual(result.returncode, 0, result.stderr)
        plans = {p.stem: json.loads(p.read_text()) for p in self.out.glob("*.json")}
        self.assertEqual(set(plans), {"baseline", "release", "deps", "canary"})
        self.assertIs(plans["deps"]["networks"]["isolated"]["internal"], True)
        for key in ("baseline", "release"):
            self.assertEqual(plans[key]["name"], "rootmail")
            self.assertEqual(set(plans[key]["services"]), APPS)
            self.assertEqual(plans[key]["services"]["api"]["environment"]["MAIL_PROVIDER"], "mock")
        self.assertNotEqual(plans["canary"]["name"], "rootmail")
        self.assertEqual(plans["canary"]["services"]["api-canary"]["image"],
                         plans["release"]["services"]["api"]["image"])
        for plan in plans.values():
            self.assertEqual(plan["networks"]["isolated"]["name"], "rootmail-sizing-isolated")
            for svc in plan["services"].values():
                self.assertFalse({"ports", "volumes", "build", "env_file", "network_mode",
                                  "privileged", "extra_hosts"} & svc.keys())
                self.assertEqual(svc["networks"], ["isolated"])
                self.assertEqual(svc["platform"], "linux/arm64")
                self.assertEqual(svc["pull_policy"], "never")
                self.assertRegex(svc["image"], r"@sha256:[0-9a-f]{64}$")
        self.assertNotIn("must-not-propagate", repr(plans))
        self.assertNotIn("postgres://live.example", repr(plans))

    def test_refuses_moving_tag_or_same_revision_and_topology_drift(self):
        baseline = copy.deepcopy(self.pins)
        changes = (("fixtures", "postgres", "18-alpine"),
                   ("release", "revision", "a" * 40),
                   ("release", "digests", {k: "sha256:" + "a" * 64 for k in APPS}))
        for group, key, value in changes:
            with self.subTest(key=key):
                self.pins = copy.deepcopy(baseline)
                self.pins[group][key] = value
                self.assertEqual(self.run_cli().returncode, 2)
                self.assertFalse(self.out.exists())
        fixture = self.root / "compose.yml"
        fixture.write_text("services: {api: {}}")
        self.source = fixture
        self.pins = baseline
        self.assertEqual(self.run_cli().returncode, 2)
        self.assertFalse(self.out.exists())

    def test_refuses_existing_output(self):
        self.out.mkdir()
        (self.out / "baseline.json").write_text("keep")
        self.assertEqual(self.run_cli().returncode, 2)
        self.assertEqual((self.out / "baseline.json").read_text(), "keep")


if __name__ == "__main__":
    unittest.main()
