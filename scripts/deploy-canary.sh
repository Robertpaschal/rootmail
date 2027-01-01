#!/usr/bin/env bash
# Canary release of api + worker. Run on the host from its repository root:
#   TAG=sha-<full40> CANARY_TO=admin@rootmail.io CANARY_API_KEY=… ./scripts/deploy-host.sh --canary
# Optional, as today: MIGRATE=1 MIGRATION_BACKWARD_COMPATIBLE=1. Also CANARY_PORT
# (default 4100) and API_URL (the prod API on this host, default 127.0.0.1:4000).
#
#  1. Migrations first, exactly as today (backward compatible only).
#  2. The new api tag as a separate container on 127.0.0.1:$CANARY_PORT, in its
#     own compose project and network, with the same compose and env files. Smoke: /health ok, signup, one
#     test send to an allowlisted recipient, its delivery event (proof the
#     tracking configuration set is attached) and its stored HTML.
#  3. On success the canary is removed and the api swaps via deploy-host.sh,
#     which keeps the previous image for rollback. On failure the canary is
#     removed, prod is untouched, and this exits non-zero with the canary's logs.
#  4. The worker has no parallel consumer: a short swap via deploy-host.sh, then
#     a log check and a test send through it; either failing rolls it back.
# Never prints secrets. Makes no SES, SNS or other AWS configuration change.
#
# CANARY_KEY=mint (the hands-off mode the GitHub deploy workflow uses): instead
# of a key someone supplies, the script mints a short-lived key on a dedicated,
# customer-shaped "release canary" account inside the new api image
# (apps/api/src/cli/canary-key.ts; no invite seat, not the internal org),
# sends both test sends to the SES mailbox simulator alias, and on every exit,
# pass or fail, revokes the key and checks the prod API now answers it with
# 401. Requires CANARY_TO=SIMULATOR_TO below. Nobody owns, confirms or reads
# an inbox, and no person handles the key.
#
# CANARY_API_KEY is optional. Without it the canary is HEALTH-ONLY: /health,
# GET /v1/beta/status and the signup probe (none need a key) on the canary,
# and the worker's log check after its swap. Both test sends, and with them
# the delivery-event and tracked-link checks, are SKIPPED and reported loudly;
# run a manual inbound/send check if the diff touches mail.
#
# Limitation: takes no service argument. The canary is api-only; the worker is
# always swapped after it (step 4). For any other service use deploy-host.sh.
#
# TODO(worker canary): give the worker a no-consume / queue-prefix flag so a
# canary worker can boot against prod without taking jobs; until then step 4.
set -Eeuo pipefail

SIMULATOR_TO="delivered@test.rootmail.dev"
ALLOWED_TO=(admin@rootmail.io nnamani.odinakarobert@gmail.com "$SIMULATOR_TO")
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NS="${REGISTRY:-pachal}"
TAG="${TAG:-}"
PORT="${CANARY_PORT:-4100}"
PROD_API="${API_URL:-http://127.0.0.1:4000}"
TO="$(printf '%s' "${CANARY_TO:-}" | tr '[:upper:]' '[:lower:]')"

log() { printf '[canary] %s\n' "$*" >&2; }
die() { log "$1"; exit "${2:-1}"; }

