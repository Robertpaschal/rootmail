#!/usr/bin/env bash
# Host side of the GitHub deploy workflow (.github/workflows/deploy.yml).
# The workflow reaches the host through SSM; its bootstrap downloads this file,
# deploy-host.sh, deploy-canary.sh and docker-compose.prod.yml at the exact
# release commit into RELEASE_STAGE, checks each against the SHA-256 the
# workflow computed from its own checkout, and only then runs this from the
# release root (the directory holding .env.prod).
#
#   RELEASE_SHA=<full40> RELEASE_TARGET=<backend|marketing|developers|dashboard|admin> \
#   RELEASE_STAGE=<dir> [SET_OPEN_TRY=true|false] [MIGRATE=1] ./release-on-host.sh
#
# backend = api + worker through the canary, with a key the canary mints and
# revokes itself and test sends only to the SES mailbox simulator. Any other
# target is a single web service through deploy-host.sh.
#
# SET_OPEN_TRY is the one configuration change this path can make (backend
# only): it sets OPEN_TRY in .env.api.prod and .env.worker.prod before the
# canary, so the canary tests the new setting. No other key can be written.
#
# Before changing anything it copies the release files (and env files it will
# touch) to .release-backup/<stamp>/ (0700). If the release fails they are put
# back, so the files on disk again match what was running: a flag that was
# just turned on fails closed. Never prints an environment value.
#
# Before any of that it makes room: each release leaves its predecessor's image
# behind, and a full disk stops the pull and can stop the queue store too. It
# removes only rootmail release images that no container uses, so what is
# running and each service's rollback holder stay. Volumes are never touched.
set -Eeuo pipefail

log() { printf '[release] %s\n' "$*" >&2; }
die() { log "$1"; exit "${2:-1}"; }

SHA="${RELEASE_SHA:-}"
TARGET="${RELEASE_TARGET:-}"
STAGE="${RELEASE_STAGE:-}"
OPEN_TRY_VALUE="${SET_OPEN_TRY:-}"
MIGRATE_FLAG="${MIGRATE:-0}"

[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || die "RELEASE_SHA must be a full 40-character commit" 2
case "$TARGET" in backend|marketing|developers|dashboard|admin) ;; *)
  die "RELEASE_TARGET must be backend, marketing, developers, dashboard or admin" 2 ;;
esac
[[ -n "$STAGE" && -d "$STAGE" ]] || die "RELEASE_STAGE must be the staged release directory" 2
[[ -f .env.prod && -f docker-compose.prod.yml ]] || die "Run from the host release root" 2
case "$OPEN_TRY_VALUE" in ""|true|false) ;; *) die "SET_OPEN_TRY may only be true or false" 2 ;; esac
[[ "$MIGRATE_FLAG" == 0 || "$MIGRATE_FLAG" == 1 ]] || die "MIGRATE may only be 0 or 1" 2
if [[ "$TARGET" != backend ]]; then
  [[ -z "$OPEN_TRY_VALUE" ]] || die "SET_OPEN_TRY applies to the backend release only" 2
  [[ "$MIGRATE_FLAG" == 0 ]] || die "Migrations run with the backend release only" 2
fi

FILES=(deploy-host.sh deploy-canary.sh docker-compose.prod.yml)
for f in "${FILES[@]}"; do
  [[ -f "$STAGE/$f" ]] || die "Staged release is missing $f" 2
done
ENV_FILES=()
if [[ -n "$OPEN_TRY_VALUE" ]]; then
  ENV_FILES=(.env.api.prod .env.worker.prod)
  for f in "${ENV_FILES[@]}"; do [[ -f "$f" ]] || die "$f is missing; refusing to create it" 2; done
fi

# Remove rootmail release images that no container (running, stopped or a
# rollback holder) uses. Never forced, never the release being installed, never
# a volume. An image that can't be removed is left alone.
clear_old_images() {
  local locks used ref id removed=0
  locks="$(find . -maxdepth 1 -name '.deploy-*.lock' -print -quit)"
  if [[ -n "$locks" ]]; then log "Another deployment holds $locks; leaving old images alone"; return 0; fi
  used="$(sudo docker ps -aq --no-trunc | xargs -r sudo docker inspect --format '{{.Image}}')" || {
    log "Could not list the containers; leaving old images alone"; return 0; }
  # No containers at all is not this host: remove nothing on a doubtful answer.
  [[ -n "$used" ]] || { log "No containers found; leaving old images alone"; return 0; }
  while read -r ref id; do
    [[ "$ref" =~ ^[a-z0-9._/-]+/rootmail-(api|worker|marketing|developers|dashboard|admin):(sha-[0-9a-f]{40}|rollback-[A-Za-z0-9-]+)$ ]] || continue
    [[ "$ref" == *":sha-$SHA" ]] && continue
    grep -qxF "$id" <<<"$used" && continue
    if sudo docker image rm "$ref" >/dev/null 2>&1; then removed=$((removed + 1)); fi
  done < <(sudo docker image ls --no-trunc --format '{{.Repository}}:{{.Tag}} {{.ID}}')
  log "Removed $removed old release images that nothing uses"
}
free_mb() { df -Pm . | awk 'NR == 2 { print $4 }'; }
MIN_FREE_MB="${RELEASE_MIN_FREE_MB:-2500}"
clear_old_images
FREE="$(free_mb)"
log "Free disk: $FREE MB"
(( FREE >= MIN_FREE_MB )) || die "Only $FREE MB free and a release needs $MIN_FREE_MB; nothing was changed"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)-${SHA:0:8}-$$"
BACKUP=".release-backup/$STAMP"
umask 077
mkdir -p .release-backup
mkdir "$BACKUP"
for f in "${FILES[@]}" "${ENV_FILES[@]}"; do
  [[ -f "$f" ]] && cp -p "$f" "$BACKUP/$f"
