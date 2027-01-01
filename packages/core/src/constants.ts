/**
 * Shared enums for the rootmail domain model.
 *
 * This module is intentionally dependency-free and side-effect-free so it can be
 * imported by the database schema (via `@rootmail/core/constants`) without pulling
 * in env parsing, Redis, or the queue.
 */

export const MESSAGE_TYPES = ["transactional", "marketing", "sales"] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

/**
 * What KIND of platform mail this is — and therefore what may stop it.
 *
 * rootmail now reaches its own customers through rootmail, which means our
 * password resets travel the same pipeline as our feature announcements. That
 * pipeline suppresses. Applying one suppression rule to all of it would hand an
 * attacker a weapon, so the class decides:
 *
 * - "security"      Account integrity: verification, password reset, "your
 *                   password changed", "a new device signed in", MFA. ONLY a
 *                   hard bounce stops these — never a complaint, never a
 *                   manual entry, never an unsubscribe, and they carry no
 *                   unsubscribe affordance at all.
 * - "transactional" Receipts, invoices, the relationship mail you get because
 *                   you are a customer. Honours deliverability suppressions
 *                   (bounce/complaint/manual), ignores unsubscribe.
 * - "marketing"     Announcements, win-backs, feature drops. Fully gated, and
 *                   unsubscribable, exactly like any customer's marketing.
 *
 * WHY SECURITY IS DIFFERENT — do not "simplify" this away. A complaint is one
 * click on "mark as spam". If a complaint suppressed security mail too, then:
 *
 *   - marking one of our announcements as spam would permanently disable that
 *     account's password recovery — a self-inflicted, irreversible lockout; and
 *   - an attacker who takes over an account and provokes a single complaint
 *     silences every "your password was changed" and "new sign-in" warning we
 *     would send the real owner. Suppressing security mail is exactly what an
 *     attacker wants; a preference must never be able to do it.
 *
 * A hard bounce is the one exception because it is not a preference — it is the
 * address not existing. Continuing to mail it helps nobody and wrecks the
 * sending reputation that every OTHER security email depends on.
 */
export const SYSTEM_MAIL_CLASSES = ["security", "transactional", "marketing"] as const;
export type SystemMailClass = (typeof SYSTEM_MAIL_CLASSES)[number];

/**
 * Which suppression reasons may stop a given class.
 *
 * Expressed as data, not branches, so the security guarantee is one line you
 * can read rather than a condition you have to reason about.
 */
export const SUPPRESSION_BLOCKS: Record<SystemMailClass, readonly string[]> = {
  security: ["bounce"],
  transactional: ["bounce", "complaint", "manual"],
  marketing: ["bounce", "complaint", "manual", "unsubscribe"],
} as const;

/** Only marketing may offer an unsubscribe. See the note above. */
export function mayUnsubscribe(cls: SystemMailClass): boolean {
  return cls === "marketing";
}

export const TEMPLATE_TYPES = ["transactional", "marketing", "sales", "any"] as const;
export type TemplateType = (typeof TEMPLATE_TYPES)[number];

export const MESSAGE_STATUSES = [
  "queued",
  "sending",
  "sent",
  "delivered",
  "bounced",
  "complained",
  "failed",
  "suppressed",
] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export const AUDIT_EVENTS = [
  "queued",
  "sending",
  "sent",
  "delivered",
  "opened",
  "clicked",
  "bounced",
  "complained",
  "unsubscribed",
  "failed",
  "suppressed",
  "retried",
  // Tenant-level reputation transitions. These are the only audit events NOT
  // about one message, so they carry a null `message_id` — every message-trail
  // query filters on that column, so they never leak into a message's history.
  // They live here rather than in a table of their own because the product's
  // promise is ONE append-only trail, and "we throttled your client" belongs in
  // it just as much as "we delivered their mail".
  "tenant_warned",
  "tenant_throttled",
  "tenant_paused",
  "tenant_resumed",
  // DNS drift. Same message-less shape, a different cause: these are about the
  // domain's records, not the mail's numbers, and the operator fixes them
  // somewhere we cannot reach — their DNS host.
  "tenant_dns_drifted",
  "tenant_dns_suspended",
  "tenant_dns_recovered",
  // DKIM rotation. Also tenant-level, also message-less.
  "dkim_rotation_started",
  "dkim_rotation_completed",
  "dkim_rotation_cancelled",
  // Who affirmed a list was permission-based, and when. Message-less like the
  // tenant events above.
  "contacts_imported",
  // A data-subject erasure. Recorded WITHOUT the address — the point is that it
  // is gone — but with who did it and how much it touched, because "we erased
  // them" needs to be answerable a year later.
  "data_erased",
] as const;
export type AuditEvent = (typeof AUDIT_EVENTS)[number];