[[ $# -eq 0 ]] || die "usage: TAG=sha-<full40> CANARY_TO=<allowlisted> [CANARY_API_KEY=…] $0 --canary (no other arguments; api + worker only, no service argument; without CANARY_API_KEY the canary is health-only)" 2
[[ "$TAG" =~ ^sha-[0-9a-f]{40}$ ]] || die "An immutable full commit tag is required" 2
[[ -f .env.prod && -f docker-compose.prod.yml ]] || die "Run from the host repository root" 2
allowed=0
for a in "${ALLOWED_TO[@]}"; do [[ "$TO" == "$a" ]] && allowed=1; done
[[ "$allowed" == 1 ]] || die "CANARY_TO must be exactly one of: ${ALLOWED_TO[*]}. Refusing to send anywhere else." 2
HAVE_KEY=0
[[ -n "${CANARY_API_KEY:-}" ]] && HAVE_KEY=1
MINT=0
if [[ "${CANARY_KEY:-}" == mint ]]; then
  [[ "$HAVE_KEY" == 0 ]] || die "Give either CANARY_API_KEY or CANARY_KEY=mint, not both" 2
  [[ "$TO" == "$SIMULATOR_TO" ]] || die "CANARY_KEY=mint sends only to the SES simulator: set CANARY_TO=$SIMULATOR_TO" 2
  MINT=1
elif [[ -n "${CANARY_KEY:-}" ]]; then
  die "CANARY_KEY may only be 'mint'" 2
fi
[[ "$PORT" =~ ^[0-9]{4,5}$ && "$PORT" != 4000 ]] || die "CANARY_PORT must be a free port other than 4000" 2
if [[ "${MIGRATE:-0}" == 1 && "${MIGRATION_BACKWARD_COMPATIBLE:-0}" != 1 ]]; then
  die "Migrations require explicit MIGRATION_BACKWARD_COMPATIBLE=1 after schema review" 2
fi
for held in .deploy-api.lock .deploy-worker.lock; do
  [[ ! -e "$held" ]] || die "Another deployment holds $held; investigate before retrying"
done
LOCK=".deploy-canary.lock"
mkdir "$LOCK" || die "Another canary holds $LOCK; investigate before retrying"

D=(sudo docker)
C=(--env-file .env.prod -f docker-compose.prod.yml)
# The host overlay carries .env.api.prod / .env.worker.prod and the loopback bindings.
if [[ -f docker-compose.host.yml ]]; then C+=(-f docker-compose.host.yml); fi
dc() { local tag="$1"; shift; sudo env REGISTRY="$NS" TAG="$tag" docker compose "${C[@]}" "$@"; }
# The canary runs in its own compose project, so compose never recreates or
# lists it as the prod api, and on its own network (rootmail-canary_default),
# so nothing on rootmail_default (Caddy) can resolve or reach it. `run` takes
# no service ports (no --service-ports) and no "api" alias (no --use-aliases):
# only 127.0.0.1:$CANARY_PORT is published. Same files, so the same env files.
CANARY_PROJECT="rootmail-canary"
dcc() { local tag="$1"; shift; sudo env REGISTRY="$NS" TAG="$tag" docker compose -p "$CANARY_PROJECT" "${C[@]}" "$@"; }
CANARY="rootmail-canary-api-$$"
TMP="$(mktemp -d)"
CANARY_UP=0
KEY_ID=""

remove_canary() {
  [[ "$CANARY_UP" == 1 ]] || return 0
  CANARY_UP=0
  if "${D[@]}" inspect "$CANARY" >/dev/null 2>&1; then
    "${D[@]}" rm -f "$CANARY" >/dev/null || { log "Could not remove $CANARY; remove it by hand"; return 1; }
  fi
  # Only the canary project's own network; prod's project is never named here.
  dcc "$TAG" down --remove-orphans >/dev/null 2>&1 || { log "Could not remove the $CANARY_PROJECT network; remove it by hand"; return 1; }
}
finish() {
  local result=$?
  trap - EXIT
  set +e
  if [[ "$CANARY_UP" == 1 && "$result" != 0 ]]; then
    log "Canary failed; its last 100 log lines follow. Prod was not changed."
    "${D[@]}" logs --tail 100 "$CANARY" >&2
  fi
  remove_canary || result=1
  if declare -F cleanup_probe >/dev/null; then cleanup_probe || result=1; fi
  revoke_minted_key || result=1
  rm -rf "$TMP"
  rmdir "$LOCK" || result=1
  exit "$result"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# The key goes to curl from a 0600 file, never on a command line or in output.
if [[ "$HAVE_KEY" == 1 ]]; then
  ( umask 077; printf 'Authorization: Bearer %s\n' "$CANARY_API_KEY" > "$TMP/auth" )
fi

# http METHOD URL [JSON or @file] [header file] -> prints the status code; the body is in $TMP/body.
http() {
  local args=(-sS -o "$TMP/body" -w '%{http_code}' --max-time 15 -X "$1" -H 'Content-Type: application/json') code
  # The 4th argument names a 0600 header file in $TMP ("auth", "session", …).
  if [[ -n "${4:-}" ]]; then args+=(-H "@$TMP/$4"); fi
  if [[ -n "${3:-}" ]]; then args+=(--data "$3"); fi
  : > "$TMP/body"
  code="$(curl "${args[@]}" "$2" 2>/dev/null)" || true
  printf '%s' "${code:-000}"
}
# First "name":"value" string field of the last body (no secrets are read this way).
field() { { grep -o "\"$1\":\"[^\"]*\"" "$TMP/body" || true; } | head -n 1 | cut -d'"' -f4; }
# CANARY_KEY=mint: one short-lived key, minted inside the new api image. Its
# only line on stdout ("<key id> <key>") goes straight into a 0600 file; the
# key never reaches a command line, the log or this script's output.
mint_key() {
  ( umask 077; dc "$TAG" run --rm --no-deps -T api pnpm --filter @rootmail/api exec tsx src/cli/canary-key.ts mint > "$TMP/minted" 2>"$TMP/mint.err" ) \
    || { log "Could not mint the canary key:"; tail -n 20 "$TMP/mint.err" >&2; return 1; }
  local line
  line="$(grep -E '^key_[A-Za-z0-9_-]+ rm_live_[A-Za-z0-9_-]+$' "$TMP/minted" | tail -n 1 || true)"
  [[ -n "$line" ]] || { log "The mint produced no key line"; return 1; }
  KEY_ID="${line%% *}"
  ( umask 077; printf 'Authorization: Bearer %s\n' "${line#* }" > "$TMP/auth" )
  : > "$TMP/minted"
  log "minted canary key $KEY_ID (revoked on exit)"
}
# Always runs from the EXIT trap once a key exists, pass or fail.
revoke_minted_key() {
  [[ -n "$KEY_ID" ]] || return 0
  local id="$KEY_ID" code
  KEY_ID=""
  if ! dc "$TAG" run --rm --no-deps -T api pnpm --filter @rootmail/api exec tsx src/cli/canary-key.ts revoke "$id" >/dev/null 2>"$TMP/revoke.err"; then
    log "URGENT: could not revoke canary key $id; revoke it in the admin console"; tail -n 20 "$TMP/revoke.err" >&2; return 1
  fi
  code="$(http GET "$PROD_API/v1/messages?limit=1" "" auth)"
  if [[ "$code" != 401 ]]; then log "URGENT: canary key $id still answers HTTP $code after revoke"; return 1; fi
  log "canary key $id revoked; the prod API rejects it (401)"
}

# The running image's sha-tag for a service, if it has one (for the rollback command).
running_tag() {
  local cid image
  cid="$(dc "$TAG" ps -q "$1")"
  [[ -n "$cid" ]] || return 0
  image="$("${D[@]}" inspect --format '{{.Config.Image}}' "$cid")"
  if [[ "${image##*:}" =~ ^sha-[0-9a-f]{40}$ ]]; then printf '%s' "${image##*:}"; fi
}

health_ok() {
  local i
  for i in $(seq 1 45); do
    if [[ "$(http GET "$1/health")" == 200 ]] && grep -q '^{"status":"ok"' "$TMP/body"; then return 0; fi
    sleep 2
  done
  log "/health on $1 never reported ok"
  return 1
}

# Signup is probed without creating anything we can't account for: the
# allowlisted address normally exists (409) or the closed-beta gate answers (403).
signup_ok() {
  local pw code
  if [[ "$TO" == "$SIMULATOR_TO" ]]; then
    # Never create an account for the test alias, even with open signup on:
    # an invalid body proves the route, rate limit and validation answer.
    code="$(http POST "$1/v1/auth/signup" '{"email":"not-an-address","password":"x"}')"
    # The API answers a body that fails validation with 422 (Errors.validation).
    if [[ "$code" == 422 || "$code" == 400 ]]; then log "signup ok: route, rate limit and validation answered (HTTP $code, nothing created)"; return 0; fi
    log "signup probe failed: HTTP $code $(field message)"; return 1
  fi
  pw="canary-$(od -An -N12 -tx1 /dev/urandom | tr -d ' \n')"
  code="$(http POST "$1/v1/auth/signup" "{\"email\":\"$TO\",\"password\":\"$pw\"}")"
  case "$code" in
    409) log "signup ok: validation, rate limit and account lookup answered (account exists)" ;;
    403) log "signup ok: the closed-beta invite gate answered" ;;
    201) log "signup ok: created an account for $TO" ;;
    *) log "signup failed: HTTP $code $(field message)"; return 1 ;;
  esac
}

