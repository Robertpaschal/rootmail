# Deploy runbook

## Production infrastructure

One ARM host, `i-0b7b3474488dc906b` (`t4g.small`, 2 vCPU, 2 GB, 20 GB disk, web IP
`32.195.196.221`), runs the six app containers, Caddy and the queue store. The
host has a 2 GB swap file (`/swapfile`, swappiness 10) as headroom for a release,
when a canary runs beside production. AWS bills no `t4g.small` hours up to 750 a
month until 31 December 2027; after that the size costs about $12 a month.

| part | where | notes |
|---|---|---|
| six apps and Caddy | the host | `docker-compose.prod.yml` + host overlay |
| queue store | the host | `docker-compose.queue.yml`, see below |
| PostgreSQL 18 | RDS `rootmail-prod`, `db.t4g.micro` | 7 days of automated backups, deletion protection |

This is a single-host stack, not high availability.

### Queue store

BullMQ jobs, idempotency keys and rate limits live in Valkey 7.2 in its own
Compose project, `rootmail-queue`, so releasing an app never touches it. It is
reachable only as `queue:6379` on the private `rootmail-queue` network, which
`docker-compose.host.yml` attaches to the api, the worker and their canaries. No
port is published.

- Start or update: `sudo docker compose -f docker-compose.queue.yml up -d`.
- Password: `.env.queue.prod` (root, 0600), the same value as in `REDIS_URL` in
  `.env.prod`, `.env.api.prod` and `.env.worker.prod`. Never print either.
- Data: volume `rootmail_queue_data`, append-only file synced every second, so a
  restart loses about one second of writes at most. `noeviction` is required:
  jobs are data, not cache.
- Limits: 128 MB of data, 256 MB for the container.
- The volume has no copy elsewhere. If the host's disk is lost, unsent and
  scheduled jobs are lost with it; everything in PostgreSQL is safe. Never run a
  volume or system prune on this host.
- `GET https://api.rootmail.io/health` reports the store as `redis`.

## Release checkpoint (November 4, 2026)

