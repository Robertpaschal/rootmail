#!/usr/bin/env bash
# Build a production host from nothing: a fresh Ubuntu 24.04 ARM server, as root.
#
#   SHA=<full commit> ./new-host.sh             the real thing; needs the four env files
#   SHA=<full commit> ./new-host.sh --practice  throwaway settings, its own database, no mail
#
# The real run stops before Caddy, because certificates need the public address.
# It prints the last steps. Never start its worker while another one is running.
set -euo pipefail

: "${SHA:?Set SHA to a full commit on main}"
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "SHA must be a full 40-character commit" >&2; exit 2; }
MODE="${1:-real}"
ROOT=/home/ubuntu/rootmail
RAW="https://raw.githubusercontent.com/Robertpaschal/rootmail/${FILES_REF:-$SHA}" # FILES_REF only to try unreleased files
export TAG="sha-$SHA"
say() { echo "[new-host] $(date -u +%T) $*"; }

mkdir -p "$ROOT" /home/ubuntu/caddy
cd "$ROOT"
if [[ "$MODE" != --practice ]]; then
  for f in .env.prod .env.api.prod .env.worker.prod .env.queue.prod; do
    [[ -s "$f" ]] || { echo "Put $f in $ROOT first (docs/deploy-runbook.md, \"A lost host\")" >&2; exit 1; }
  done
fi

say "installing Docker and adding swap"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq docker.io docker-compose-v2 >/dev/null
systemctl enable --now docker >/dev/null 2>&1
if [[ ! -f /swapfile ]]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo 'vm.swappiness=10' > /etc/sysctl.d/99-rootmail.conf && sysctl -q --system
fi

say "fetching the release files"
fetch() { curl -fsSL --retry 5 "$RAW/$1" -o "$2"; }
fetch docker-compose.prod.yml docker-compose.prod.yml
fetch docker-compose.queue.yml docker-compose.queue.yml
fetch infra/host/docker-compose.host.yml docker-compose.host.yml
fetch infra/host/Caddyfile /home/ubuntu/caddy/Caddyfile
fetch scripts/deploy-host.sh deploy-host.sh
fetch scripts/deploy-canary.sh deploy-canary.sh
chmod +x deploy-host.sh deploy-canary.sh

if [[ "$MODE" == --practice ]]; then
  say "writing throwaway settings"
  umask 077
  secret() { openssl rand -hex 32; }
  Q=$(secret) P=$(secret)
  echo "VALKEY_PASSWORD=$Q" > .env.queue.prod
  cat > .env.api.prod <<ENV
DATABASE_URL=postgres://postgres:$P@practice-db:5432/postgres
REDIS_URL=redis://:$Q@queue:6379
MAIL_PROVIDER=mock
MAILDIR=/tmp/mail
DNS_VERIFY_MODE=live
ROOTMAIL_DOMAIN=example.com
PUBLIC_API_URL=http://api:4000
DASHBOARD_URL=http://127.0.0.1:3001
MARKETING_URL=http://127.0.0.1:3000
INTERNAL_API_SECRET=$(secret)
LINK_SIGNING_SECRET=$(secret)
ENCRYPTION_KEY=$(secret)
PROOF_SIGNING_KEY=$(openssl genpkey -algorithm ed25519 | awk '{printf "%s\\n", $0}')
ENV
  cp .env.api.prod .env.worker.prod
  cp .env.api.prod .env.prod
fi

dc() { docker compose --env-file .env.prod -f docker-compose.prod.yml -f docker-compose.host.yml "$@"; }
say "starting the queue store"
docker compose -f docker-compose.queue.yml up -d --wait --quiet-pull
if [[ "$MODE" == --practice ]]; then
  docker run -d --name practice-db --network rootmail-queue -e POSTGRES_PASSWORD="$P" postgres:18 >/dev/null
  until docker exec practice-db pg_isready -q -h 127.0.0.1; do sleep 1; done
fi

say "pulling the six images"
dc config --quiet
dc pull --quiet 2>/dev/null
if [[ "$MODE" == --practice ]]; then
  say "building an empty database"
  dc run --rm --no-deps -T api pnpm db:migrate 2>&1 | tail -3
fi
# One group at a time: six services starting together on two small cores can
# leave the worker short of time to report in.
start() {
  dc up -d --wait --wait-timeout 240 --pull never "$@" 2>&1 | grep -iE 'healthy|error|exited' || true
  for svc in "$@"; do
    [[ "$(docker inspect -f '{{.State.Health.Status}}' "rootmail-$svc-1")" == healthy ]] || {
      echo "$svc did not become healthy:"; dc logs --tail 40 "$svc"
      docker inspect -f '{{json .State}}' "rootmail-$svc-1" | cut -c1-1200; exit 1
    }
  done
}
say "starting the api and worker"
start api worker
say "starting the four sites"
start marketing developers dashboard admin
dc ps --format 'table {{.Service}}\t{{.Status}}' 2>/dev/null
curl -fsS http://127.0.0.1:4000/health; echo
for port in 3000 3001 3002 3004; do
  curl -s -o /dev/null -w "port $port answers %{http_code}\n" "http://127.0.0.1:$port/"
done
free -m | sed -n 1,3p

if [[ "$MODE" == --practice ]]; then
  docker run --rm -v /home/ubuntu/caddy/Caddyfile:/etc/caddy/Caddyfile caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile 2>&1 | tail -1
  say "PRACTICE PASSED"
else
  cat <<'NEXT'
Everything answers on this machine. To finish:
  1. Move the production Elastic IP to this server.
  2. docker run -d --name caddy --restart unless-stopped --network host \
       -v /home/ubuntu/caddy/Caddyfile:/etc/caddy/Caddyfile \
       -v caddy_data:/data -v caddy_config:/config caddy:2-alpine
  3. Set the repository variable DEPLOY_INSTANCE_ID to this server's id.
  4. Look in the database for messages still marked queued: the old queue is gone.
NEXT
fi