# One transactional send to the allowlisted address; waits for the delivery
# event, which only arrives through the SES configuration set's event destination.
send_ok() {
  local base="$1" label="$2" code id i status
  code="$(http POST "$base/v1/messages" "{\"to\":\"$TO\",\"type\":\"transactional\",\"subject\":\"rootmail canary ($label) $TAG\",\"html\":\"<p>Canary check for $TAG. <a href=\\\"https://rootmail.io/\\\">rootmail.io</a></p>\",\"text\":\"Canary check for $TAG.\",\"tags\":[\"canary\"],\"idempotency_key\":\"canary-$label-$TAG-$$\"}" auth)"
  [[ "$code" =~ ^20[012]$ ]] || { log "test send refused: HTTP $code $(field message)"; return 1; }
  id="$(field id)"
  [[ -n "$id" ]] || { log "test send returned no message id"; return 1; }
  log "test send queued: $id"
  for i in $(seq 1 "${CANARY_EVENT_WAIT:-60}"); do
    code="$(http GET "$base/v1/messages/$id/audit" "" auth)"
    if [[ "$code" == 200 ]] && grep -q '"event":"delivered"' "$TMP/body"; then break; fi
    status="$(field status)"
    case "$status" in bounced|complained|failed|suppressed) log "test send $id ended $status"; return 1 ;; esac
    if [[ "$i" == "${CANARY_EVENT_WAIT:-60}" ]]; then log "no delivery event for $id (status ${status:-unknown}); is the configuration set attached?"; return 1; fi
    sleep 2
  done
  code="$(http GET "$base/v1/messages/$id" "" auth)"
  [[ "$code" == 200 && -n "$(field provider_message_id)" ]] || { log "stored message $id has no provider id"; return 1; }
  if ! grep -qF 'href=\"https://rootmail.io/\"' "$TMP/body" || grep -qF 'ses:no-track' "$TMP/body"; then
    log "stored HTML for $id is missing the link or opts out of tracking"; return 1
  fi
  log "test send $id delivered with the configuration set; stored HTML keeps its tracked link"
  SENT_IDS+=("$id")
}

