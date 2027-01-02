# AGENTS.md — read this first

Vendor-neutral brief for **any** AI agent working on rootmail (Claude, GPT, Gemini,
Grok, Copilot, Cursor, or a human picking this up cold). Several agents from
different tools work on this repo, sometimes at the same time.

`CLAUDE.md` carries the same rules plus the long list of hard-won gotchas. **Read
it too** — most of what it contains is invisible to a typecheck and has already
cost a production incident at least once each.

---

## ⛔ Two standing rules. Break either and the work gets reverted.

### 1. Information architecture is the product. Do not redesign it.

**Owner, 2026-08-28:** *"we can improve the product to be cohesive in product
design language but we cannot lose what worked and ease of access in the
dashboard as it were."*

- **Visual language** — type, colour, depth, curves, motion. Lives in
  `packages/design`, changes in one file, reversible. **Improve this freely.**
- **Information architecture and interaction** — what is in the nav, what a page
  IS, how a list sorts, where things live. **This is the product**, and it is what
  users already learned.

Two failures shipped to production because agents blurred these:

- The sidebar was cut to "Mail + Settings", deleting every other destination
  (`625a677`). The owner found it live.
- Nine routes were reshaped (`5a959da`) — `/messages` from a sortable table into
  a "register", `/contacts` into a "roster" — justified by an opinion about what
  operators ask, asserted with no evidence, removing a control that worked.

Both reverted in `f6c3ca7`. **If a change alters what is in the nav, what a page
IS, or removes a control that worked, that is a product decision: ask first, and
never ship it inside a design change.** Keeping the existing pattern is the
default; the burden of proof is on replacing it.

### 2. Never draw a solid line through something we did not observe.

The product's entire thesis is that email is a chain of custody and the enemy is
the black box. The "line" has four states and they are a **rendering law**, not
styling:

| state | meaning |
|---|---|
| solid | we witnessed it — a provider confirmed it, or we did it |
| hollow | we **inferred** it — a tracking pixel, a heuristic |
| dotted | we do not know, or it is not built |
| severed | it stopped, and a number says why |

An open is a pixel firing (roughly a third are a mail client pre-loading images)
and a click can be a security scanner, so `opened`/`clicked` render **hollow,
forever**. `messageStations()` in `packages/design/src/line.tsx` encodes this so a
caller cannot get it wrong; `<Metric>` requires `window` and `method` **by type**,
so a sourceless number cannot be constructed.

This is enforced, not trusted — see the checker below. Nothing here is decorative:
the dashboard once shipped `opened` at the same weight as `delivered`, which is
the industry's founding lie, in our own product.

---

## Current production checkpoint (4 November 2026)

The repaired signed Sprout build passed independent Mac and iPhone Simulator
sign-in, authenticated session restoration after relaunch, Mac-to-iPhone habit
read and iPhone-to-Mac check-in. A second sequential undo/check-in round trip
also passed. The legacy Keychain prompt loop is avoided by an explicit fresh
sign-in using a separate app-owned Keychain namespace; old credentials and local
habits are preserved. Native source changes remain local in Sprout's shared tree.
On 3 November, hosted offline-edit recovery and explicit conflict resolution also
passed using controlled transport failure on the iPhone Simulator. Hosted
lost-response recovery also passed: a successful write acknowledgement was
intentionally discarded, the Mac independently read the committed check-in, and
iPhone relaunch retried without a duplicate or extra revision. This is not a
native release or physical-device acceptance.
See `docs/sprout-session-acceptance-2026-11-02.md`.

