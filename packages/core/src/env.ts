import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { config as loadDotenv } from "dotenv";
import { z } from "zod";
import { parseDbPoolMax } from "./db-pool";

/** Walk up from `start` looking for a `.env` file (monorepo root lives above cwd). */
function findEnvFile(start: string): string | undefined {
  let dir = start;
  for (let i = 0; i < 64; i++) {
    const candidate = join(dir, ".env");
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return undefined;
}

const envPath = findEnvFile(process.cwd());
if (envPath) {
  loadDotenv({ path: envPath });
}

/** Absolute path to the monorepo root (directory containing `.env`). */
export const rootDir = envPath ? dirname(envPath) : process.cwd();

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  DATABASE_URL: z.string().min(1).default("postgres://rootmail:rootmail@localhost:5432/rootmail"),
  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),

  // Opt-in auth-content path. Never reuse the durable BullMQ cache as its vault.
  AUTH_MESSAGES_ENABLED: z.enum(["true", "false"]).default("false").transform(v => v === "true"),
  // Exact pilot scopes, including null for workspace-level mail. No wildcard or
  // implicit inclusion of the workspace's clients; empty means nobody admitted.
  AUTH_MESSAGE_SCOPES: z.string().default("[]").transform((value, ctx) => {
    try {
      return z.array(z.object({ workspaceId: z.string().regex(/^ws_[A-Za-z0-9_-]+$/),
        subTenantId: z.string().regex(/^tnt_[A-Za-z0-9_-]+$/).nullable() }).strict()).max(20).parse(JSON.parse(value));
    } catch {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid authentication scope allowlist" });
      return z.NEVER;
    }
  }),
  AUTH_CONTENT_REDIS_URL: z.string().optional(),
  AUTH_CONTENT_KEY: z.string().optional(), // independent 32-byte base64 AES/HMAC key
  AUTH_SES_CONFIGURATION_SET: z.string().optional(), // must exclude OPEN/CLICK events

  API_PORT: z.coerce.number().int().positive().default(4000),
  API_HOST: z.string().default("0.0.0.0"),
  // How many reverse-proxy hops to trust when deriving the client IP (used for
  // rate limiting, login throttling, and audit). `true` trusts a client-supplied
  // X-Forwarded-For — which is spoofable, letting an attacker dodge per-IP limits
  // — so DON'T use it in prod. Default `1` (single LB/CDN in front); set to the
  // real hop count, or an IP/CIDR allowlist, for your topology. `false` = use the
  // socket address directly (no proxy).
  TRUST_PROXY: z.string().default("1"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  PUBLIC_API_URL: z.string().url().default("http://localhost:4000"),

  // Shared secret the first-party dashboard uses to call internal endpoints
  // (e.g. social-login user upsert). Unset → those endpoints are disabled.
  INTERNAL_API_SECRET: z.string().optional(),

  // Secret for signing tamper-proof public links (unsubscribe). Unset → a
  // dev-insecure default is used; set a strong value in production.
  LINK_SIGNING_SECRET: z.string().optional(),

  // Ed25519 private key (PKCS8 PEM) for signing Layer-3 proof bundles. Unset →
  // a stable dev key in source (dev-only; in production the API refuses to start
  // without a real Ed25519 key — see packages/core/src/proof.ts). A multi-line
  // PEM or a single line with literal \n escapes. Generate prod:
  //   openssl genpkey -algorithm ed25519
  PROOF_SIGNING_KEY: z.string().optional(),
  // Retired Ed25519 public keys (SPKI PEM) still accepted when verifying proofs
  // after PROOF_SIGNING_KEY rotates. Comma-separated. Each entry is a multi-line
  // PEM or one line with literal \n escapes. Unset checks the current key only.
  // Public keys only: openssl pkey -in old.pem -pubout
  PROOF_VERIFY_PUBLIC_KEYS: z.string().optional(),

  // Master key for encrypting secrets at rest — today, every sub-tenant's DKIM
  // private key. Unset → a dev-only derived key, so local development needs no
  // setup; a warning is logged once at startup. Generate prod:
  //   openssl rand -base64 32
  // ROTATING THIS ORPHANS EVERY ENCRYPTED VALUE. There is no re-wrap job yet, so
  // changing it means re-provisioning DKIM for every sub-tenant. See
  // `packages/core/src/encryption.ts`.
  ENCRYPTION_KEY: z.string().min(32).optional(),

  // Dev-only escape hatch: allow outbound webhooks to loopback/private hosts so
  // a local catcher can be tested. NEVER enable in production (SSRF risk).
  WEBHOOK_ALLOW_LOCAL: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),

  ROOTMAIL_DOMAIN: z.string().default("rootmail.io"),
  // Where a reply goes when platform mail tells the reader "just reply": a real
  // mailbox a person reads. Unset → admin@<ROOTMAIL_DOMAIN>.
  PLATFORM_REPLY_TO: z.string().email().optional(),
  DKIM_SELECTOR: z.string().default("rootmail"),

  // Domain verification. "mock" auto-passes EVERY check so the sub-tenant flow
  // is demoable without owning a domain — which means it also auto-passes for a
  // stranger claiming a domain they do not own. It defaults to "live" because
  // the failure is silent and asymmetric: a self-hoster who never sets this gets
  // a system that verifies nothing while reporting every domain as verified.
  // Opting IN to mock is a decision; falling into it must not be an accident.
  DNS_VERIFY_MODE: z.enum(["mock", "live"]).default("live"),
  // Closed beta: while "true", creating an account requires an invite code.
  // Defaults OFF so a fresh install and local dev are never accidentally shut.
  BETA_INVITE_REQUIRED: z.string().optional(),
  // How many waitlist signups may be admitted AUTOMATICALLY (minted a code and
  // mailed it by our own sequence engine). 0 = every admission stays a human
  // decision. A cap rather than a boolean because an unbounded auto-admit is
  // just open signup wearing a closed beta's clothes.
  BETA_AUTO_ADMIT_LIMIT: z.coerce.number().int().min(0).default(0),
  // Sends per beta org per day. Beta testers get every FEATURE unlocked, but
  // not unlimited volume: while our SES account is sandboxed the whole platform
  // shares 200 messages/day, so one enthusiastic tester could exhaust it in a
  // minute and every other tester — plus our own invites — would start failing.
  // Budget: 200/day total, ~50 reserved for our own mail, the rest divided by
  // BETA_AUTO_ADMIT_LIMIT testers. Raise it the day production access lands.
  //
  // Sized for FEWER testers with more room each, not the reverse: at 5/day a
  // campaign to the seeded 4-address test audience costs 4, so a tester got one
  // action per day — enough to look at rootmail, not to use it. Someone who
  // cannot form a habit only ever gives first-impression feedback. 8 × 12 costs
  // the same 96/day and buys a real loop: send, read the results, change
  // something, send again.
  BETA_DAILY_SEND_CAP: z.coerce.number().int().min(0).default(12),
  // Open try-out (see packages/core/src/open-try.ts): while "true", signup
  // needs no invite code. Accounts made that way are not beta testers; while our
  // SES account is sandboxed their own-route sends are held to
  // OPEN_TRY_DAILY_SEND_CAP per wing per day. Defaults OFF.
  OPEN_TRY: z.string().optional(),
  // Small on purpose: every own-route send to a confirmed inbox comes out of the
  // same ~200/day sandbox allowance the beta and our own mail share. Simulator
  // sends from the Sandbox workspace are bounded separately (50/day).
  OPEN_TRY_DAILY_SEND_CAP: z.coerce.number().int().min(0).default(3),
  MAIL_PROVIDER: z.enum(["mock", "ses", "mailgun", "sendgrid"]).default("mock"),
  MAILDIR: z.string().default(".maildir"),
  // SES configuration set attached to every send — REQUIRED for delivery/open/click
  // events to be published to SNS (→ /v1/webhooks/ses). Without it, messages that
  // truly delivered never advance past "sent". Unset → no config set (events off).
  SES_CONFIGURATION_SET: z.string().optional(),
  // Optional. Configuration set for rootmail's OWN system, invite and
  // transactional mail (the internal org), e.g. one without OPEN/CLICK tracking.
  // It must publish the same BOUNCE/COMPLAINT events. Unset → that mail uses
  // SES_CONFIGURATION_SET like everything else. Customer mail never uses it.
  SES_PLATFORM_CONFIGURATION_SET: z.string().optional(),

  // Subdomain whose MX points at SES inbound, for reply capture. Outbound thread
  // sends set Reply-To to reply+<threadId>@<INBOUND_DOMAIN>; the SES inbound
  // webhook parses the thread id back out. Unset → reply capture is off.
  INBOUND_DOMAIN: z.string().optional(),
  // The mail host a customer's own reply subdomain (reply.theirco.com) must point
  // its MX record at so replies route into rootmail's inbound. This is the SES
  // receiving endpoint for the region; the owner still creates the SES receipt
  // rule per activated domain (staff flips the org to active afterwards).
  INBOUND_MX_HOST: z.string().default("inbound-smtp.us-east-1.amazonaws.com"),
  // Where an automatically-created SES receipt rule delivers inbound mail. One
  // of these must be set before a branded reply domain can be provisioned — a
  // receipt rule with no action silently drops the customer's replies.
  INBOUND_S3_BUCKET: z.string().optional(),
  INBOUND_S3_PREFIX: z.string().optional(),
  INBOUND_SNS_TOPIC_ARN: z.string().optional(),
  /**
   * Comma-separated SNS topic ARNs whose notifications we will act on.
   *
   * Without this the webhook auto-confirms a subscription from ANY AWS host and
   * then trusts what it delivers, because a valid SNS signature only proves
   * Amazon sent it — not that WE own the topic. Anyone could subscribe our
   * endpoint to a topic of theirs and post signed events at us.
   *
   * Unset means accept any topic, which is the old behaviour and is warned about
   * at boot rather than silently continued.
   */
  SES_SNS_TOPIC_ARNS: z.string().optional(),
  /**
   * Comma-separated hosts no customer may link to. Subdomains match.
   *
   * Operator-controlled rather than a reputation feed we do not have: when a
   * provider forwards a phishing complaint naming a domain, this is where it
   * goes, and it takes effect on the next send without a deploy.
   */
  BLOCKED_LINK_HOSTS: z.string().optional(),
  /**
   * "false" once our sending account has production access.
   *
   * While true, the provider refuses any recipient it has not verified, so the
   * product asks customers to nominate their test recipients and explains why.
   * Set it to "false" the day access is granted and the whole apparatus — the
   * guard, the banner, the nominate flow — disappears on its own.
   */
  SES_SANDBOX_MODE: z.string().optional(),

  // --- Mailgun (a peer provider to SES, not a fallback) ---------------------
  MAILGUN_API_KEY: z.string().optional(),
  /** Default sending domain; a send from a verified domain uses that instead. */
  MAILGUN_DOMAIN: z.string().optional(),
  /** "eu" for EU-hosted accounts — a different hostname, not a parameter. */
  MAILGUN_REGION: z.enum(["us", "eu"]).default("us"),
  /** Verifies inbound Mailgun webhook signatures. Bounces are worthless without it. */
  MAILGUN_WEBHOOK_SIGNING_KEY: z.string().optional(),

  // --- Bring your own provider (beta) -----------------------------------------
  // Global kill switch. Effective only together with organizations.byo_provider.
  // Anything other than "true" means OFF: every BYO path is skipped and the
  // existing behaviour is unchanged.
  BYO_PROVIDER_ENABLED: z.string().optional(),
  // Key-encryption key for tenant provider credentials (envelope encryption).
  // 32+ random bytes, e.g. `openssl rand -base64 32`. Required to SAVE a
  // credential for a flagged org; never logged.
  PROVIDER_CREDENTIALS_KEY: z.string().optional(),
  // The previous KEK during a rotation window, so rows not yet re-wrapped still open.
  PROVIDER_CREDENTIALS_KEY_PREVIOUS: z.string().optional(),
  // Public base URL tenants point their SNS / Mailgun webhooks at. Defaults to PUBLIC_API_URL.
  BYO_WEBHOOK_BASE_URL: z.string().optional(),
  // Our intermediate role for tenant assume-role (arn:aws:iam::<ours>:role/rootmail-byo-assumer).
  // Unset = the "IAM role" option is hidden and refused.
  BYO_ASSUMER_ROLE_ARN: z.string().optional(),

  SENDGRID_API_KEY: z.string().optional(),

  // --- Billing (Stripe) ----------------------------------------------------
  // Unset => "local" billing mode: plan changes write organizations.plan
  // directly (the pre-Stripe self-serve switch). Set the secret key to flip
  // into real "stripe" mode (Checkout + subscriptions + webhooks). Every price
  // below has a default-constant fallback in PLANS/ADD_ONS, so a missing or
  // slow-loading price never breaks the app.
  STRIPE_SECRET_KEY: z.string().optional(),
  // Publishable key (pk_…) — safe to expose to the browser. Needed for on-page
  // (embedded) checkout; without it the dashboard falls back to the hosted redirect.
  STRIPE_PUBLISHABLE_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  /** "true" once tax registration is set up at Stripe, so checkout adds tax. */
  STRIPE_COLLECT_TAX: z.string().optional(),
  STRIPE_PRICE_PRO: z.string().optional(),
  STRIPE_PRICE_SCALE: z.string().optional(),
  STRIPE_PRICE_PRO_YEAR: z.string().optional(),
  STRIPE_PRICE_SCALE_YEAR: z.string().optional(),
  // Metered overage prices — per plan, since the per-1,000 rate differs by tier.
  // These must be usage-based prices backed by a Billing Meter; the meter's
  // event_name goes in STRIPE_METER_OVERAGE_* below (used to report usage).
  STRIPE_PRICE_OVERAGE_PRO: z.string().optional(),
  STRIPE_PRICE_OVERAGE_SCALE: z.string().optional(),
  STRIPE_METER_OVERAGE_PRO: z.string().optional(),
  STRIPE_METER_OVERAGE_SCALE: z.string().optional(),
  STRIPE_PRICE_SEAT: z.string().optional(),
  STRIPE_PRICE_ADDON_DEDICATED_IP: z.string().optional(),
  STRIPE_PRICE_ADDON_SUBTENANT_PACK: z.string().optional(),
  STRIPE_PRICE_ADDON_WORKSPACE_PACK: z.string().optional(),
  STRIPE_PRICE_ADDON_AI_CREDITS: z.string().optional(),
  // Yearly add-on prices (same key + _YEAR). Add-ons can be bought on a yearly sub.
  STRIPE_PRICE_SEAT_YEAR: z.string().optional(),
  STRIPE_PRICE_ADDON_DEDICATED_IP_YEAR: z.string().optional(),
  STRIPE_PRICE_ADDON_SUBTENANT_PACK_YEAR: z.string().optional(),
  STRIPE_PRICE_ADDON_WORKSPACE_PACK_YEAR: z.string().optional(),
  STRIPE_PRICE_ADDON_AI_CREDITS_YEAR: z.string().optional(),
  // Where Checkout sends the user back (success/cancel). The dashboard's URL.
  DASHBOARD_URL: z.string().url().default("http://localhost:3001"),
  // The marketing site's base URL — used to trigger on-publish ISR revalidation
  // when staff edit CMS content. The shared secret is INTERNAL_API_SECRET.
  MARKETING_URL: z.string().url().default("http://localhost:3000"),
  // The staff console's public origin (internal.rootmail.io in production) —
  // where a staff password-reset link points. Unset → https://internal.<ROOTMAIL_DOMAIN>
  // in production, http://localhost:3002 otherwise.
  STAFF_CONSOLE_URL: z.string().url().optional(),

  // --- AI template drafting ------------------------------------------------
  // Unset => a deterministic mock generator answers, so "Ask AI" is fully
  // demoable without a key. Set the key to use real Claude.
  ANTHROPIC_API_KEY: z.string().optional(),
  AI_MODEL: z.string().default("claude-opus-4-8"),

  // --- Asset uploads -------------------------------------------------------
  // Default driver writes to ASSET_STORAGE_DIR and serves at ASSET_PUBLIC_URL.
  // Set ASSET_S3_BUCKET to switch to the S3 driver (objects in S3, still served
  // through ASSET_PUBLIC_URL). AWS creds come from the SDK's default chain
  // (AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY); AWS_REGION sets the client region.
  ASSET_STORAGE_DIR: z.string().default(".assets"),
  ASSET_PUBLIC_URL: z.string().url().default("http://localhost:4000/assets"),
  UPLOAD_MAX_BYTES: z.coerce.number().int().positive().default(15 * 1024 * 1024),
  ASSET_S3_BUCKET: z.string().optional(),
  AWS_REGION: z.string().optional(),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error(
    "Invalid environment configuration:\n",
    JSON.stringify(parsed.error.flatten().fieldErrors, null, 2),
  );
  throw new Error("Invalid environment configuration");
}