# ── The stranger check (CANARY_KEY=mint, and only while signup is open) ──────
# Everything a stranger does, through the new api image and the live dashboard:
# sign up with no invite code, open the link in the verification email, land
# on the dashboard, send a first email from the Sandbox, read their plan, then
# delete the account. The address is on the SES mailbox simulator (signup-probe.ts), so no
# person owns or reads an inbox and nothing touches our sending reputation.
# The password is random, lives in a 0600 file for the run, and is never shown.
DASHBOARD="${DASHBOARD_URL:-https://app.rootmail.io}"
PROBE_EMAIL=""
PROBE_DELETED=0
# dash_get PATH -> "<code> <redirect url>", the page body in $TMP/body, as the new account.
dash_get() {
  local out
  : > "$TMP/body"
  out="$(curl -sS -o "$TMP/body" -w '%{http_code} %{redirect_url}' --max-time 20 -H "@$TMP/cookie" "$DASHBOARD$1" 2>/dev/null)" || true
  printf '%s' "${out:-000 }"
}
probe_cli() { dc "$TAG" run --rm --no-deps -T api pnpm --filter @rootmail/api exec tsx src/cli/signup-probe.ts "$@"; }
# Always runs from the EXIT trap once a probe account may exist, pass or fail.
cleanup_probe() {
  [[ -n "$PROBE_EMAIL" && "$PROBE_DELETED" == 0 ]] || return 0
  local email="$PROBE_EMAIL"
  PROBE_EMAIL=""
  if probe_cli delete "$email" >/dev/null 2>"$TMP/probe-delete.err"; then log "stranger check: probe account removed during clean-up"
  else log "URGENT: could not remove probe account $email; run signup-probe.ts sweep"; tail -n 20 "$TMP/probe-delete.err" >&2; return 1; fi
}
journey_ok() {
  local base="$1" code org pw token ws link i status id page
  code="$(http GET "$base/v1/beta/status")"
  if [[ "$code" != 200 ]]; then log "stranger check: beta status failed (HTTP $code)"; return 1; fi
  if ! grep -q '"open_try":true' "$TMP/body" && ! grep -q '"closed":false' "$TMP/body"; then
    log "stranger check skipped: signup needs an invite code right now"; return 0
  fi
  probe_cli sweep >/dev/null 2>&1 || true
  PROBE_EMAIL="$(probe_cli new-email 2>/dev/null | grep -E '^success\+signup-probe-[0-9]{14}-[0-9a-f]{8}@simulator\.amazonses\.com$' | tail -n 1 || true)"
  [[ -n "$PROBE_EMAIL" ]] || { log "stranger check: could not make a probe address"; return 1; }
  org="Signup check $(date -u +%Y%m%dT%H%M%SZ)"
  pw="probe-$(od -An -N18 -tx1 /dev/urandom | tr -d ' \n')"
  ( umask 077
    printf '{"email":"%s","password":"%s","name":"Signup check","organization_name":"%s"}' "$PROBE_EMAIL" "$pw" "$org" > "$TMP/signup.json"
    printf '{"email":"%s","password":"%s"}' "$PROBE_EMAIL" "$pw" > "$TMP/login.json" )
  pw=""

  # 1. Sign up with no invite code.
  code="$(http POST "$base/v1/auth/signup" "@$TMP/signup.json")"
  : > "$TMP/signup.json"
  [[ "$code" == 201 ]] || { log "stranger check: signup with no invite code answered HTTP $code $(field message)"; return 1; }
  token="$(field session_token)"
  [[ "$token" == rms_* ]] || { log "stranger check: signup returned no session"; return 1; }
  ( umask 077
    printf 'Authorization: Bearer %s\n' "$token" > "$TMP/session"
    printf 'Cookie: rm_session=%s\n' "$token" > "$TMP/cookie" )
  token=""
  log "stranger check: signed up with no invite code"

  # 2. The verification email arrives, and its link works.
  probe_cli verify-link "$PROBE_EMAIL" "${CANARY_EVENT_WAIT:-60}" > "$TMP/verify" 2>"$TMP/verify.err" || {
    log "stranger check: the verification email was not handed to SES ($(grep '^status ' "$TMP/verify" || echo 'status unknown'))"; return 1; }
  link="$(grep -E '^link /verify-email\?token=[A-Za-z0-9%._~-]+$' "$TMP/verify" | tail -n 1 | cut -d' ' -f2 || true)"
  : > "$TMP/verify"
  [[ -n "$link" ]] || { log "stranger check: the verification email has no link"; return 1; }
  code="$(http GET "$DASHBOARD$link")"
  [[ "$code" == 200 ]] && grep -q 'Confirm your email' "$TMP/body" || { log "stranger check: the verification link's page answered HTTP $code"; return 1; }
  code="$(http POST "$base/v1/auth/verify-email" "{\"token\":\"${link#*token=}\"}")"
  link=""
  [[ "$code" == 200 ]] && grep -q '"verified":true' "$TMP/body" || { log "stranger check: verifying the email answered HTTP $code $(field message)"; return 1; }
  code="$(http GET "$base/v1/auth/me" "" session)"
  [[ "$code" == 200 ]] && grep -q '"email_verified":true' "$TMP/body" || { log "stranger check: the account is not verified after the link (HTTP $code)"; return 1; }
  log "stranger check: verification email sent and its link confirmed the address"

  # 3. The dashboard opens for them. A new account lands on onboarding first,
  # whose last step is the first send; once onboarding is done, Mail opens.
  local out landed=""
  # /compose is a redirect to /messages/new (the Send page), so the check
  # asks for that page itself.
  for page in /messages /messages/new; do
    out="$(dash_get "$page")"; code="${out%% *}"
    if [[ "$code" =~ ^30[1278]$ && "${out#* }" == */onboarding ]]; then
      out="$(dash_get /onboarding)"; code="${out%% *}"
      if [[ "$code" != 200 ]] || ! grep -q 'Send your first email' "$TMP/body"; then
        log "stranger check: onboarding answered HTTP $code for the new account"; return 1
      fi
      landed="onboarding"
      continue
    fi
    if [[ "$code" != 200 ]] || grep -q 'Cannot reach the rootmail API' "$TMP/body"; then
      log "stranger check: dashboard $page answered HTTP $code for the new account"; return 1
    fi
    landed="${landed:-Mail}"
  done
  log "stranger check: the dashboard opens for the new account (lands on ${landed:-Mail})"

  # 4. A first send from their Sandbox, to the delivered test address.
  ws="$(probe_cli sandbox "$PROBE_EMAIL" 2>/dev/null | grep -E '^workspace ws_[A-Za-z0-9]+$' | tail -n 1 | cut -d' ' -f2 || true)"
  [[ -n "$ws" ]] || { log "stranger check: the account has no Sandbox workspace"; return 1; }
  ( umask 077; cp "$TMP/session" "$TMP/session-sandbox"; printf 'x-rootmail-workspace: %s\n' "$ws" >> "$TMP/session-sandbox" )
  code="$(http POST "$base/v1/messages" "{\"to\":\"$SIMULATOR_TO\",\"type\":\"transactional\",\"subject\":\"My first rootmail email\",\"html\":\"<p>Hello from a new account.</p>\",\"text\":\"Hello from a new account.\"}" session-sandbox)"
  [[ "$code" =~ ^20[012]$ ]] || { log "stranger check: first send refused: HTTP $code $(field message)"; return 1; }
  id="$(field id)"
  for i in $(seq 1 "${CANARY_EVENT_WAIT:-60}"); do
    code="$(http GET "$base/v1/messages/$id/audit" "" session-sandbox)"
    if [[ "$code" == 200 ]] && grep -q '"event":"delivered"' "$TMP/body"; then break; fi
    status="$(field status)"
    case "$status" in bounced|complained|failed|suppressed) log "stranger check: first send $id ended $status"; return 1 ;; esac
    if [[ "$i" == "${CANARY_EVENT_WAIT:-60}" ]]; then log "stranger check: no delivery event for first send $id"; return 1; fi
    sleep 2
  done
  log "stranger check: first send $id delivered"

  # 5. Their plan is Free with room for clients, and adding one is open to them.
  # The domain is not a real one, so nothing is registered with SES: a 422 is
  # the form's own answer, where a 402 or 403 would mean the door is shut.
  code="$(http GET "$base/v1/billing" "" session)"
  if [[ "$code" != 200 ]] || ! grep -q '"standing":"' "$TMP/body" || ! grep -Eq '"clients":[1-9]' "$TMP/body"; then
    log "stranger check: the plan answered HTTP $code, or has no room for clients $(field message)"; return 1
  fi
  status="closed"; grep -q '"purchases_open":true' "$TMP/body" && status="open"
  code="$(http POST "$base/v1/sub-tenants" '{"name":"Client check","sending_domain":"not a domain"}' session)"
  [[ "$code" == 422 ]] || { log "stranger check: adding a client domain answered HTTP $code $(field message)"; return 1; }
  log "stranger check: the plan has room for clients; paid plans are $status"
  # Said, not required: whether a stranger may connect their own SES, Mailgun or SMTP.
  status="for flagged accounts only"
  code="$(http GET "$base/v1/sending-provider" "" session)"
  [[ "$code" == 200 ]] && grep -q '"byo":true' "$TMP/body" && status="open"
  log "stranger check: connecting your own sender is $status"

  # 6. They can delete the account, and it is gone.
  code="$(http DELETE "$base/v1/account" "{\"confirm\":\"$org\"}" session)"
  [[ "$code" == 200 ]] && grep -q '"deleted":true' "$TMP/body" || { log "stranger check: deleting the account answered HTTP $code $(field message)"; return 1; }
  PROBE_DELETED=1
  code="$(http POST "$base/v1/auth/login" "@$TMP/login.json")"
  : > "$TMP/login.json"; : > "$TMP/session"; : > "$TMP/session-sandbox"; : > "$TMP/cookie"
  [[ "$code" == 401 ]] || { log "URGENT: the deleted probe account still signs in (HTTP $code)"; return 1; }
  log "stranger check passed: signup, email link, dashboard, first send, plan and account deletion all work"
}

