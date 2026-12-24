#!/usr/bin/env bash
# One-off: move the BullMQ store from the managed cache to docker-compose.queue.yml.
# Run as root from the host release root. DRY=1 checks everything and changes nothing.
# Stops worker + api, copies every key, points REDIS_URL at the new store, starts
# both on the images they were running. Any failure puts the files back and
# starts both on the old store. Never prints an environment value.
set -Eeuo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
log() { printf '[queue-move] %s\n' "$*"; }
[[ -f .env.prod && -f docker-compose.host.yml && -f .env.queue.prod ]] || { log "wrong folder"; exit 2; }
for l in .deploy-*.lock; do [[ ! -e "$l" ]] || { log "a release holds $l"; exit 1; }; done
ENVS=(.env.prod .env.api.prod .env.worker.prod)
PASS="$(sed -n 's/^VALKEY_PASSWORD=//p' .env.queue.prod)"
OLD="$(sed -n 's/^REDIS_URL=//p' .env.api.prod | tr -d '"'"'"'')"
[[ "$OLD" == redis*://*amazonaws.com:6379* ]] || { log "REDIS_URL is not the managed cache; nothing to move"; exit 1; }
NEW="redis://:$PASS@queue:6379"
API_IMG="$(docker inspect -f '{{.Config.Image}}' rootmail-api-1)"
WORKER_IMG="$(docker inspect -f '{{.Config.Image}}' rootmail-worker-1)"
[[ "$API_IMG" == */rootmail-api:sha-* && "$WORKER_IMG" == */rootmail-worker:sha-* ]] || { log "unexpected images"; exit 1; }
up() { # up SERVICE IMAGE
  env REGISTRY="${2%%/*}" TAG="${2##*:}" docker compose --env-file .env.prod -f docker-compose.prod.yml -f docker-compose.host.yml \
    up -d --no-deps --no-build --pull never --force-recreate "$1" >/dev/null 2>&1
}
wait_ok() { for _ in $(seq 60); do [[ "$(docker inspect -f '{{.State.Health.Status}}' "rootmail-$1-1" 2>/dev/null)" == healthy ]] && return 0; sleep 2; done; return 1; }

# The api and worker join the queue's private network.
overlay() {
  python3 - "$1" "$2" <<'PY'
import sys
s = open(sys.argv[1]).read()
if "rootmail-queue" not in s:
    for svc in ("api", "worker"):
        line = f"    env_file: !override [.env.{svc}.prod]\n"
        assert s.count(line) == 1, svc
        s = s.replace(line, line + "    networks: [default, queue]\n")
    assert "\nnetworks:" not in s
    s = s.rstrip("\n") + "\nnetworks:\n  queue:\n    external: true\n    name: rootmail-queue\n"
open(sys.argv[2], "w").write(s)
PY
}
T="$(mktemp -d)"; chmod 700 "$T"
cleanup() { rm -rf "$T"; docker rm -f rootmail-queue-copy >/dev/null 2>&1 || true; }
trap cleanup EXIT
overlay docker-compose.host.yml "$T/host.yml"
cp "$T/host.yml" ./.host-overlay-check.yml
env REGISTRY=x TAG=x docker compose --env-file .env.prod -f docker-compose.prod.yml -f .host-overlay-check.yml config --quiet && log "new overlay is valid" || { rm -f .host-overlay-check.yml; log "new overlay is invalid"; exit 1; }
rm -f .host-overlay-check.yml

copy() {
  ( umask 077; printf 'FROM_URL=%s\nTO_URL=%s\nTO_MAY_HAVE_DATA=1\n' "$1" "$2" > "$T/copy.env" )
  docker rm -f rootmail-queue-copy >/dev/null 2>&1 || true
  docker create --name rootmail-queue-copy --network rootmail_default --env-file "$T/copy.env" -w /app/packages/core \
    --entrypoint node "$API_IMG" /app/packages/core/queue-copy.cjs >/dev/null
  docker network connect rootmail-queue rootmail-queue-copy
  docker cp -q "$HERE/queue-copy.cjs" rootmail-queue-copy:/app/packages/core/queue-copy.cjs
  docker start -a rootmail-queue-copy
}
log "trial copy while the app keeps running"
copy "$OLD" "$NEW"
[[ "${DRY:-0}" != 1 ]] || { log "dry run: nothing changed"; exit 0; }

STAMP=".release-backup/queue-move-$(date -u +%Y%m%dT%H%M%SZ)"
( umask 077; mkdir -p .release-backup; mkdir "$STAMP"; cp -p "${ENVS[@]}" docker-compose.host.yml "$STAMP/" )
restore() {
  trap - ERR; set +e
  log "FAILED: going back to the managed cache"
  for f in "${ENVS[@]}" docker-compose.host.yml; do cp -p "$STAMP/$f" "$f"; done
  up api "$API_IMG"; up worker "$WORKER_IMG"
  wait_ok api && wait_ok worker && log "old setup is back and healthy" || log "URGENT: old setup is not healthy"
  exit 1
}
trap restore ERR
log "stopping worker and api at $(date -u +%T)"
docker stop -t 120 rootmail-worker-1 >/dev/null
docker stop -t 30 rootmail-api-1 >/dev/null
copy "$OLD" "$NEW"
for f in "${ENVS[@]}"; do
  grep -q '^REDIS_URL=' "$f"
  python3 - "$f" .env.queue.prod <<'PY'
import re, sys
p = [l for l in open(sys.argv[2]).read().split("\n") if l.startswith("VALKEY_PASSWORD=")][0].split("=", 1)[1]
s = open(sys.argv[1]).read()
s, n = re.subn(r"(?m)^REDIS_URL=.*$", lambda m: f"REDIS_URL=redis://:{p}@queue:6379", s)
assert n == 1
open(sys.argv[1], "w").write(s)  # keeps owner and mode
PY
done
cat "$T/host.yml" > docker-compose.host.yml
up api "$API_IMG"; wait_ok api
up worker "$WORKER_IMG"; wait_ok worker
log "api and worker healthy on the new store at $(date -u +%T); backup in $STAMP"
