# Production app-host sizing: t4g.medium → t4g.small

## Initial evidence and decision

The Dec 6 read-only audit found a 3,824 MiB live application host. Across about 1,240 ten-minute sysstat observations from Nov 28 to Dec 6, the lowest `MemAvailable` was 2,410 MiB, or 1,414 MiB observed nonavailable at the sampled maximum. App-container cgroup lifetime peaks summed to approximately 1.14 GiB; those peaks are not necessarily concurrent and are not added to the host total. All six app containers showed no OOM/restart, and API health reported Postgres and Redis OK. Cloud CPU in the checked window averaged about 5.1%, with an observed peak of about 52.3% and credits full. This evidence supports testing t4g.small; it does not resolve short spikes, startup, or release overlap on a 2 GiB host. No need to repeat the existing nine-day steady-state collection to proceed to candidate testing.

Expected savings are approximately $12/month on the EC2 app compute line if the same region and On-Demand schedule apply. EBS, IP, transfer, RDS, Redis and other services are outside this change. Do not buy a commitment as part of the test.

## Observe, don't change

Use the standard release images and the same six-service topology as production. Use a separately approved, isolated ARM64 candidate and authorized non-production dependencies and credentials. Do not reuse working SES keys or send real mail during this check. Do not imply that an isolated-host result verifies AWS production behavior. A memory-hard container cap, deleting an app service, or dropping swap configuration to make the dashboard look green is not part of this plan.

Prerequisites: Ubuntu/Linux with procfs, memory PSI, GNU coreutils, Bash and Docker access. The sampler reads host counters and only runs Docker `ps` and narrowly formatted `inspect`. It reads no Compose environment, URI, credentials, application payloads, or logs. Output is UTC. Run as a user already authorized to query Docker on that host.

```sh
# Current host report-only, if useful during an existing window. Optional.
bash scripts/prod-sizing-preflight.sh --phase steady --seconds 300

# Isolated 2 GiB candidate: start the observer in the first two minutes,
# before all services are healthy. Use an out-of-band early-boot metric
# or an observer arranged before candidate Docker startup for pre-SSH spikes.
bash scripts/prod-sizing-preflight.sh --phase boot --seconds 600 --gate

# In a separate session, observe across one authorized representative deploy.
# Start the observer before deploying. Do not combine the two commands in CI.
bash scripts/prod-sizing-preflight.sh --phase deploy --seconds 900 --gate
```

For the offline candidate use the rehearsal below; the [guarded release workflow](deploy-runbook.md) remains the production release reference. Capture its receipt and public or isolated HTTPS smoke, API dependency health, worker heartbeat/job canary, CloudWatch credit trend and normal workload coverage separately. The script watches active container IDs and detects container replacement for the deploy window. It does not prove the canary, real load or pre-observer boot period occurred. Keep both snapshots and the deployment receipt. Do not use AWS stop/start, an intentionally failed health probe, or an artificial memory spike against production to obtain evidence.

Gate opinion: on the 2 GiB-class candidate, require at least 512 MiB minimum observed `MemAvailable`, no observed swap I/O/OOM/restarts/failed post-start Docker observations and no more than one second of full memory stall, with all six services healthy for the final minute. A late or transition-free startup window fails as unproven. The gate does not recommend or execute any production change. No capacity or cost is claimed saved before a successful authorized cutover.

## Maintenance approval and rollback

After candidate boot and normal release evidence pass, propose a dated low-traffic maintenance window with planned interruption, service ownership, a current immutable image set and actual recovery estimate. Confirm exact existing instance ID/AMI architecture, Elastic IP association, EBS-backed root and data retention, and fresh backup/restoration path. A stop/start is required to modify this instance type; it interrupts the only app host and can change an ephemeral public address even when managed DB and cache continue running. No production operation is part of this PR.

If authorized, monitor the same six service health checks plus HTTPS/login/API/worker checks immediately after starting. Revert to t4g.medium in the same maintenance window if any health, memory or smoke gate fails. That rollback also needs a stop/modify/start. Preserve images, data, network and secrets; do not prune or delete anything. Check actual EC2 usage after cutover rather than reporting projected savings as realized.

## Offline rehearsal on one isolated candidate