/** The tenant-level events — the subset of AUDIT_EVENTS with no message. */
export const TENANT_AUDIT_EVENTS = [
  "tenant_warned",
  "tenant_throttled",
  "tenant_paused",
  "tenant_resumed",
  "tenant_dns_drifted",
  "tenant_dns_suspended",
  "tenant_dns_recovered",
  "dkim_rotation_started",
  "dkim_rotation_completed",
  "dkim_rotation_cancelled",
  "contacts_imported",
  "data_erased",
] as const satisfies readonly AuditEvent[];
export type TenantAuditEvent = (typeof TENANT_AUDIT_EVENTS)[number];

/**
 * How long a domain's records may fail to resolve before we stop its sending.
 *
 * Long enough that no transient resolver failure reaches it (24 checks at the
 * 15-minute sweep), short enough to bound how much unauthenticated mail goes out
 * under a domain whose DKIM record is genuinely gone — which lands in spam and
 * costs the reputation of every tenant sharing the account, not just this one.
 */
export const DNS_DRIFT_GRACE_HOURS = 6;

/** How often one tenant's DNS is re-checked. The sweep runs far more often. */
export const DNS_RECHECK_INTERVAL_MINUTES = 60;

/**
 * How old a signing key gets before we start rotating it.
 *
 * Rotation is safe to begin at any time — the old key keeps signing until the
 * new record resolves — so this is about hygiene, not risk management. Six
 * months is the common industry cadence and is short enough that a key exposed
 * by an old backup stops being useful.
 */
export const DKIM_ROTATION_AGE_DAYS = 180;

/**
 * How long the OLD record stays published after cutover.
 *
 * Not cosmetic: a receiver can verify a message long after accepting it —
 * greylisting, deferred queues, forwarded copies — and it verifies against the
 * selector the message was SIGNED with. Deleting the old record at cutover
 * silently fails those. A week covers every realistic deferral.
 */
export const DKIM_PREVIOUS_RETIRE_DAYS = 7;

/**
 * How long a started rotation may sit unpublished before we say so.
 *
 * A stalled rotation breaks nothing — we are still signing with the old key —
 * so this is a nag, never an enforcement. Anything that STOPPED a tenant's mail
 * because they hadn't got round to a DNS edit would be indefensible.
 */
export const DKIM_ROTATION_STALL_DAYS = 14;

/**
 * How often ONE address may be sent a signup confirmation for ONE audience.
 *
 * A person who genuinely did not get the first mail retries within minutes and
 * is served from the pending signup rather than a new send; a day is far beyond
 * any honest retry and far below what makes an address worth targeting.
 */
export const SUBSCRIBE_ADDRESS_COOLDOWN_SEC = 86_400;
/** Confirmations one audience may trigger per hour, whoever is asking. */
export const SUBSCRIBE_LIST_HOURLY_CAP = 60;

/**
 * Sends one account may start per minute through the API, on top of its daily
 * allowance.
 *
 * The daily quota alone let a full day's allowance leave in the first two
 * minutes after midnight, and the global limiter keys on the credential — so an
 * account could multiply its own ceiling just by minting more API keys, which
 * nothing caps. This is the burst brake, keyed on the organization, where the
 * number of keys makes no difference. Generous: real integrations send in
 * bursts, and campaigns do not come through this path at all.
 */
export const ORG_SENDS_PER_MINUTE = 120;

/** Requests a minute for one API key, and for someone without one. */
export const API_REQUESTS_PER_MINUTE = 300;
/**
 * The same, for somebody signed in to the dashboard. One page there is about
 * thirty requests made on their behalf, so the API's number stopped a person
 * after ten pages.
 */