done
log "Backed up the release files to $BACKUP"

# Replace a file's content, keeping its owner and mode (a new file gets $2).
replace_file() {
  local src="$1" mode="$2" dst="$3" tmp
  tmp="$(mktemp "./.release-tmp.XXXXXX")"
  cat "$src" > "$tmp"
  if [[ -e "$dst" ]]; then
    chown --reference="$dst" "$tmp" 2>/dev/null || true
    chmod --reference="$dst" "$tmp"
  else
    chmod "$mode" "$tmp"
  fi
  mv -f "$tmp" "$dst"
}

# Set KEY=VALUE in an env file: replace every KEY= line, or append one.
set_env_line() {
  local file="$1" key="$2" value="$3" tmp
  tmp="$(mktemp "./.release-tmp.XXXXXX")"
  awk -v k="$key" -v v="$value" '
    BEGIN { done = 0 }
    $0 ~ "^" k "=" { if (!done) { print k "=" v; done = 1 } ; next }
    { print }
    END { if (!done) print k "=" v }
  ' "$file" > "$tmp"
  chown --reference="$file" "$tmp" 2>/dev/null || true
  chmod --reference="$file" "$tmp"
  mv -f "$tmp" "$file"
}

RESTORED=0
restore() {
  [[ "$RESTORED" == 0 ]] || return 0
  RESTORED=1
  local f
  for f in "${FILES[@]}" "${ENV_FILES[@]}"; do
    if [[ -f "$BACKUP/$f" ]]; then replace_file "$BACKUP/$f" 0644 "$f"; fi
  done
  log "Restored the previous release files${ENV_FILES:+ and env files} from $BACKUP"
}

for f in "${FILES[@]}"; do
  case "$f" in *.sh) mode=0755 ;; *) mode=0644 ;; esac
  replace_file "$STAGE/$f" "$mode" "$f"
done
log "Installed deploy-host.sh, deploy-canary.sh and docker-compose.prod.yml from ${SHA:0:12}"

if [[ -n "$OPEN_TRY_VALUE" ]]; then
  for f in "${ENV_FILES[@]}"; do set_env_line "$f" OPEN_TRY "$OPEN_TRY_VALUE"; done
  log "OPEN_TRY set to $OPEN_TRY_VALUE in ${ENV_FILES[*]}"
fi

STATUS=0
if [[ "$TARGET" == backend ]]; then
  log "Releasing api + worker sha-$SHA through the canary (minted key, SES simulator)"
  if [[ "$MIGRATE_FLAG" == 1 ]]; then
    TAG="sha-$SHA" CANARY_TO=delivered@test.rootmail.dev CANARY_KEY=mint \
      MIGRATE=1 MIGRATION_BACKWARD_COMPATIBLE=1 ./deploy-host.sh --canary || STATUS=$?
  else
    TAG="sha-$SHA" CANARY_TO=delivered@test.rootmail.dev CANARY_KEY=mint \
      ./deploy-host.sh --canary || STATUS=$?
  fi
else
  log "Releasing $TARGET sha-$SHA"
  TAG="sha-$SHA" ./deploy-host.sh "$TARGET" || STATUS=$?
fi

if [[ "$STATUS" != 0 ]]; then
  restore
  die "Release of $TARGET sha-$SHA failed (exit $STATUS); see the log above" "$STATUS"
fi

# Keep the ten newest backups.
mapfile -t BACKUPS < <(find .release-backup -mindepth 1 -maxdepth 1 -type d -name '20*' | sort)
if (( ${#BACKUPS[@]} > 10 )); then
  for old in "${BACKUPS[@]:0:${#BACKUPS[@]}-10}"; do
    [[ "$old" == .release-backup/20* ]] && rm -rf -- "$old"
  done
fi
log "Running images:"
sudo docker ps --format '{{.Names}} {{.Image}} {{.Status}}' | grep -i rootmail >&2 || true
log "Release of $TARGET sha-$SHA passed"
