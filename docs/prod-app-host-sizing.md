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

Use the existing [guarded release workflow](deploy-runbook.md) for the candidate deployment, including the API/worker canary if that is the actual normal release path. Capture its receipt and public or isolated HTTPS smoke, API dependency health, worker heartbeat/job canary, CloudWatch credit trend and normal workload coverage separately. The script watches active container IDs and detects container replacement for the deploy window. It does not prove the canary, real load or pre-observer boot period occurred. Keep both snapshots and the deployment receipt. Do not use AWS stop/start, an intentionally failed health probe, or an artificial memory spike against production to obtain evidence.

Gate opinion: on the 2 GiB-class candidate, require at least 512 MiB minimum observed `MemAvailable`, no observed swap I/O/OOM/restarts/failed post-start Docker observations and no more than one second of full memory stall, with all six services healthy for the final minute. A late or transition-free startup window fails as unproven. The gate does not recommend or execute any production change. No capacity or cost is claimed saved before a successful authorized cutover.

## Maintenance approval and rollback

After candidate boot and normal release evidence pass, propose a dated low-traffic maintenance window with planned interruption, service ownership, a current immutable image set and actual recovery estimate. Confirm exact existing instance ID/AMI architecture, Elastic IP association, EBS-backed root and data retention, and fresh backup/restoration path. A stop/start is required to modify this instance type; it interrupts the only app host and can change an ephemeral public address even when managed DB and cache continue running. No production operation is part of this PR.

If authorized, monitor the same six service health checks plus HTTPS/login/API/worker checks immediately after starting. Revert to t4g.medium in the same maintenance window if any health, memory or smoke gate fails. That rollback also needs a stop/modify/start. Preserve images, data, network and secrets; do not prune or delete anything. Check actual EC2 usage after cutover rather than reporting projected savings as realized.

## Offline six-service boot and deploy-overlap rehearsal

Run this only on an explicitly approved, empty Linux ARM64 2 GiB candidate, never on the live host or a remote Docker context. The fixture uses one candidate and counts its local Postgres/Valkey in host memory; that makes host memory conservative versus the managed dependencies, but its workload and backend `NODE_ENV=test` are not production-equivalent. No public ports, no production credentials, no real mail, no production data, no external network for containers. The generator never runs Docker, provisions anything, or fetches images.

Use Python 3 with PyYAML, Docker Compose v2, and the release workflow's native ARM images. Prepare a JSON lock file from approved, locally obtained artifact metadata. Schema: `{"namespace":"pachal","baseline":{"revision":"<40 hex>","digests":{...}},"release":{"revision":"<40 hex>","digests":{...}},"fixtures":{"postgres":"sha256:<64 hex>","valkey":"sha256:<64 hex>"}}`. Each application digest map must have api, worker, marketing, developers, dashboard and admin. Baseline and release must be separate real releases, and fixtures should be pinned ARM PostgreSQL 18/Valkey 7.2 as used by existing ARM acceptance. Verify each exact image reference and native architecture locally before entering the measured window; don't substitute moving tags or pull during the trial. Have the fixture DB seeded with baseline migration only and use a release pair that requires no database migration; migration-heavy releases need separate evidence.

Generate from a clean checkout of the actual production Compose topology:

```sh
python3 scripts/render-sizing-rehearsal.py --compose docker-compose.prod.yml \
  --pins rehearsal-locked-images.json --out /tmp/rootmail-sizing-plan
cd /tmp/rootmail-sizing-plan || exit 1
unset DOCKER_HOST DOCKER_CONTEXT COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_ENV_FILES
export COMPOSE_DISABLE_ENV_FILE=1
test "$(uname -m)" = aarch64 || exit 1
test "$(docker context show)" = default || exit 1
test -z "$(docker ps -aq)" || exit 1
test -z "$(docker network ls --filter name='^rootmail-sizing-isolated
for input in *.json; do
  docker compose -f "$input" config -q || exit 1
  for image in $(docker compose -f "$input" config --images); do
    test "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image")" = linux/arm64 || exit 1
  done
done
docker compose -f deps.json up -d --no-build --pull never --wait || exit 1
test "$(docker network inspect --format '{{.Internal}}/{{index .Labels "rootmail.sizing"}}' rootmail-sizing-isolated)" = true/true || exit 1
docker compose -f baseline.json run --rm --no-deps -T api pnpm db:migrate
```

Before the measured clean boot, the dedicated candidate operator must verify the fixture DB remains intact across the rehearsal reboot, that the baseline app stack is absent, and arrange to start the memory observer within 120 seconds of host boot. Do not use production automation. Start the sampler in one terminal and activate the six services in another:

```sh
# Terminal A, within 120 seconds of boot, before activating the applications:
bash /path/to/rootmail/scripts/prod-sizing-preflight.sh --phase boot --seconds 600 --gate
# Terminal B:
test "$(uname -m)" = aarch64 || exit 1
docker compose -f deps.json up -d --no-build --pull never --wait || exit 1
test "$(docker network inspect --format '{{.Internal}}/{{index .Labels "rootmail.sizing"}}' rootmail-sizing-isolated)" = true/true || exit 1
docker compose -f baseline.json up -d --no-build --pull never --wait || exit 1
```

After accepting the boot result, start the deployment sampler separately. Reproduce overlap: the old stack stays up while the new API starts, then the candidate API is removed before the normal API and worker replacement order. Keep both receipts. The existing SES canary launcher is intentionally not used: it has production-address and live delivery checks. The following is a memory and isolated dependency health rehearsal, not SES/event, proxy, full smoke or workload acceptance.

```sh
# Terminal A:
bash /path/to/rootmail/scripts/prod-sizing-preflight.sh --phase deploy --seconds 900 --gate
# Terminal B; execute all lines on the same verified candidate:
test "$(docker network inspect --format '{{.Internal}}/{{index .Labels "rootmail.sizing"}}' rootmail-sizing-isolated)" = true/true || exit 1
docker compose -f canary.json up -d --no-build --pull never --wait api-canary || exit 1
docker compose -f baseline.json ps
docker compose -f canary.json ps
docker compose -f canary.json down || exit 1
for svc in api worker marketing developers dashboard admin; do
  docker compose -f release.json up -d --no-deps --no-build --pull never --wait "$svc" || exit 1
done
docker compose -f release.json ps
```

Do not perform an app release during the boot window. Stop after any failed gate; a single candidate is sufficient to collect the controlled evidence, not to eliminate AWS maintenance risk. Retain the JSON inputs, Compose health receipts and memory summaries. The optional mock message/queue end-to-end check is covered by the existing ARM runtime acceptance (`scripts/check-runtime-images.mjs`); its host-route smoke cannot be dropped into this network-isolated harness as written. No test traffic was sent by the generator.
 -q)" || exit 1
for input in *.json; do
  docker compose -f "$input" config -q || exit 1
  for image in $(docker compose -f "$input" config --images); do
    test "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image")" = linux/arm64 || exit 1
  done
done
docker compose -f deps.json up -d --no-build --pull never --wait || exit 1
test "$(docker network inspect --format '{{.Internal}}/{{index .Labels "rootmail.sizing"}}' rootmail-sizing-isolated)" = true/true || exit 1
docker compose -f baseline.json run --rm --no-deps -T api pnpm db:migrate
```

Before the measured clean boot, the dedicated candidate operator must verify the fixture DB remains intact across the rehearsal reboot, that the baseline app stack is absent, and arrange to start the memory observer within 120 seconds of host boot. Do not use production automation. Start the sampler in one terminal and activate the six services in another:

```sh
# Terminal A, within 120 seconds of boot, before activating the applications:
bash /path/to/rootmail/scripts/prod-sizing-preflight.sh --phase boot --seconds 600 --gate
# Terminal B, after proving the existing labeled network is still internal:
docker compose -f deps.json up -d --no-build --pull never --wait || exit 1
docker compose -f baseline.json up -d --no-build --pull never --wait
```

After accepting the boot result, start the deployment sampler separately. Reproduce overlap: the old stack stays up while the new API starts, then the candidate API is removed before the normal API and worker replacement order. Keep both receipts. The existing SES canary launcher is intentionally not used: it has production-address and live delivery checks. The following is a memory and isolated dependency health rehearsal, not SES/event, proxy, full smoke or workload acceptance.

```sh
# Terminal A:
bash /path/to/rootmail/scripts/prod-sizing-preflight.sh --phase deploy --seconds 900 --gate
# Terminal B; execute all lines on the same verified candidate:
test "$(docker network inspect --format '{{.Internal}}/{{index .Labels "rootmail.sizing"}}' rootmail-sizing-isolated)" = true/true || exit 1
docker compose -f canary.json up -d --no-build --pull never --wait api-canary || exit 1
docker compose -f baseline.json ps
docker compose -f canary.json ps
docker compose -f canary.json down || exit 1
for svc in api worker marketing developers dashboard admin; do
  docker compose -f release.json up -d --no-deps --no-build --pull never --wait "$svc" || exit 1
done
docker compose -f release.json ps
```

Do not perform an app release during the boot window. Stop after any failed gate; a single candidate is sufficient to collect the controlled evidence, not to eliminate AWS maintenance risk. Retain the JSON inputs, Compose health receipts and memory summaries. The optional mock message/queue end-to-end check is covered by the existing ARM runtime acceptance (`scripts/check-runtime-images.mjs`); its host-route smoke cannot be dropped into this network-isolated harness as written. No test traffic was sent by the generator.