export const DASHBOARD_REQUESTS_PER_MINUTE = 3_000;

/**
 * Total attachment bytes one message may carry.
 *
 * SES rejects a message over 10MB after MIME encoding, and base64 inflates by
 * about a third — so anything approaching this would be refused by the provider
 * anyway. The cap exists so the WORKER refuses first, in bounded memory, rather
 * than buffering an arbitrarily large customer-supplied file to find out.
 */
export const MAX_ATTACHMENT_BYTES = 7 * 1024 * 1024;

export const PRIORITIES = ["high", "normal", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const CONTACT_STATUSES = ["active", "unsubscribed", "bounced", "complained"] as const;

// The CRM lifecycle a user moves contacts through (escalate/de-escalate) —
// distinct from deliverability `status`. Positive path: subscriber → engaged →
// customer → champion; `at_risk` is the side exit (like a CRM's "lost", but
// recoverable). Stage changes are user-driven and recorded as contact_events.
export const CONTACT_STAGES = ["subscriber", "engaged", "customer", "champion", "at_risk"] as const;
export type ContactStage = (typeof CONTACT_STAGES)[number];
export type ContactStatus = (typeof CONTACT_STATUSES)[number];

export const SUBTENANT_STATUSES = [
  "pending_verification",
  "verifying",
  "verified",
  "failed",
  // Set by the reputation sweep when a tenant crosses the hard threshold, and by
  // nothing else. Cleared only by an explicit human resume — see REPUTATION_STATES.
  "disabled",
] as const;
export type SubTenantStatus = (typeof SUBTENANT_STATUSES)[number];

// How a sending tenant is currently being treated, independent of whether its DNS
// verifies. `status` answers "can this domain send at all"; this answers "should
// we let it, given how its mail is landing".
//
//   ok        → no restriction
//   warn      → the parent has been told; sends unaffected
//   throttled → sends metered to REPUTATION_THROTTLE_PER_HOUR, never dropped
//   paused    → sends rejected; `status` is also flipped to "disabled"
export const REPUTATION_STATES = ["ok", "warn", "throttled", "paused"] as const;
export type ReputationState = (typeof REPUTATION_STATES)[number];

/**
 * Which setup mail leaves through, chosen per address and per client. "own" is the
 * connected account, or Rootmail's setup while none is connected.
 */
export const SENDS_THROUGH = ["own", "rootmail"] as const;
export type SendsThrough = (typeof SENDS_THROUGH)[number];

/**
 * Who stopped a client. It decides what a resume has to do: a pause Amazon's own
 * team made can't be lifted from here, and one a person made isn't a strike.
 */
export const PAUSE_SOURCES = ["rootmail", "person", "amazon_policy", "amazon"] as const;
export type PauseSource = (typeof PAUSE_SOURCES)[number];

/** A record another provider asks for, as it gave it (Mailgun). */
export interface ProviderDnsRecord {
  type: "TXT" | "CNAME";
  host: string;
  value: string;
}

export const SUPPRESSION_REASONS = ["bounce", "complaint", "unsubscribe", "manual"] as const;
export type SuppressionReason = (typeof SUPPRESSION_REASONS)[number];

export const THREAD_STATUSES = ["open", "needs_reply", "closed"] as const;
export type ThreadStatus = (typeof THREAD_STATUSES)[number];

export const MESSAGE_DIRECTIONS = ["outbound", "inbound"] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];

// In-app AI assistant chat turns.
export const ASSISTANT_MESSAGE_ROLES = ["user", "assistant"] as const;
export type AssistantMessageRole = (typeof ASSISTANT_MESSAGE_ROLES)[number];

export const WORKSPACE_ENVIRONMENTS = ["live", "test"] as const;
export type WorkspaceEnvironment = (typeof WORKSPACE_ENVIRONMENTS)[number];

// Data-retention enforcement: "redact" strips PII/content but keeps the message
// skeleton + audit trail + content hash (so proof survives); "delete" removes the
// message rows outright (audit cascades).
export const RETENTION_MODES = ["redact", "delete"] as const;
export type RetentionMode = (typeof RETENTION_MODES)[number];