# Keyless mode only: the public beta status answers with JSON.
beta_status_ok() {
  local code
  code="$(http GET "$1/v1/beta/status")"
  if [[ "$code" != 200 ]] || ! grep -q '^{' "$TMP/body"; then log "beta status failed: HTTP $code"; return 1; fi
  local seats
  seats="$({ grep -o '"seats_left":[0-9]*' "$TMP/body" || true; } | head -n 1 | cut -d: -f2)"
  log "beta status ok (seats_left=${seats:-unknown})"
}
skipped_banner() {
  log "=================================================================="
  log "SKIPPED ($1): test send, delivery event and tracking checks (no CANARY_API_KEY)."
  log "Health-only canary. If this diff touches mail, run a manual inbound/send check."
  log "=================================================================="
}

worker_logs_ok() {
  local cid
  cid="$(dc "$TAG" ps -q worker)"
  [[ -n "$cid" ]] || { log "no worker container"; return 1; }
  "${D[@]}" logs --since "$1" "$cid" > "$TMP/worker.log" 2>&1 || true
  grep -q 'rootmail worker ready' "$TMP/worker.log" || { log "worker never logged ready"; return 1; }
  if grep -Eq 'worker error:|Unhandled|uncaughtException' "$TMP/worker.log"; then log "worker logged errors since the swap"; return 1; fi
}