const dbPoolMax = parseDbPoolMax(process.env.DB_POOL_MAX);

/*
 * Refuse to run without a real ENCRYPTION_KEY in production.
 *
 * Absent, encryption did not fail — it fell back to a literal committed in this
 * repository, logged one warning, and produced ciphertext with the `enc:v1:`
 * prefix. Every DKIM key would look protected while being readable by anyone
 * with the source, at the same moment SECURITY.md began asserting AES-256-GCM.
 * Then the first person to set a real key would break signing for every
 * sub-tenant, unrecoverably, because there is no re-wrap job.
 *
 * Booting is the only safe place to catch that: a missing key is a deployment
 * mistake, and a crash on start is loud, immediate and harmless next to
 * silently fake encryption.
 */
// Mock verification in production would hand any tenant a "verified" badge for a
// domain they do not control — the exact trust the badge exists to carry. There
// is no legitimate reason to run it hosted, so refuse rather than warn.
if (parsed.data.NODE_ENV === "production" && parsed.data.DNS_VERIFY_MODE === "mock") {
  throw new Error(
    "DNS_VERIFY_MODE=mock cannot be used in production: it auto-passes domain " +
      "verification for every tenant, including domains they do not own. Unset it " +
      "(the default is live) or set it explicitly to live.",
  );
}

