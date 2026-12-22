#!/usr/bin/env python3
"""Render offline-only Rootmail sizing Compose plans; never call Docker or AWS."""
import argparse
import copy
import json
from pathlib import Path
import re

import yaml

APPS = ("api", "worker", "marketing", "developers", "dashboard", "admin")
RUNTIME = {"init", "logging", "restart", "healthcheck", "stop_grace_period"}
BACKEND = {
    "NODE_ENV": "test", "MAIL_PROVIDER": "mock", "DNS_VERIFY_MODE": "mock",
    "DATABASE_URL": "postgres://rootmail:fixture@postgres:5432/rootmail",
    "REDIS_URL": "redis://valkey:6379", "MAILDIR": "/tmp/mock-mail",
    "API_HOST": "0.0.0.0", "API_PORT": "4000", "AUTH_MESSAGES_ENABLED": "false",
    "AWS_EC2_METADATA_DISABLED": "true", "PUBLIC_API_URL": "http://api:4000",
    "DASHBOARD_URL": "http://dashboard:3000", "ROOTMAIL_DOMAIN": "rootmail.test",
    "INTERNAL_API_SECRET": "sizing-fixture-not-a-secret",
}
WEB = {
    "NODE_ENV": "production", "PORT": "3000", "ROOTMAIL_API_URL": "http://api:4000",
    "DASHBOARD_URL": "http://dashboard:3000",
    "ROOTMAIL_DASHBOARD_URL": "http://dashboard:3000",
    "INTERNAL_API_SECRET": "sizing-fixture-not-a-secret",
}
DIGEST = re.compile(r"sha256:[0-9a-f]{64}")
REV = re.compile(r"[0-9a-f]{40}")
REGISTRY = re.compile(r"[a-z0-9]+(?:[._-][a-z0-9]+)*")
FIXTURES = {"postgres": "postgres", "valkey": "valkey/valkey"}
NETWORK = "rootmail-sizing-isolated"


def pinned(repo, sha, digest):
    if not isinstance(digest, str) or DIGEST.fullmatch(digest) is None:
        raise ValueError("every service and fixture requires an ARM image digest")
    return repo + (f":sha-{sha}-arm64" if sha else "") + "@" + digest


def service(source, name, image):
    if "healthcheck" not in source:
        raise ValueError(f"missing production healthcheck for {name}")
    svc = {key: copy.deepcopy(value) for key, value in source.items() if key in RUNTIME}
    svc.update(image=image, platform="linux/arm64", pull_policy="never",
               environment=(BACKEND if name in ("api", "worker") else WEB),
               networks=["isolated"])
    return svc


def render(prod, pins):
    registry = pins["namespace"]
    if not REGISTRY.fullmatch(registry):
        raise ValueError("namespace must be a Docker Hub organization/user")
    baseline, release = (pins[k] for k in ("baseline", "release"))
    revisions = [m["revision"] for m in (baseline, release)]
    if any(REV.fullmatch(r) is None for r in revisions) or len(set(revisions)) != 2:
        raise ValueError("baseline and release require distinct full Git revisions")
    if set(prod["services"]) != set(APPS):
        raise ValueError("production topology changed; reconcile the six services first")
    if any(set(m["digests"]) != set(APPS) for m in (baseline, release)):
        raise ValueError("both image sets must include exactly the six application digests")
    if baseline["digests"]["api"] == release["digests"]["api"]:
        raise ValueError("release API digest must differ from baseline to prove overlap")
    if set(pins["fixtures"]) != set(FIXTURES):
        raise ValueError("Postgres and Valkey fixture digests required")
    db = dict(image=pinned("postgres", None, pins["fixtures"]["postgres"]),
              platform="linux/arm64", pull_policy="never", networks=["isolated"],
              environment={"POSTGRES_USER": "rootmail", "POSTGRES_PASSWORD": "fixture",
                           "POSTGRES_DB": "rootmail"},
              healthcheck={"test": ["CMD", "pg_isready", "-U", "rootmail", "-d", "rootmail"],
                           "interval": "2s", "timeout": "2s", "retries": 30})
    cache = dict(image=pinned("valkey/valkey", None, pins["fixtures"]["valkey"]),
                 platform="linux/arm64", pull_policy="never", networks=["isolated"],
                 command=["valkey-server", "--save", "", "--appendonly", "no"],
                 healthcheck={"test": ["CMD", "valkey-cli", "ping"], "interval": "2s",
                              "timeout": "2s", "retries": 30})

    def app(name, revision):
        return service(prod["services"][name], name,
                       pinned(f"{registry}/rootmail-{name}", revision["revision"],
                              revision["digests"][name]))

    def external(apps, name):
        return dict(name=name, services=apps,
                    networks={"isolated": {"name": NETWORK, "external": True}})

    return {
        "deps": dict(name="rootmail-sizing-deps", services={"postgres": db, "valkey": cache},
                     networks={"isolated": {"name": NETWORK, "internal": True,
                                            "labels": {"rootmail.sizing": "true"}}}),
        "baseline": external({name: app(name, baseline) for name in APPS}, "rootmail"),
        "release": external({name: app(name, release) for name in APPS}, "rootmail"),
        "canary": external({"api-canary": app("api", release)}, "rootmail-sizing-canary"),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--compose", type=Path, required=True)
    parser.add_argument("--pins", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True, help="must not already exist")
    opts = parser.parse_args()
    try:
        plans = render(yaml.safe_load(opts.compose.read_text()), json.loads(opts.pins.read_text()))
        opts.out.mkdir(mode=0o700)
        for name, plan in plans.items():
            (opts.out / f"{name}.json").write_text(json.dumps(plan, indent=2) + "\n")
    except (OSError, KeyError, TypeError, ValueError, yaml.YAMLError) as exc:
        parser.exit(2, f"sizing plan refused: {exc}\n")
    print("Four offline sizing plans rendered; no Docker, registry or AWS calls")


if __name__ == "__main__":
    main()
