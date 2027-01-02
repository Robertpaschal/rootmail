# Deploy

What ships and how to run it in production. (CI gates every change — see
`.github/workflows/ci.yml`: typecheck + build + the 27-check e2e smoke.)

## Components
| Component | What | How |
|---|---|---|
| `apps/api` | Fastify REST gateway | Docker (`apps/api/Dockerfile`), port 4000, health `GET /health` |
| `apps/worker` | BullMQ send/webhook/sequence/campaign processor | Docker (`apps/worker/Dockerfile`), no port |
| `apps/dashboard` | Next.js operator console | Docker (`apps/dashboard/Dockerfile`), port 3000; calls the API server-side only |
| `apps/marketing` | Next.js marketing site | Docker (`apps/marketing/Dockerfile`), port 3000 |
| `apps/admin` | Next.js internal staff console | Docker (`apps/admin/Dockerfile`), port 3000; separate staff session |
| Postgres | primary store | managed (e.g. RDS) |
| Redis | queue + idempotency + rate limits | Valkey on the app host (`docker-compose.queue.yml`), or any Redis 7 with `noeviction` |

All five images build from the **repo root** (they need the whole workspace).
`docker-compose.prod.yml` defines the lot — bring up everything, or just the one
service a given host runs:

```bash
# whole stack on one host
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build

# or one service per host (our beta topology — one app per EC2 box)
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build api
```

Individual images still build directly if you prefer:

```bash
docker build -f apps/api/Dockerfile -t rootmail-api .   # …worker, marketing, dashboard, admin
```

## Images & CI (preferred deploy path)