API and worker: `db93880e924ac679e24b8cb40abef4ff77e57beb` (PR #62).
Dashboard: `328f5ade6bcb9f916cba758360e07e9b7961420b`; admin:
`cd3d3ff90454d045167d0a750a70fbdc25942e6c`; public marketing/developers:
`182928943604ddb3eb4ba79ec48fc0ae3a6fb7a1`. All six services were healthy with
zero restarts after the latest pilot cleanup; public checks passed. The pilot
preserved these versions. Documentation PR #64 did not deploy new runtime.

Signed Sprout Mac/iPhone Simulator sessions, restart, bidirectional hosted sync,
controlled offline/conflict recovery and discarded-successful-reply retry passed.
Superseded-code rejection passed on 3 November; one-hour expiry remains unverified.
Native changes remain local, not a distributed release. See the
[session and cleanup evidence](sprout-session-acceptance-2026-11-02.md).

The latest pilot is retired: Supabase hook Disabled, QA key 9D8D revoked and
rejected with HTTP 401, auth admission and optional hook/vault runtime/network
removed, temporary secrets deleted. The restricted ledger role is NOLOGIN with
password removed; thirteen replay tombstones remain. Original core configuration
and proxy are restored. No additional paid AWS service was provisioned.
Default Supabase fallback is link-only and incompatible with native code entry.

Do not re-enable the saved hook against the retired runtime/key. A future pilot
needs fresh scoped credentials/configuration and the preflight in the
[Sprout validation report](sprout-pilot-validation-2026-10-25.md). Before rolling
back to older code, keep auth admission disabled and preserve replay metadata.
Latest pre-pilot host configuration backups remain root-only in
`.sync-backup-20261103-evening`; never print their contents.

## Previous production (October 16, 2026)

Production web traffic now uses the consolidated ARM host
`i-0b7b3474488dc906b` (`t4g.medium`). The existing web IP `32.195.196.221`
was reassociated to it; `api.rootmail.io` now points to that same address.
Mail DNS was not changed. PostgreSQL runs on `db.t3.micro`; the existing cache
endpoint now serves Valkey 7.2.6 with `noeviction`.

All six application services run release
`182928943604ddb3eb4ba79ec48fc0ae3a6fb7a1` (PR #43). The owner-requested beta
release completed at 22:59:30 WAT on 15 October, after isolated API canary and
post-swap worker delivery checks. All six were intentionally released together;
future single-service changes should still be deployed only to affected services.
Each predecessor image is pinned by its rollback holder. Rollback uses
`TAG=sha-b2d448bd61deb8297f5e6880745adf2e164fbf9e ./deploy-host.sh <service>`.
No migrations or production configuration changes accompanied this release.
See `docs/beta-readiness-2026-10-15.md` for CI, delivery and captured-reply evidence.

The three old hosts were stopped after cutover checks (including the API record's
300-second DNS TTL), backed up to completed encrypted EBS snapshots, then
terminated with owner approval. Their 90 GB of old root disks were deleted by
termination and their two unused IPs released. Only the new host's 20 GB disk and
one public IP remain. Snapshot completion/encryption was verified; a full restore
drill has not been performed. Backup identifiers are in the private account audit.

This is a single-host application stack, not high availability. Host failure
affects all apps, while the database and queue remain managed services. Basic
public/readiness checks and the core authenticated beta journey passed; this
does not imply full-feature, peak-load or restore coverage. Five infrastructure
alarms and a monthly budget warning are configured. The owner received the
health-alert email, but subscription confirmation could not be independently
rechecked with deployment credentials; receipt is not proof of confirmation.

The notification-only alarms cover EC2 status checks (2 of 3 one-minute samples),
CPU above 80 percent for 15 minutes, RDS free memory below 100 MiB for 15 minutes,
RDS free storage below 2 GiB for 15 minutes, and cache memory use above 80 percent
for 15 minutes. They do not restart/stop instances. This is infrastructure
monitoring, not an external application uptime check. Missing data remains
visible rather than being counted as a healthy datapoint. The cache alarm went
with the managed cache; `/health` and the worker heartbeat cover the queue store.

## Verified release path

CI must pass on the exact current main revision before publishing. Native amd64
and ARM64 builds are assembled into a single immutable multi-platform image tag.
Hosts do not auto-update; neither the CI run nor image publishing is a deployment.
The ARM runtime acceptance job runs PostgreSQL 18 + Valkey 7.2 with mock mail only.

After syncing the release's compose file and deployment script to a host, use:

```bash
cd /home/ubuntu/rootmail
TAG=sha-<full40> ./deploy-host.sh <service>
```

For the API/worker release, copy both `scripts/deploy-host.sh` and
`scripts/deploy-canary.sh` beside the host compose files, then use
`TAG=sha-<full40> CANARY_TO=<approved-allowlisted-inbox> ./deploy-host.sh --canary`
with `CANARY_API_KEY` supplied securely, never printed or placed in shell history.
The canary uses its own network and loopback port 4100; only the approved inbox
is sent two labelled checks. That inbox must also be confirmed in the key's
workspace, not merely in SES account-wide. Revoke any temporary QA key after
the checks and verify HTTP 401; preserve message/thread evidence.
The hands-off alternative needs neither a supplied key nor an inbox:
`CANARY_TO=delivered@test.rootmail.dev CANARY_KEY=mint` mints and revokes the key
inside the run and sends only to the SES mailbox simulator. The GitHub deploy
workflow below always uses it.

The script pulls before replacement, pins the previous image with a never-started
container, verifies dependency/readiness health and the exact image, and restores
the old image if validation fails. A failed release remains a failure even after
successful rollback. Do not prune containers carrying `rootmail.rollback.service`
labels: they protect the rollback image. No database migrations run by default;
review backward compatibility before opting into a migration.

If `docker-compose.host.yml` exists beside the base compose file, the script uses
it for validation, release, health checks and rollback. Preserve this host-local
overlay when copying a release. Consolidated hosts use it to retain separate API
and worker environment files, bind application ports to loopback, and connect web
server-side requests to the API through the private Docker network. Never render
interpolated compose output into logs: it contains secrets. Validate with
`docker compose --env-file .env.prod -f docker-compose.prod.yml -f docker-compose.host.yml config --quiet`.

The worker heartbeat is new. An older worker image cannot satisfy the new worker
healthcheck; retain the old compose file with its image during the first transition
and perform that first rollback with both artifacts, not only the new script.

On the consolidated host, the deployment script is copied to the release root
as `deploy-host.sh`; its repository source is `scripts/deploy-host.sh`.
Keep `.env.prod`, `.env.api.prod`, `.env.worker.prod` protected and separate.
Application ports are loopback-bound; Caddy is the public HTTPS entry point.
Its certificate data and configuration use persistent Docker volumes. Never
print interpolated compose settings or environment values into release logs.

After release, verify the exact running image, container health/restart count,
public HTTPS, API database/cache health, login redirects/noindex, documentation
canonicals/sitemap/static assets and worker queue counts. These checks do not
replace an authenticated end-user walkthrough or a peak-load test. Do not send
synthetic messages through the production mail provider without explicit owner
approval for the recipient and bounded test; never send real mail from local.

## GitHub deploy workflow (hands-off release path)

`.github/workflows/deploy.yml` runs the guarded release above with no person at
a terminal and no stored AWS keys. It is started by hand (`workflow_dispatch`,
from main) with:

- `target`: `backend` (api + worker through the canary) or one of `marketing`,
  `developers`, `dashboard`, `admin` (one service through `deploy-host.sh`).
- `sha`: a full commit on main; blank means current main. The gate job refuses
  a commit that is not on main, has no successful `CI` push run, or has no
  successful `Build & push images` run.
- `open_try`: backend only. `true`/`false` sets `OPEN_TRY` in `.env.api.prod`
  and `.env.worker.prod` before the canary, so the canary tests the new
  setting. It is the only configuration value this path can write.
- `migrate`: backend only, and only after the migrations have been reviewed as
  backward compatible (it passes `MIGRATE=1 MIGRATION_BACKWARD_COMPATIBLE=1`).

```bash
gh workflow run deploy.yml --ref main -f target=backend -f open_try=true
gh workflow run deploy.yml --ref main -f target=marketing
gh run watch "$(gh run list --workflow=deploy.yml --limit 1 --json databaseId -q '.[0].databaseId')"
```

How it works:

1. The `deploy` job runs in the `production` GitHub environment and gets a
   short-lived AWS session through GitHub OIDC as `rootmail-github-deploy`.
   That role can only run `AWS-RunShellScript` on the production host and read
   the results (`scripts/aws/setup-deploy-role.sh --print` shows the exact
   policies). Only this repository's `production` environment can assume it.
2. It computes the SHA-256 of `scripts/release-on-host.sh`,
   `scripts/deploy-host.sh`, `scripts/deploy-canary.sh` and
   `docker-compose.prod.yml` from its own checkout of the release commit and
   sends a short bootstrap through SSM. The host downloads those four files at
   that exact commit, refuses to run anything whose checksum differs, and runs
   `release-on-host.sh` from `DEPLOY_ROOT`.
3. `release-on-host.sh` backs up the files it will replace (and the env files
   when `open_try` is set) to `.release-backup/<stamp>/` (0700, ten kept),
   installs the release's scripts and compose file, applies `OPEN_TRY` if asked,
   then runs `TAG=sha-<sha> CANARY_TO=delivered@test.rootmail.dev CANARY_KEY=mint
   ./deploy-host.sh --canary` for the backend, or `deploy-host.sh <service>`.
   If the release fails it puts every backed-up file back, so the files on disk
   again match what was running (a flag that was just turned on fails closed).
   The host overlay `docker-compose.host.yml` and the env files are never
   replaced, and no environment value is printed.
4. With `CANARY_KEY=mint` the canary mints a short-lived key for a dedicated
   "release canary" account (beta, not internal, no invite seat;
   `apps/api/src/cli/canary-key.ts`) inside the new api image, sends both test
   sends to the SES mailbox simulator alias, and on every exit revokes the key
   and checks the prod API answers it with 401. No inbox or person is involved,
   and nothing is sent to a real address.
   While signup is open (`/v1/beta/status` reports `open_try: true` or
   `closed: false`), the canary also runs the **stranger check** against the
   new api image before anything is swapped: it signs up with no invite code
   on a fresh SES-simulator address (`apps/api/src/cli/signup-probe.ts`), waits
   for the verification email in rootmail's own workspace and opens its link
   on the live dashboard, confirms the address, opens the dashboard with the new
   session (a new account lands on onboarding, whose last step is the first
   send), sends a first email from the account's
   Sandbox to the delivered test address and waits for the delivery event,
   then deletes the account through `DELETE /v1/account` and checks it can no
   longer sign in. Any failure stops the release with prod untouched; the
   probe account is removed on every exit (`signup-probe.ts delete`, and
   `sweep` clears any older than an hour). The password is random, lives only
   in a 0600 file for the run, and is never printed.
5. The workflow prints the host's output and fails unless SSM reports Success.

Rollback is the same workflow with the previous `sha` (any commit on main with
published images), or `deploy-host.sh` on the host as before.

### One-time setup

All three need someone signed in with the right access; none is done by CI.

1. AWS (account change): `./scripts/aws/setup-deploy-role.sh --print` to review,
   then `--apply` with an IAM-capable login. It creates GitHub's OIDC provider
   if missing and the `rootmail-github-deploy` role, and prints the role ARN.
   It creates no access keys.
2. GitHub environment `production`, deployment branches limited to `main`:
   `gh api -X PUT repos/Robertpaschal/rootmail/environments/production
   --input - <<<'{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}'`
   then `gh api -X POST repos/Robertpaschal/rootmail/environments/production/deployment-branch-policies -f name=main -f type=branch`.
3. Repository variables: `gh variable set AWS_DEPLOY_ROLE_ARN --body <arn>` and
   `gh variable set DEPLOY_INSTANCE_ID --body i-0b7b3474488dc906b`; optional
   `AWS_REGION` (default `us-east-1`) and `DEPLOY_ROOT` (default
   `/home/ubuntu/rootmail`).

The host's SSM agent runs commands as root and must reach
`raw.githubusercontent.com` (the same outbound access image pulls already use).
SSM returns at most 24,000 characters of output; the full log stays in the SSM
console under the command id the workflow prints.

## Historical manual procedure (not the new guarded release path)

```bash
cd /home/ubuntu/rootmail
docker pull -q pachal/rootmail-<svc>:sha-<full40>
docker tag pachal/rootmail-<svc>:sha-<full40> pachal/rootmail-<svc>:latest
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --force-recreate <svc>
docker image prune -f          # see below
```

## Two things that will bite you

**`--env-file .env.prod` is not optional.** The prod compose passes frontend
config by interpolation (`ROOTMAIL_API_URL: ${PUBLIC_API_URL}`), and compose
interpolates from a file literally named `.env`, which the hosts do not have.
A plain `docker compose up -d` recreates the web containers with every such var
set to the EMPTY STRING — no crash, no failed healthcheck, just "Cannot reach
the rootmail API at ." on every page. The backend uses `env_file:` instead, so
the API keeps working and it reads as a frontend bug.

**Prune, or the disk fills.** Every deploy leaves the previous `sha-*` image
behind. The web host reached 98% (670 MB free) after one day of deploys, at
which point `docker pull` fails *and takes the SSM agent down with it* — the
command dies with `ipc messaging received timeout signal`, which looks like a
network fault and is actually a full disk. `docker image prune -a -f` reclaimed
21 GB; running containers are never touched, and every removed image is
re-pullable.

The deploy workflow makes room by itself: before it changes anything,
`release-on-host.sh` removes rootmail release images that no container uses
(running images and each service's rollback holder stay), logs the free disk and
stops if less than 2.5 GB is left.

Check `df -h /` first when an SSM command dies for no reason. A release run by
hand with `deploy-host.sh` does not clear anything. Logs are bounded to three 10 MB files per
container and the new host had 14 GiB free after cutover. If image cleanup is
needed, run it only after deployments finish: pruning between pull and container
replacement can remove the incoming image. Preserve rollback-holder containers;
never use a volume/system prune: the queue lives in a volume.

## Hosts

| host | instance | runs |
|---|---|---|
| production ARM | `i-0b7b3474488dc906b` | all six apps, Caddy and the queue store |
| old api (retired) | `i-00fc3899bf560fefb` | terminated after encrypted snapshot |
| old worker (retired) | `i-07f1f375578886933` | terminated after encrypted snapshot |
| old web (retired) | `i-05b681a056fa42fc3` | terminated after encrypted snapshot |

### A lost host

`scripts/new-host.sh` builds a production host from an empty Ubuntu 24.04 ARM
server, with the host layout kept in `infra/host/`. It needs the four env files
(`.env.prod`, `.env.api.prod`, `.env.worker.prod`, `.env.queue.prod`) first. It
stops before Caddy and prints the last steps.

`scripts/aws/host-settings.sh` keeps an encrypted copy of those files in AWS
(Systems Manager parameters under `/rootmail/host/`, free tier) and puts them on
a new host. Run it in CloudShell as the account owner: `save <instance>` after
any change to an env file, `check <instance>` to compare without showing a value,
`restore <instance>` on a new host. The host's own role
is denied the copy by `infra/host/deny-host-settings.json`, and `save` checks that
first.

`--practice` does the same with throwaway settings, an empty database of its own
and no mail. A practice on a `t4g.small` had all six services healthy in under
five minutes. Run it on a server with no IAM role, no inbound rules and
`--instance-initiated-shutdown-behavior terminate`, so it can't reach production
and removes itself.

### Recovery after retirement

Application-image rollback remains available through the guarded deploy script
and pinned predecessor images. Recovery from a lost host requires provisioning
and restoring retained artifacts/backups; the terminated hosts cannot simply be
restarted, and their released IPs must not be reused in DNS. Preserve the current
production EIP and verify restored health before reassociation. A disk snapshot
is not an instantly available server. Never start a recovered old worker while
the production worker is still running. Keep the old compose alongside an old
worker image, because pre-heartbeat images cannot satisfy the new healthcheck.

The admin console is at **internal.rootmail.io** — there is no
`admin.rootmail.io` record.

## Principals

Anything the *running app* does needs the **`rootmail-app` EC2 role**. Anything
run from the CLI needs the **`claude-depoy` user**. Both S3 (`GetObject` for
inbound mail) and SES (`GetEmailIdentity`) were granted to the wrong one first,
and both failed in ways that looked like working code.

## When the uptime check fires

`.github/workflows/uptime.yml` looks at both sites, the dashboard, the API, the
worker and the certificates from outside AWS every ten minutes. GitHub emails the
owner "Run failed: Site is up", at most once an hour while something is down. The
run's summary names what is down.

| It says | Look at | Usual fix |
| --- | --- | --- |
| Every rootmail.io address is down | EC2 status checks, then Caddy on the host | Start Caddy; reboot the instance if its status check fails |
| One site is down | That container's state and logs over SSM | Redeploy its last good tag through the deploy workflow |
| API status `degraded` | Which of `postgres` or `redis` is `error` | RDS status, or the `rootmail-queue` project |
| The worker has gone quiet | Worker logs | Restart the worker; queued mail is kept and sent |
| Many unexpected errors | API logs for `"level":50`, worker logs for failed system mail | Fix or roll back the last release |
| A certificate runs out soon | Caddy's log for renewal errors | Fix what blocks renewal (DNS, port 80), reload Caddy |

After a release the check is safe to ignore for one run: it already waits out a
container swap (three tries, twenty seconds apart).

`.github/workflows/dependencies.yml` does the same for packages, weekly: it fails
when a serious hole in something we ship has a fix we have not taken.