Dedicated, explicitly approved Linux ARM64 2 GiB candidate only; never production, a shared host, or a remote Docker daemon. Python 3 with PyYAML, Compose v2, Bash and systemd are required. The six backend/frontend images, local PostgreSQL 18 and Valkey 7.2 are pinned to the native ARM manifests verified in [the checked-in lock](sizing-rehearsal-arm64-lock.json). The [base-to-release comparison](https://github.com/Robertpaschal/rootmail/compare/0aeffbf81004925e3ec8e72b665e5473f9b3910a...90f9d2e64a985219261dec07c924cf0879a56b12) is four commits. API/worker pool configuration changed; Drizzle's migrator, schema and migration directory did not. Apply the baseline schema only to a disposable DB. No real mail, credentials, published ports or production data. Local dependencies count against the 2 GiB, which is conservative for memory; synthetic load, backend test mode and absence of SES/proxy traffic do not constitute production acceptance.

**Prepare (before reboot, as the candidate operator).** Keep the checkout and plans on disk that survives reboot; in the examples the checkout is `/opt/rootmail-sizing`. Execute commands from a shell with `set -euo pipefail`. A nonempty Docker host or pre-existing rehearsal network is a stop, not a cleanup instruction.

```sh
set -euo pipefail
cd /opt/rootmail-sizing
unset DOCKER_HOST DOCKER_CONTEXT COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_ENV_FILES
export COMPOSE_DISABLE_ENV_FILE=1
test "$(uname -m)" = aarch64
test "$(docker context show)" = default
containers=$(docker ps -aq)
networks=$(docker network ls --filter name='^rootmail-sizing-isolated$' -q)
test -z "$containers"
test -z "$networks"
python3 scripts/render-sizing-rehearsal.py --compose docker-compose.prod.yml \
  --pins docs/sizing-rehearsal-arm64-lock.json --out ./rehearsal-plan
cd rehearsal-plan
for plan in deps.json baseline.json canary.json release.json; do
  docker compose -f "$plan" config -q
  refs=$(docker compose -f "$plan" config --images)
  while IFS= read -r ref; do
    # Preload on the approved candidate before the measured window only.
    docker image inspect "$ref" >/dev/null 2>&1 || docker pull --platform linux/arm64 "$ref"
    test "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$ref")" = linux/arm64
  done <<< "$refs"
done
docker compose -f deps.json up -d --no-build --pull never --wait
test "$(docker network inspect --format '{{.Internal}}/{{index .Labels "rootmail.sizing"}}' rootmail-sizing-isolated)" = true/true
docker compose -f baseline.json run --rm --no-deps -T api pnpm db:migrate
docker compose -f deps.json stop
```

**Earliest boot observer.** Before the approved **candidate-only** reboot, create and enable (do not start) `rootmail-sizing-observer.service` on that candidate. Use a persistent checkout and boot logs. Start no apps until the journal contains the first tab-separated sample (not just the header). The observer measures from Docker readiness, not initial kernel boot; its own gate rejects starts after 120 seconds.

```ini
[Unit]
Description=Rootmail offline candidate boot observer
Requires=docker.service
After=docker.service

[Service]
Type=simple
ExecStart=/usr/bin/bash /opt/rootmail-sizing/scripts/prod-sizing-preflight.sh --phase boot --seconds 600 --gate

[Install]
WantedBy=multi-user.target
```

After reboot, inspect `journalctl -b -u rootmail-sizing-observer.service` and confirm it has started, then on the same verified candidate:

```sh
set -euo pipefail
cd /opt/rootmail-sizing/rehearsal-plan
unset DOCKER_HOST DOCKER_CONTEXT COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_ENV_FILES
export COMPOSE_DISABLE_ENV_FILE=1
test "$(docker context show)" = default
test "$(docker network inspect --format '{{.Internal}}/{{index .Labels "rootmail.sizing"}}' rootmail-sizing-isolated)" = true/true
docker compose -f deps.json start --wait
docker compose -f deps.json exec -T postgres psql -U rootmail -d rootmail -Atc \
  "select count(*) > 0 from drizzle.__drizzle_migrations" | grep -qx t
docker compose -f baseline.json up -d --no-build --pull never --wait
```

Dependency restart uses `start` on the existing containers to keep PostgreSQL's volume and avoid remigration; never use `down`, `up --force-recreate`, or remove its volume between preparation and boot. If the retained DB check fails, stop and record a blocked boot trial. Don't fix it within the measured window. Keep the completed journal and only continue if it passes.

**Deploy overlap (separate 900-second sampler).** Start `bash /opt/rootmail-sizing/scripts/prod-sizing-preflight.sh --phase deploy --seconds 900 --gate` before doing anything below. Wait for its first sample and verify the six baseline services are healthy. Then:

```sh
set -euo pipefail
cd /opt/rootmail-sizing/rehearsal-plan
unset DOCKER_HOST DOCKER_CONTEXT COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_ENV_FILES
export COMPOSE_DISABLE_ENV_FILE=1
test "$(docker context show)" = default
test "$(docker network inspect --format '{{.Internal}}/{{index .Labels "rootmail.sizing"}}' rootmail-sizing-isolated)" = true/true
docker compose -f canary.json up -d --no-build --pull never --wait api-canary
docker compose -f baseline.json ps
docker compose -f canary.json ps
docker compose -f canary.json down
for service in api worker marketing developers dashboard admin; do
  docker compose -f release.json up -d --no-deps --no-build --pull never --wait "$service"
done
docker compose -f release.json ps
```

The separate canary cannot receive an external request. Retain both sampler results, candidate Compose receipts and the lock. A pass supports a maintenance decision but does not approve resizing production.