if (parsed.data.NODE_ENV === "production" && !parsed.data.ENCRYPTION_KEY) {
  throw new Error(
    "ENCRYPTION_KEY is required in production (min 32 chars). Without it, stored " +
      "secrets would be encrypted with a key published in this repository. Set it " +
      "on every service that reads secrets — api AND worker — before any tenant exists.",
  );
}

export const env = {
  ...parsed.data,
  DB_POOL_MAX: dbPoolMax,
};
export type Env = typeof env;

/** The human inbox for replies to platform mail that says "just reply". */
export function platformReplyTo(): string {
  return (env.PLATFORM_REPLY_TO ?? `admin@${env.ROOTMAIL_DOMAIN}`).trim().toLowerCase();
}

/**
 * Billing mode is derived, not configured: the mere presence of a Stripe secret
 * flips the app from the local self-serve plan switch into real Stripe Checkout.
 */
export const BILLING_MODE: "stripe" | "local" = env.STRIPE_SECRET_KEY ? "stripe" : "local";

/**
 * Whether paid plans can be bought right now.
 *
 * A Stripe TEST key in production would accept Stripe's public test card and
 * hand over a paid plan for nothing, and no key at all would hand it over
 * without even that. So production sells only with a live key. Development and
 * test runs always can, and nobody is ever stopped from paying less.
 */
export function purchasesOpen(
  config: { NODE_ENV: string; STRIPE_SECRET_KEY?: string } = env,
): boolean {
  if (config.NODE_ENV !== "production") return true;
  return /^(sk|rk)_live_/.test(config.STRIPE_SECRET_KEY ?? "");
}