`.github/workflows/images.yml` builds all five images on GitHub's **amd64** runners and
pushes them to Docker Hub as `pachal/rootmail-<svc>:latest` (+ a `:sha-…` tag) on every
push to `main` (and on demand). This is the preferred path — it avoids building on the
small EC2 hosts, which `ENOSPC` on the ~1.4GB images. `docker-compose.prod.yml` resolves
each service to `${REGISTRY:-pachal}/rootmail-<svc>:${TAG:-latest}`, so a host deploy is a
**pull**, not a build:

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml pull api
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d api
```

…or, because the 4.4 GB hosts ENOSPC if the new image can't land beside the old one,
use the helper that frees disk first (stop → remove old container+image → prune → pull →
recreate) in one step:

```bash
./scripts/deploy-host.sh api      # api | worker | marketing | dashboard | admin
# from your laptop:
ssh -i key.pem ubuntu@<host> 'cd ~/rootmail && ./scripts/deploy-host.sh dashboard'
```

One-time setup:
- Repo secrets: `DOCKERHUB_USERNAME` (=`pachal`) + `DOCKERHUB_TOKEN` (a Docker Hub *access
  token*, not your password). `gh secret set DOCKERHUB_USERNAME -b pachal` then
  `gh secret set DOCKERHUB_TOKEN` (paste the token).
- If the Docker Hub repos are **private**, run `docker login` once on each host so it can pull.
- Trigger a build manually any time: `gh workflow run images.yml`.

> Changing `.env.prod` needs `up -d --force-recreate <svc>` — `restart` won't re-read it.
> The build-on-host fallback (`up -d --build`) still works; pair it with the disk-dance
> (stop → `docker rmi -f` old image → `docker builder prune -af` → bump swap) on tiny boxes.

## Infrastructure
- Postgres + Redis must be reachable from the api/worker. Managed instances are
  typically **VPC-only** (RDS unless made public) — run the
  api/worker **inside the VPC**. Use `?sslmode=require` on `DATABASE_URL` for RDS.
- Scale the worker horizontally (BullMQ concurrency); the api is stateless.

## Environment & secrets
The compose reads one gitignored **`.env.prod`** at the repo root as the single
source of truth (`--env-file .env.prod`). Backend secrets (DB, Redis, SES, Stripe,
signing keys) are loaded only into **api**/**worker**; the public-facing Next apps
(marketing/dashboard/admin) receive **only** the env they need — see the per-service
`environment:` lists in `docker-compose.prod.yml`. Never commit secrets
(`.env.example` is placeholders only). The essentials:

- `DATABASE_URL`, `REDIS_URL`
- `PUBLIC_API_URL`, `DASHBOARD_URL`
- `MAIL_PROVIDER=ses` + `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` / `AWS_REGION`
  (or an instance role); `ROOTMAIL_DOMAIN`, `DKIM_SELECTOR`; `INBOUND_DOMAIN` for reply capture
- `STRIPE_SECRET_KEY` + price ids + `STRIPE_WEBHOOK_SECRET`
- `ANTHROPIC_API_KEY`
- `PROOF_SIGNING_KEY`, `PROOF_VERIFY_PUBLIC_KEYS` (optional retired public keys), `LINK_SIGNING_SECRET`, `INTERNAL_API_SECRET`
- `DB_POOL_MAX` (optional positive integer; the API defaults to 5 and the worker to 3)
- Asset storage: `ASSET_S3_BUCKET` (+ AWS creds) and `ASSET_PUBLIC_URL`
- OAuth (dashboard `.env.local`): Google/GitHub/Apple creds; `DNS_VERIFY_MODE=live`

Dashboard-only: `ROOTMAIL_API_URL` (server-side API base) and `INTERNAL_API_SECRET`
(must match the API's) so social-login user upsert works.

## Migrations
Run **before** rolling new api/worker (additive migrations are safe to run first):

```bash
pnpm db:migrate     # applies packages/db/migrations
```

Wire this as a release/pre-deploy step. Migrations are the **only** required setup:
customers self-provision (org + workspaces + first API key) on signup, so do **not**
auto-`db:seed` in production (seed is for local/dev).

## Bootstrap the first staff (apps/admin)
No staff are seeded. The first staff account is created via a one-time, gated
bootstrap — allowed only while **zero** staff exist **and** the caller proves they
hold `INTERNAL_API_SECRET`; it closes permanently after. The first account is a
`superadmin`, who then creates the rest of the team in the admin UI (assign roles,
deactivate, reset passwords).

```bash
curl -X POST https://service.<domain>/v1/admin/auth/bootstrap \
  -H "Content-Type: application/json" \
  -d '{"email":"ops@yourco.com","name":"Ops","password":"<choose-a-strong-one>","secret":"<INTERNAL_API_SECRET>"}'
```

After that, all staff management is in-app (superadmin → Staff): no CLI, no seed,
no hardcoded login in any environment. Roles: `superadmin` (everything), `billing`
(view + commerce/credit), `support` (view + suppressions/impersonate/leads),
`readonly` (view only).


## Customers' own sending accounts

Open to every organization (`BYO_OPEN=true` in `docker-compose.prod.yml`).

| Env (api + worker) | Purpose |
|---|---|
| `BYO_PROVIDER_ENABLED` | Global switch, `true` to enable. Rollback = unset + restart. |
| `BYO_OPEN` | `true`: every org. Otherwise only orgs with `organizations.byo_provider`. |
| `BYO_ASSUMER_ROLE_ARN` | Our role that customers' AWS roles trust. Unset: only keys can connect, not a role. |
| `PROVIDER_CREDENTIALS_KEY` | KEK for customer credentials (`openssl rand -base64 32`). Same value on api and worker. |
| `PROVIDER_CREDENTIALS_KEY_PREVIOUS` | Only during a rotation window. |
| `BYO_WEBHOOK_BASE_URL` | Optional; defaults to `PUBLIC_API_URL`. |

- Migrations `0082_byo_provider` and `0087_own_account_clients` are additive.
- Rotation: set `_PREVIOUS` = old, `PROVIDER_CREDENTIALS_KEY` = new, deploy, `pnpm db:rewrap-provider-creds`, remove `_PREVIOUS`, deploy.
- No AWS, DNS or Caddy change on our side. In a customer's Amazon account we make the topic and
  configuration set `rootmail-events`, one identity per client domain and one SES tenant per client
  (`rootmail-<client id>`), all through their role. Feedback arrives at
  `https://<api>/v1/webhooks/byo/<token>/{ses|mailgun}`.