export const MEMBERSHIP_ROLES = ["owner", "admin", "member"] as const;
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number];

// Internal staff (apps/admin) — separate from customer membership roles, and
// enforced by capability (STAFF_PERMISSIONS) not hardcoded role checks, so roles
// are just named permission bundles and new ones are cheap to add.
//   superadmin: everything (money, broadcasts, staff admin, impersonation)
//   billing:    view + commerce/credit — delegate money without the keys
//   support:    view + customer tooling (suppressions, impersonate, leads)
//   readonly:   view-only (auditor/analyst)
export const STAFF_ROLES = ["superadmin", "billing", "support", "readonly"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const STAFF_PERMISSIONS = [
  "staff.read", // view orgs, messages, billing, analytics, leads, suppressions, audit
  "support.manage", // unblock suppressions, impersonate a customer, work leads
  "commerce.manage", // plans, add-ons, promotions, discounts, custom plans, account credit
  "announce.send", // broadcast announcement email to all customers
  "content.publish", // write & publish marketing content (blog posts + changelog)
  "staff.manage", // create staff, assign roles, deactivate ("fire")
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

export const STAFF_ROLE_PERMISSIONS: Record<StaffRole, StaffPermission[]> = {
  superadmin: [...STAFF_PERMISSIONS],
  billing: ["staff.read", "commerce.manage"],
  support: ["staff.read", "support.manage", "content.publish"],
  readonly: ["staff.read"],
};

// ---------------------------------------------------------------------------
// CMS — admin-managed marketing content (blog + changelog). The marketing site
// fetches the published rows over HTTP (with a static fallback) and is revalidated
// on publish; staff author it in apps/admin behind `content.publish`.
// ---------------------------------------------------------------------------
export const CMS_STATUSES = ["draft", "published"] as const;
export type CmsStatus = (typeof CMS_STATUSES)[number];

export const POST_CATEGORIES = ["Company", "Guide", "Things we like"] as const;
export type PostCategory = (typeof POST_CATEGORIES)[number];

// A changelog entry bundles one or more tagged changes.
export const CHANGE_KINDS = ["New", "Improved", "Fixed"] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];
export interface ChangeItem {
  kind: ChangeKind;
  text: string;
}

export function staffCan(role: StaffRole, permission: StaffPermission): boolean {
  return STAFF_ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

// ---------------------------------------------------------------------------
// Support — customer-care tickets, DISTINCT from sales leads. A signed-in
// customer files a ticket; staff (support.manage) triage + reply (emailed to the
// customer) + close. Threaded via support_messages.
// ---------------------------------------------------------------------------
export const SUPPORT_TICKET_STATUSES = ["open", "closed"] as const;
export type SupportTicketStatus = (typeof SUPPORT_TICKET_STATUSES)[number];
export const SUPPORT_MESSAGE_AUTHORS = ["customer", "staff"] as const;
export type SupportMessageAuthor = (typeof SUPPORT_MESSAGE_AUTHORS)[number];

// ---------------------------------------------------------------------------
// Sales / CRM — enterprise "Contact sales" leads and their lifecycle.
// ---------------------------------------------------------------------------
// Pipeline stages a lead moves through. `new` is where the public form drops
// them; `won` links to a real org (often via a custom plan); `lost` closes it.
export const LEAD_STATUSES = ["new", "contacted", "qualified", "proposal", "won", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

// Where a lead came from — defaulted by the writer (the public form sets it),
// kept as free text so new entry points don't need a migration.
export const LEAD_SOURCE_CONTACT_FORM = "contact_form";

// ---------------------------------------------------------------------------
// RBAC — a permission matrix enforced on every tier; custom roles (which remix
// these permissions) are a Scale feature.
// ---------------------------------------------------------------------------
export const PERMISSIONS = [
  "read", // view resources — baseline for every role
  "messages.send",
  "content.manage", // templates, sequences, campaigns, lists, contacts
  "domains.manage", // sub-tenants
  "webhooks.manage",
  "members.manage", // invites + roles
  "billing.manage", // plan, seats, add-ons
  "apikeys.manage",
  "proof.read", // Layer-3 proof bundles
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** Built-in roles. owner/admin are full-access; member can send + manage content
 * but not touch billing, members, keys, domains, or webhooks. Custom roles
 * (Scale) can grant any subset — e.g. a read-only "viewer" or a "marketer". */
export const SYSTEM_ROLE_PERMISSIONS: Record<MembershipRole, Permission[]> = {
  owner: [...PERMISSIONS],
  admin: [...PERMISSIONS],
  member: ["read", "messages.send", "content.manage"],
};

// ---------------------------------------------------------------------------
// Plan/subscription status — the subset of Stripe subscription statuses we act
// on. `active` is the default (and the only value local mode ever sets).
// ---------------------------------------------------------------------------
export const PLAN_STATUSES = ["active", "trialing", "past_due", "canceled", "incomplete"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

// ---------------------------------------------------------------------------
// Billing interval (monthly vs yearly). Yearly = monthly × (12 − months free).
// ---------------------------------------------------------------------------
export const BILLING_INTERVALS = ["month", "year"] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

// ---------------------------------------------------------------------------
// Outbound dev webhooks
// ---------------------------------------------------------------------------
export const WEBHOOK_ENDPOINT_STATUSES = ["active", "disabled"] as const;
export type WebhookEndpointStatus = (typeof WEBHOOK_ENDPOINT_STATUSES)[number];

// Event names a dev can subscribe to. An endpoint listing "*" receives all.
export const WEBHOOK_EVENTS = [
  "message.sent",
  "message.delivered",
  "message.opened",
  "message.clicked",
  "message.bounced",
  "message.complained",
  "message.failed",
  "message.suppressed",
  "message.received",
  // Reputation enforcement. A platform operator's own systems usually need these
  // more urgently than a person does — "tenant.paused" is the one that should
  // page someone, or flip a flag in the platform's own UI.
  "tenant.warned",
  "tenant.throttled",
  "tenant.paused",
  "tenant.resumed",
  // DNS drift. "tenant.dns_drifted" is the one worth acting on early — it fires
  // while the client's mail is still going out, and the platform operator can
  // usually reach their own customer faster than we can.
  "tenant.dns_drifted",
  "tenant.dns_suspended",
  "tenant.dns_recovered",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

/** Auto-disable an endpoint after this many consecutive fully-failed deliveries. */
export const WEBHOOK_DISABLE_THRESHOLD = 10;
/** BullMQ delivery attempts per event before it's considered finally failed. */
export const WEBHOOK_MAX_ATTEMPTS = 6;

// ---------------------------------------------------------------------------
// Sequences (drip automation) — Pro feature
// ---------------------------------------------------------------------------
export const SEQUENCE_STATUSES = ["active", "paused"] as const;
export type SequenceStatus = (typeof SEQUENCE_STATUSES)[number];

export const ENROLLMENT_STATUSES = ["active", "completed", "exited", "failed"] as const;
export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number];

export const SEQUENCE_TRIGGER_TYPES = ["manual", "contact_created", "contact_tagged"] as const;
export type SequenceTriggerType = (typeof SEQUENCE_TRIGGER_TYPES)[number];

export const SEQUENCE_STEP_TYPES = ["wait", "send", "branch"] as const;
export type SequenceStepType = (typeof SEQUENCE_STEP_TYPES)[number];

/** Events that, when they occur on an enrolled contact, end the enrollment. */
export const SEQUENCE_EXIT_EVENTS = ["replied", "unsubscribed"] as const;
export type SequenceExitEvent = (typeof SEQUENCE_EXIT_EVENTS)[number];

export const MAX_SEQUENCE_STEPS = 25;

export interface SequenceTrigger {
  type: SequenceTriggerType;
  /** Tag to match when type is "contact_tagged". */
  tag?: string;
}

export type SequenceStep =
  | { type: "wait"; hours: number }
  | { type: "send"; template: string }
  | { type: "branch"; event: "opened" | "clicked"; within_hours: number; goto: number };

// ---------------------------------------------------------------------------
// Campaigns (bulk send to a list) — Pro feature; volume via the monthly quota
// ---------------------------------------------------------------------------
export const CAMPAIGN_STATUSES = ["draft", "scheduled", "sending", "sent", "cancelled"] as const;

/**
 * How often the fan-out re-reads the campaign to see if it was cancelled.
 *
 * A campaign sends to its whole audience inside ONE job, so without a re-read
 * there is no moment between "go" and "done" at which anything can intervene —
 * a bad campaign to fifty thousand people could not be stopped, by staff or by
 * the customer who noticed the mistake. Every 25 recipients bounds the damage to
 * a couple of seconds' worth without turning the loop into a query storm.
 */
export const CAMPAIGN_CANCEL_CHECK_EVERY = 25;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

// ---------------------------------------------------------------------------
// Test recipients — the REAL send path, to a destination that can't be harmed
// ---------------------------------------------------------------------------
// A sandbox proves your integration; it can't prove delivery, because it never
// talks to the provider. These addresses close that gap: mail to them takes the
// ENTIRE live path — real SES call, real Easy-DKIM signing, real event webhooks
// — but lands on Amazon's mailbox simulator instead of a person. AWS explicitly
// excludes simulator traffic from your bounce/complaint reputation, so you can
// force a hard bounce on purpose and watch suppression do its job, safely.
//
// Users address the rootmail-branded alias; the SES provider swaps in the
// simulator mailbox at the last hop and the audit trail records the mapping.

/** The domain the friendly test aliases live on. */
export const TEST_RECIPIENT_DOMAIN = "test.rootmail.dev";

export interface TestRecipientDef {
  /** The local part users type: `<slug>@test.rootmail.dev`. */
  slug: string;
  /** What actually happens, in the user's words. */
  label: string;
  description: string;
  /** The AWS SES mailbox-simulator address this resolves to at send time. */
  simulator: string;
  /** The lifecycle this send is expected to end in — drives the UI's promise. */
  outcome: "delivered" | "bounced" | "complained" | "suppressed" | "delivered_ooto";
}

export const TEST_RECIPIENTS: TestRecipientDef[] = [
  {
    slug: "delivered",
    label: "Delivers cleanly",
    description: "A normal successful delivery. The message reaches the mailbox and you get a real delivered event.",
    simulator: "success@simulator.amazonses.com",
    outcome: "delivered",
  },
  {
    slug: "bounced",
    label: "Hard bounce",
    description: "The address rejects permanently. Watch the bounce arrive and the recipient land on your suppression list automatically.",
    simulator: "bounce@simulator.amazonses.com",
    outcome: "bounced",
  },
  {
    slug: "complained",
    label: "Marked as spam",
    description: "The recipient reports the message. Proves your complaint handling and auto-suppression work.",
    simulator: "complaint@simulator.amazonses.com",
    outcome: "complained",
  },
  {
    slug: "suppressed",
    label: "On the provider suppression list",
    description: "Already suppressed at the provider. The send is refused before it goes anywhere.",
    simulator: "suppressionlist@simulator.amazonses.com",
    outcome: "suppressed",
  },
  {
    slug: "away",
    label: "Auto-reply (out of office)",
    description: "Delivers, then bounces back an out-of-office auto-reply. Useful for testing reply handling.",
    simulator: "ooto@simulator.amazonses.com",
    outcome: "delivered_ooto",
  },
];

const TEST_BY_SLUG = new Map(TEST_RECIPIENTS.map((t) => [t.slug, t]));

/** The full alias for a scenario, e.g. "bounced@test.rootmail.dev". */
export function testRecipientAddress(slug: string): string {
  return `${slug}@${TEST_RECIPIENT_DOMAIN}`;
}

/**
 * Is this a rootmail test alias? Returns the scenario when it is. Case- and
 * whitespace-insensitive so a pasted address still matches.
 */
export function testRecipientFor(email: string): TestRecipientDef | null {
  const at = email.trim().toLowerCase();
  const [local, domain] = at.split("@");
  if (domain !== TEST_RECIPIENT_DOMAIN) return null;
  return TEST_BY_SLUG.get(local) ?? null;
}

/**
 * The address to actually hand the provider: the SES simulator mailbox for a
 * test alias, or the address itself for everything else.
 */
export function resolveDeliveryAddress(email: string): string {
  return testRecipientFor(email)?.simulator ?? email;
}

/**
 * The inverse of `resolveDeliveryAddress` for provider feedback. SES reports a
 * bounce/complaint against the address it was handed — for a test alias that is
 * the simulator mailbox — but suppressions are keyed on the address the user
 * sent to (the alias), which is what the pre-send check looks up. So when the
 * message was sent to a test alias and the reported recipient is that alias's
 * simulator mailbox, return the alias. Every other address is returned unchanged.
 */
export function suppressionAddressFor(reported: string, sentTo: string): string {
  const scenario = testRecipientFor(sentTo);
  if (scenario && reported.trim().toLowerCase() === scenario.simulator) return sentTo;
  return reported;
}

/**
 * Sandbox sends cost nothing, and a sandbox send to a test recipient takes the
 * REAL provider path (that's what makes the sandbox worth anything). Free plus
 * real needs a bound, so the sandbox gets a generous daily allowance of them.
 * In a live workspace a test send is an ordinary send against ordinary quota.
 */
export const SANDBOX_TEST_SENDS_PER_DAY = 50;

// ---------------------------------------------------------------------------
// Contact traits
// ---------------------------------------------------------------------------

/**
 * A trait whose key starts with `_` is PRIVATE: stored, segmentable, never
 * displayed on the contact record.
 *
 * Syncing an app's users into rootmail always drags along keys that exist to
 * JOIN, not to read — a primary key, an internal tier code, a billing counter.
 * They are genuinely useful (you segment on them) and genuinely noise (nobody
 * opening a customer's record wants to read `organization_id:
 * org_8pgwbdw5xioqmpkjncire54y`). We found this by dogfooding: our own sync put
 * five of them on every customer, and the contact page dutifully rendered the
 * lot.
 *
 * So the underscore is the contract. It costs a caller one character and it is
 * the same convention their database already uses for "internal column".
 */
export function isPrivateTrait(key: string): boolean {
  return key.startsWith("_");
}

/**
 * A trait key as a person should read it: `signed_up_at` → "Signed up at".
 *
 * Shared so the contact record, the segment builder and the campaign preview
 * all name a trait identically — a trait called one thing in the rule builder
 * and another on the record is how you lose faith in both.
 */
export function traitLabel(key: string): string {
  const words = key.replace(/^_/, "").replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Public inbox ownership is not authorization to authenticate that provider's domain. */
export function isPublicMailboxSender(email: string): boolean {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  return /^(gmail|googlemail|yahoo|ymail|rocketmail|hotmail|outlook|live|msn|icloud|me|mac|aol|proton|protonmail|pm|gmx|mail|yandex)\.(com|net|me|co\.uk|de|fr)$/.test(domain);
}

export const PUBLIC_MAILBOX_SENDER_WARNING = "Gmail, Outlook and other personal inbox addresses cannot authenticate their domain through Rootmail. Mail sent as these addresses may go to spam. Use a Rootmail beta address or authenticate a domain you own before testing delivery.";

/** One stable, org-specific address; never a shared house support identity. */
export function betaSenderAddress(organizationId: string, domain: string): string {
  return `beta+${organizationId.toLowerCase()}@${domain.toLowerCase()}`;
}

/**
 * True for an address minted by betaSenderAddress on `domain`. These are sending
 * identities, not mailboxes: rootmail.io's MX is a human mail host that has no
 * such user, so a reply sent straight to one hard-bounces. Every send from one
 * must carry a routable Reply-To (see resolveReplyTo in @rootmail/db).
 */
export function isPlatformBetaAddress(email: string | null | undefined, domain: string): boolean {
  const e = (email ?? "").trim().toLowerCase();
  const at = e.indexOf("@");
  return e.startsWith("beta+") && at > "beta+".length && at === e.lastIndexOf("@") && e.slice(at + 1) === domain.trim().toLowerCase();
}

/** Stored on a message the worker refused to send from a beta address because
 * no reply-capture address could be attached. Customer-facing: no provider or
 * infrastructure names. */
export const BETA_REPLY_CAPTURE_UNAVAILABLE =
  "Not sent: replies to your Rootmail beta address are delivered to your Replies inbox, and that reply service was unavailable for this email, so a reply to it would have bounced. Nothing was sent. Try again in a few minutes, or set a Reply-To address you read.";