SENT_IDS=()
# Quiet validation never prints interpolated secrets.
dc "$TAG" config --quiet
PREV_API="$(running_tag api)"
PREV_WORKER="$(running_tag worker)"
log "Pulling api and worker $TAG while prod keeps running"
"${D[@]}" pull "$NS/rootmail-api:$TAG" >/dev/null
"${D[@]}" pull "$NS/rootmail-worker:$TAG" >/dev/null
if [[ "${MIGRATE:-0}" == 1 ]]; then
  log "Running migrations first (reviewed as backward compatible)"
  dc "$TAG" run --rm --no-deps api pnpm db:migrate
fi

if [[ "$MINT" == 1 ]]; then
  mint_key
  HAVE_KEY=1
fi

log "Starting the canary api on 127.0.0.1:$PORT"
CANARY_UP=1
dcc "$TAG" run -d --no-deps --name "$CANARY" -p "127.0.0.1:$PORT:4000" api >/dev/null
CANARY_URL="http://127.0.0.1:$PORT"
health_ok "$CANARY_URL"
if [[ "$HAVE_KEY" == 1 ]]; then
  signup_ok "$CANARY_URL"
  send_ok "$CANARY_URL" api
  if [[ "$MINT" == 1 ]]; then journey_ok "$CANARY_URL"; fi