Both approved emails were provider-delivered with no retained bodies/content
hashes. The pilot is retired: Supabase hook Disabled, temporary key revoked and
401 verified, auth admission and optional hook/vault runtime/secrets removed,
ledger NOLOGIN with password removed. A further boundary pilot used two of four
authorized messages, then was retired on 3 November with key XKM6 rejected (401)
and ten replay tombstones retained. Replacement-code login passed; the separate
boundary request hit Supabase HTTP 429 (email rate limit). A resumed run delivered
one further email but timed out before code entry. A subsequently approved evening
run delivered two emails and rejected the superseded code at 19:44:55 WAT on
3 November, five seconds after requesting its replacement. The expiry step timed
out waiting for code entry; one-hour expiry remains unverified. All five authorized
boundary emails are used. On 4 November, key 9D8D was revoked (401 verified), the
hook/runtime/secrets removed and ledger login disabled with password removed;
thirteen replay tombstones remain.
All six services are healthy. API and worker run
`db93880e924ac679e24b8cb40abef4ff77e57beb` (separately released PR #62); the pilot
preserved this version. Dashboard remains `328f5ad`, admin `cd3d3ff`,
marketing/developers `1829289`. No new paid infrastructure was added.

Broader rollout remains gated: default Supabase fallback is link-only and
incompatible with the native code UI; ongoing auth delivery, one-hour expiry,
independent customer setup and broader account acceptance remain open.

The earlier controlled Sprout pilot passed code delivery, native Mac sign-in and session
restoration after restart. Five of eight approved emails were used. The Supabase
hook is now Disabled, the temporary QA key is revoked (HTTP 401 verified), auth
admission is disabled, and the optional hook/vault runtime and temporary secrets
are removed. The limited ledger login is disabled; replay tombstones remain.
No ongoing Rootmail auth sending is enabled. Default fallback delivery is
incompatible with native OTP. At that earlier checkpoint, actual two-device sync
and an independent customer installation remained unverified.
See `docs/sprout-pilot-validation-2026-10-25.md` for exact scope and evidence.
SES sandbox limits remain; no unrestricted sending or public auth rollout is
claimed.

## Previous production checkpoint (October 16, 2026)

All six services run `182928943604ddb3eb4ba79ec48fc0ae3a6fb7a1` (PR #43),
deployed 15 October at 22:58–22:59 WAT through the guarded canary/release path.
Exact-main CI and image publishing passed; all six services are healthy, with
previous `b2d448b` images retained for rollback. Fresh signup through delivery
and captured reply passed on the predecessor; two live canary deliveries and
the worker-canary reply passed on this release. The temporary QA key is revoked
and verified rejected (401). See `docs/beta-readiness-2026-10-15.md` for evidence.

Everything runs on one ARM host (`t4g.small`): the six apps, Caddy and the queue
store (Valkey, `noeviction`, `docker-compose.queue.yml`). Only PostgreSQL is
managed (RDS). Never prune volumes on the host: the queue lives in one.
See `docs/deploy-runbook.md` for immutable versions and host-local overlays.
Ready for a small controlled beta within SES sandbox limits, not unrestricted
sending, high availability, full-feature acceptance, peak load or restore proof.
The QA seat is not a recruited tester. Health-alert subscription confirmation
remains independently unverified; receipt alone does not confirm subscription.

## Released UX direction (September 2026)

The owner explicitly approved a new visual direction, including fonts, for a
dashboard-first usability pass. `codex/dashboard-ux-polish` uses Manrope for UI
and console figures, and adds an opaque
warm near-black customer sidebar in both themes, with the canvas using the public
marketing palette. (Type is now Geist for headlines, UI and figures with an Instrument Serif
italic accent: Philosophy §14, December 2026.) Navigation destinations, table controls
and the four-state rendering law are preserved. Read design philosophy **§12**
for the updated type roles and `docs/design/06-CONSOLE-UX-QA.md` for verification
and limitations. The historical production snapshot below does not describe this
released direction.

Public beta notices now measure their wrapped height. Keep marketing's 4rem
header contract, and include the measured notice in sticky offsets. Glass opacity
has changed since the historical 90% note below: use current computed styles and
measure over every band, rather than restoring an old alpha from this brief.

## Historical production snapshot (2026-09-01)

- Branch `main`, HEAD **`2083b36`**. `Build & push images` green; all four web
  apps deployed from it.
- **Production runs this code.** `rootmail.io` and `developers.rootmail.io`
  return 200; `app.rootmail.io` and `internal.rootmail.io` return 307 to their
  login, which is correct for an unauthenticated request.
- Gates green: `pnpm typecheck` 13/13 · `pnpm test` 4/4 suites (30 API incl.
  tenant isolation, 27 db) · `pnpm build` 6/6 · `design-audit` exits 0.
- `apps/worker` is intentionally **not** on this SHA — no worker code changed, and
  that host builds by image name rather than pulling (see `CLAUDE.md`).

### Recently done
The design system ("Ledger Luminous": Fraunces for headlines and figures,
Schibsted Grotesk for UI, JetBrains Mono for recorded values, brass accent,
`--radius: 1rem`, depth as a token) across all four apps from one file. A live
DNS auditor at `/check`. Light mode rebuilt as its own design (§11). The public
sites reworked around scroll-driven sticky scenes rather than click-to-reveal
tabs, a cropped outline wordmark in place of a 21-link footer, and a generated
social card — there had been none, so every shared link rendered as bare text.

Real bugs fixed along the way, all of which had shipped: the docs promised an
`Idempotency-Key` header the API never read (a duplicate email on every retry
for anyone not using our SDK); every inverted band painted itself in `--card`,
the token it re-points for its own cards, at 1.00 contrast; a scroll driver
looked up an element by an id that element did not have, so one scene never
advanced, silently; and the developer site's sub-tenancy tabs governed one of
four panels, leaving the code sample on a different customer's domain.

### The nav is an island now (2026-09-01)
Both public sites' headers are inset plates aligned to the section edges below
them (`.nav-island` / `.nav-group` in each app's `globals.css`), keeping the
frosted glass at a **measured** 90% opacity. Two constraints if you touch it:

1. **The marketing header's total height must stay 4rem.** Three scroll rigs pin
   with `calc(var(--beta-notice-h, 0px) + 4rem)`. The island is 3.25rem with
   0.375rem of air above and below. Break it and the scroll scenes start their
   travel in the wrong place, silently, only on long pages.
2. **A sticky translucent bar's contrast must be checked against every band it
   floats over, not against the page default.** Its ground moves as you scroll.
   Composite label → group glass → island glass → band; 82% failed AA on the nav
   links in light theme only, and only while over an inverted band.

### Known open items
1. ~12 lower-traffic dashboard routes still generic tables (`/analytics`,
   `/sequences` are the best candidates). **Restyle only — see rule 1.**
2. Admin's authed pages (`/our-workspace`, `/orgs/[id]`, `/staff`) are built and
   typechecked but were never walked in a browser.
3. `/changelog` is the densest page on the site (337 words per 1,000px).
4. `DocShell` (`apps/developers/src/components/site/doc-shell.tsx`) is imported
   by nothing — dead since the docs moved to `app/docs/layout.tsx`.
5. The developer site still has the STORY problem the homepage was fixed for in
   `f6c3ca7`/`202b438`: its visuals are current, its argument was never reordered
   around what a stranger asks first.

---

## Verify your work

```bash
pnpm infra:up                            # Docker Postgres + Redis on POSTGRES_PORT / REDIS_PORT (default 5432 / 6379)
pnpm typecheck && pnpm test && pnpm build
pnpm exec tsx scripts/design-audit.ts    # must exit 0
```

**The audit does not measure contrast.** It scans source text, so it cannot see
what a token computes to once a band has re-pointed it — and that is where this
codebase's design bugs actually live (see `d11ac66`, `fb0137d`). If you touch a
ground, a well or a card token, open the page in both themes and measure. There
is no substitute and no rule that will catch it for you.

`scripts/design-audit.ts` scans all four apps for twelve rules and exits non-zero
on a blocking violation. Two of them — `inferred-as-witnessed` and
`delivery-overclaim` — are about **truth**, not taste. Read the file; the
reasoning for each rule is in it.

## Working alongside other agents

- **Several agents share one working tree.** Stage explicit paths; never
  `git add -A`. It has already swept another session's work into the wrong commit.
- **Check `git log origin/main` before assuming your local HEAD is current.** A
  parallel session shipped the sidebar change while another agent was mid-task,
  and the mismatch cost an hour of misdiagnosis.
- Deploys are `main` → GitHub Actions builds six images → **hosts pull, they do
  not auto-update**. `docs/deploy-runbook.md` has the commands. `--env-file
  .env.prod` is not optional: without it every frontend var silently becomes the
  empty string and the console breaks while the API stays healthy.
- **Never send a real message from local.** `.env` has `MAIL_PROVIDER=ses`.

## Where to read more

| file | what |
|---|---|
| `CLAUDE.md` | full working notes + the gotcha list. Read it. |
| `docs/design/00-PHILOSOPHY.md` | the design constitution. **§10 supersedes rules still written in §5 and §9, and §11 is newer than both** — do not follow the earlier sections from memory. §11: light mode is its own design, not an inversion of dark; the two halves of `tokens.css` are supposed to disagree. |
| `docs/design/01-REFERENCES.md`, `02-AUDIT.md`, `04-EXPERIENCE.md`, `05-ENGAGEMENT.md` | the measured evidence behind the design decisions |
| `docs/deploy-runbook.md` | hosts, commands, and the two traps that have bitten |
| `docs/COLLAB.md` | channel to the positioning agent — append when you change what we can honestly claim |
| `ROADMAP.md` | what is built and what is next |

## Open try-out (`OPEN_TRY`, off by default)

`OPEN_TRY=true` lets anyone create an account without an invite code while
`BETA_INVITE_REQUIRED` stays on. A codeless (or stale-code) account is an
ordinary account, not a beta tester. While our SES account is sandboxed its
own-route sends, like a tester's, are held to `ROOTMAIL_ROUTE_DAILY_CAP` (default
25, both kinds together, per UTC day), and every held account together to
`ROOTMAIL_ROUTE_SHARED_CAP` (default 150 over any 24 hours, in
`rootmail_route_hours`), so Amazon's 200 keeps room for our own mail. Both are
reserved in one place, `reserveSends` in `packages/db/src/metering.ts`; a campaign
reserves its whole batch in the worker or waits. The Sandbox workspace's test recipients
work at once; an active own provider (BYO) lifts the cap, as it does for
testers. `/v1/beta/status` reports `open_try`. The marketing nav, every
`CtaButton` and the beta strip read that status in the browser
(`apps/marketing/src/lib/use-beta-status.ts`) and send "Start free" to signup on
their own, and the dashboard signup page drops its invite-code field
(`apps/dashboard/src/lib/signup-gate.ts`). So opening signup is one backend
release with `open_try=true`; no web rebuild. `NEXT_PUBLIC_BETA_CLOSED=false`
only changes the first paint before that answer arrives. See
`packages/core/src/open-try.ts`.

## Releasing (`.github/workflows/deploy.yml`)

Production releases go through the `Deploy to production` workflow
(`workflow_dispatch` from main): GitHub OIDC to a role that can only run
`AWS-RunShellScript` on the production host, which fetches the release's
scripts at the exact commit, checks their SHA-256 and runs
`scripts/release-on-host.sh`. `target=backend` is the api + worker canary with
`CANARY_KEY=mint` (a key minted and revoked by the canary itself, test sends
only to the SES mailbox simulator). While signup is open the canary also runs
the stranger check (signup with no code, the email link, dashboard, first
send, account deletion; `apps/api/src/cli/signup-probe.ts`) before the swap.
Other targets are one web service. The
only config value it can write is `OPEN_TRY` (`open_try` input). Setup and
details: `docs/deploy-runbook.md`, "GitHub deploy workflow". Tests:
`node --test scripts/deploy-canary.test.mjs scripts/release-on-host.test.mjs
scripts/aws/setup-deploy-role.test.mjs` (run in CI).