- The worker's 15-minute reputation job also keeps those accounts in step: clients not set up yet, and
  pauses Amazon made or lifted. Nothing is ever deleted from a customer's account.
- To see it without AWS: `pnpm --filter @rootmail/api exec tsx scripts/local-own-account.ts`.
- SMTP: the **worker and api** need outbound TCP to the tenant's server on 465 or 587
  (2525 allowed, untested from prod; 25 is never used). The host is re-resolved and vetted (no private,
  loopback, link-local, metadata, CGNAT or ULA addresses) before every connect, TLS is mandatory, and no
  test mail is sent on connect. SMTP has no event feed: DSNs go to the tenant's own mailbox, and an SMTP
  org is held to 500 transactional + 500 marketing sends/day (API admission). Turning either flag off
  fails that org's SMTP mail loudly; it never moves onto our SES. No new env and no inbound infra.

## Rootmail's own mail on another provider

`PLATFORM_MAIL_PROVIDER` (api + worker) moves only rootmail's OWN mail (verification,
password resets, receipts, staff invites) off `MAIL_PROVIDER`. Unset, nothing changes.

Why it exists: while our SES account is in Amazon's sandbox, SES delivers only to
addresses that confirmed with Amazon, so a stranger's verification email is refused
until they click Amazon's own email. With `PLATFORM_MAIL_PROVIDER=mailgun` that mail
goes out through our Mailgun account instead and reaches anyone. Customer mail on our
route stays on SES and stays sandboxed (25 a day per account and 150 together, to confirmed inboxes).

| Env (api + worker) | Value |
|---|---|
| `PLATFORM_MAIL_PROVIDER` | `mailgun` |
| `MAILGUN_API_KEY` | a sending key from our own Mailgun account |
| `MAILGUN_DOMAIN` | the From domain of our own mail (`ROOTMAIL_DOMAIN`, so `no-reply@` sends) |
| `MAILGUN_REGION` | `us` unless the account is EU-hosted |

- The domain must be verified in Mailgun first (its SPF include and DKIM TXT records on
  that domain). They sit alongside the SES records; nothing on the SES side changes.
- Amazon's mailbox simulator addresses and our reserved test recipients still go
  through SES, so the release canary's stranger check proves the same path as before.
- The SES configuration set and `ses:no-track` apply only to SES sends.
- `/v1/beta/status` reports `platform_mail_sandboxed` and `own_route_sandboxed`; the
  signup page words its "email from Amazon" note from them.
- Rollback: unset `PLATFORM_MAIL_PROVIDER` and restart api + worker.

## Webhooks (post-deploy)
- Stripe: point a webhook at `…/v1/webhooks/stripe`, set `STRIPE_WEBHOOK_SECRET`.
- SES feedback + inbound: SNS subscriptions → `…/v1/webhooks/ses` (raw delivery off).
  MX of `INBOUND_DOMAIN` → `inbound-smtp.<region>.amazonaws.com` + a receipt rule.
  **Order matters:** the API must be deployed and reachable at that public URL
  *first* — SNS delivers its subscription-confirmation POST to the endpoint, so if
  the app isn't serving yet there's nowhere to confirm. Deploy api → then create/
  confirm the SNS subscription (the endpoint auto-confirms on the confirmation POST).

## Still to wire (Phase 8 infra)
Observability (logs/metrics/alerts) + queue monitoring, automated backups, a
status page, load tests, and per-environment secret management. These need the
target platform; the app is otherwise deploy-ready.