else
  beta_status_ok "$CANARY_URL"
  signup_ok "$CANARY_URL"
  skipped_banner "canary api"
fi
remove_canary

log "Canary passed; swapping the api to $TAG"
TAG="$TAG" MIGRATE=0 "$HERE/deploy-host.sh" api
API_ROLLBACK="TAG=${PREV_API:-<previous sha tag>} ./deploy-host.sh api"

log "Swapping the worker to $TAG (no parallel consumer; short swap, automatic rollback)"
SINCE="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
if ! TAG="$TAG" MIGRATE=0 "$HERE/deploy-host.sh" worker; then
  log "Worker failed its health check and deploy-host restored the previous image."
  die "The api stays on $TAG. To roll it back: $API_ROLLBACK"
fi
if [[ "$HAVE_KEY" == 1 ]]; then
  worker_check() { worker_logs_ok "$SINCE" && send_ok "$PROD_API" worker; }
else
  worker_check() { worker_logs_ok "$SINCE"; }
fi
if ! worker_check; then
  [[ -s "$TMP/worker.log" ]] && { log "Worker log since the swap (last 50 lines):"; tail -n 50 "$TMP/worker.log" >&2; }
  if [[ -n "$PREV_WORKER" ]]; then
    log "Rolling the worker back to $PREV_WORKER"
    TAG="$PREV_WORKER" MIGRATE=0 "$HERE/deploy-host.sh" worker || log "URGENT: worker rollback failed; the previous image is held by its rootmail-rollback-worker-* container"
  else
    log "URGENT: no sha tag recorded for the previous worker; restore it from its rootmail-rollback-worker-* holder"
  fi
  die "Worker check failed. The api stays on $TAG. To roll it back: $API_ROLLBACK"
fi

# Who holds the beta seats, as the public count sees it. Read-only, never fails
# the release; addresses are printed as their domain only.
log "Beta seats after this release:"
dc "$TAG" run --rm --no-deps -T api pnpm --filter @rootmail/api exec tsx src/cli/beta-seats.ts >&2 2>/dev/null \
  || log "beta seat readout unavailable (release unaffected)"

if [[ "$HAVE_KEY" != 1 ]]; then
  skipped_banner "worker"
  cat <<DONE
api and worker passed HEALTH-ONLY checks on $TAG. Test sends SKIPPED (no CANARY_API_KEY).
Rollback (previous containers' images are retained):
  $API_ROLLBACK
  TAG=${PREV_WORKER:-<previous sha tag>} ./deploy-host.sh worker
Manual check recommended if this diff touches mail: send one email to $TO,
reply to it, and confirm the reply appears in Replies and opens are tracked.
DONE
  exit 0
fi
if [[ "$TO" == "$SIMULATOR_TO" ]]; then
  cat <<DONE
api and worker verified on $TAG. Canary test sends to the SES mailbox simulator: ${SENT_IDS[*]}
Rollback (previous containers' images are retained):
  $API_ROLLBACK
  TAG=${PREV_WORKER:-<previous sha tag>} ./deploy-host.sh worker
DONE
  exit 0
fi
cat <<DONE
api and worker verified on $TAG. Canary test sends: ${SENT_IDS[*]}
Rollback (previous containers' images are retained):
  $API_ROLLBACK
  TAG=${PREV_WORKER:-<previous sha tag>} ./deploy-host.sh worker
Inbound reply check: from $TO, reply to "rootmail canary (worker) $TAG"; within
a minute it should appear in that workspace's Replies. Opens: opening the email
loads the SES open pixel, and GET /v1/messages/<id> then shows opened_at.
DONE
