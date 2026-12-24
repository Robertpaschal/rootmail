// Shapes returned by the rootmail REST API (snake_case JSON).
// Mirrors apps/api/src/lib/serialize.ts.

export type MessageStatus =
  | "queued"
  | "sending"
  | "sent"
  | "delivered"
  | "bounced"
  | "complained"
  | "failed"
  | "suppressed";

export type MessageType = "transactional" | "marketing" | "sales";
export type Priority = "high" | "normal" | "low";
export type SubTenantStatus =
  | "pending_verification"
  | "verifying"
  | "verified"
  | "failed"
  | "disabled";
/**
 * How a client's mail is LANDING — a different axis from `SubTenantStatus`, which
 * is only about whether their DNS verifies. A client can be `verified` and
 * `paused` at the same time, and showing one while hiding the other is how a
 * paused client used to read as "verified" on this screen.
 */
export type ReputationState = "ok" | "warn" | "throttled" | "paused";
export type ContactStatus = "active" | "unsubscribed" | "bounced" | "complained";

export interface Address {
  email: string;
  name?: string;
}

export interface MessageAttachment {
  url: string;
  filename: string;
  content_type: string;
  size: number;
}

export interface Message {
  id: string;
  object: "message";
  type: MessageType;
  status: MessageStatus;
  to: string;
  from: Address;
  reply_to: string | null;
  subject: string;
  sub_tenant_id: string | null;
  /** Set when this went to a rootmail test alias — the real path, safe destination. */
  test_recipient: string | null;
  /**
   * How many times a person re-sent this after it failed.
   *
   * `status` is the CURRENT state, so a message delivered on the second attempt
   * reads exactly like one that worked first time. Analytics and reputation are
   * right to count it once — this is what puts the earlier failure back on screen.
   */
  retry_count: number;
  /** The contact this reached (if a saved contact) + where it came from. */
  to_contact_id: string | null;
  campaign_id: string | null;
  sequence_id: string | null;
  template_id: string | null;
  template_version: number | null;
  priority: Priority;
  tags: string[];
  metadata: Record<string, unknown>;
  attachments: MessageAttachment[];
  /** First open/click (from the audit trail) — how far the email actually got. */
  opened_at: string | null;
  clicked_at: string | null;
  idempotency_key: string | null;
  provider: string | null;
  provider_message_id: string | null;
  content_hash: string | null;
  rendered_html: string | null;
  rendered_text: string | null;
  sandbox: boolean;
  error: string | null;
  scheduled_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuditEntry {
  event: string;
  actor: string;
  ip?: string;
  user_agent?: string;
  provider?: string;
  provider_message_id?: string;
  metadata: Record<string, unknown> | null;
  timestamp: string;
}

export interface AuditTrail {
  message_id: string;
  status: MessageStatus;
  trail: AuditEntry[];
}

export interface DnsRecord {
  purpose: "ownership" | "dkim" | "spf";
  type: "TXT";
  host: string;
  value: string;
  required: boolean;
}

export interface DnsCheck {
  purpose: string;
  host: string;
  required: boolean;
  ok: boolean;
  expected: string;
  found: string[];
  detail?: string;
}

export interface SubTenant {
  id: string;
  object: "sub_tenant";
  name: string;
  external_id: string | null;
  sending_domain: string;
  status: SubTenantStatus;
  inherits_templates: boolean;
  dkim_selector: string;
  verified_at: string | null;
  last_checked_at: string | null;
  created_at: string;
  /** How this client's mail is landing, and what enforcement is doing about it. */
  reputation: {
    state: ReputationState;
    score: number | null;
    reason: string | null;
    metrics: Record<string, unknown>;
    checked_at: string | null;
    changed_at: string | null;
    resumed_at: string | null;
  };
  /**
   * Whether the sending domain's records still resolve.
   *
   * Distinct from `status`: a client can read "verified" and already be drifting.
   * The hour between a record disappearing and their sending being stopped is the
   * only cheap moment to fix it, so the UI has to be able to show that hour.
   */
  dns: {
    drifting: boolean;
    failing_since: string | null;
    detail: string | null;
  };
  /**
   * Signing-key rotation. While `rotating` is true a new record is waiting to be
   * published and the CURRENT key is still signing every message — nothing
   * switches over until DNS agrees, so this state is safe to sit in indefinitely.
   */
  dkim: {
    selector: string;
    rotating: boolean;
    pending_selector: string | null;
    rotation_started_at: string | null;
    rotated_at: string | null;
    /** Still published on purpose: mail already sent verifies against it. */
    previous_selector: string | null;
    previous_removable_after: string | null;
  };
  dns_records?: DnsRecord[];
}

/** One reputation transition from the append-only trail, flattened by the API. */
export interface ReputationEvent {
  event: string;
  occurred_at: string;
  actor: string;
  from_state?: ReputationState;
  to_state?: ReputationState;
  reason?: string;
  score?: number | null;
  metric?: "bounce" | "complaint";
  rate?: number;
  threshold?: number;
  window_days?: number;
  previous_reason?: string | null;
  previous_metrics?: Record<string, unknown>;
}

/** `GET /v1/sub-tenants/:id/reputation` — the state, the numbers, and every
 *  warn / throttle / pause / resume this client has been through. */
export interface ReputationReport {
  object: "reputation";
  sub_tenant_id: string;
  state: ReputationState;
  score: number | null;
  reason: string | null;
  metrics: Record<string, unknown>;
  checked_at: string | null;
  changed_at: string | null;
  resumed_at: string | null;
  thresholds: Record<"warn" | "throttle" | "pause", { bounce: number; complaint: number }>;
  history: ReputationEvent[];
}

export interface VerifyResult extends SubTenant {
  verified: boolean;
  checks: DnsCheck[];
}

export type ContactStage = "subscriber" | "engaged" | "customer" | "champion" | "at_risk";

export interface ContactStagesSummary {
  object: "contact_stages";
  total: number;
  stages: Record<ContactStage, number>;
}

export interface Contact {
  id: string;
  object: "contact";
  email: string;
  name: string | null;
  phone: string | null;
  tags: string[];
  metadata: Record<string, unknown>;
  status: ContactStatus;
  /** CRM lifecycle stage — the relationship, distinct from deliverability status. */
  stage: ContactStage;
  sub_tenant_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: string;
  object: "user";
  email: string;
  name: string | null;
  avatar_url: string | null;
  email_verified: boolean;
  mfa_enabled: boolean;
  announcement_opt_out: boolean;
  created_at: string;
}

export interface Workspace {
  id: string;
  object: "workspace";
  name: string;
  slug: string;
  environment: "live" | "test";
  region: string;
  created_at: string;
}

/**
 * One signed-in identity in the browser's account roster (POST /v1/auth/accounts).
 *
 * Deliberately thinner than `User`: naming an account in the switcher needs an
 * email, a display name and a picture. A background account's MFA state and
 * email preferences have no business on a page rendered for a different one.
 */
export interface AccountIdentity {
  /** The caller's own index into the tokens it sent — an absent index is dead. */
  ref: number;
  user: {
    id: string;
    object: "user";
    email: string;
    name: string | null;
    avatar_url: string | null;
  };
  /** The workspace that account was last in — makes account ⊃ workspace legible. */
  active_workspace_name: string | null;
  impersonating: boolean;
}

export interface MeResult {
  user: User;
  workspaces: Workspace[];
  active_workspace: Workspace | null;
  /** True when a staff member is impersonating this user for support. */
  impersonating?: boolean;
  /** True inside rootmail's own account — the audience is our customers. */
  internal?: boolean;
  /** Closed-beta tester: drives the always-visible beta strip in the shell. */
  beta?: boolean;
  /** False until the org completes the post-signup onboarding wizard. */
  onboarding_completed?: boolean;
  /** Our verification email couldn't be delivered yet (closed-beta provider limits). */
  email_verification_blocked?: boolean;
}

export interface TestInbox {
  id: string;
  email: string;
  label: string | null;
  status: "pending" | "verified";
  verified_at: string | null;
}

export interface SendingAccess {
  verification_unavailable?: boolean;
  required: boolean;
  sandbox: boolean;
  provider: string;
  own_provider: boolean;
  data: TestInbox[];
}

/** An org-owned from-address, verified through SES email-identity confirmation. */
export interface SenderIdentity {
  object: "sender_identity";
  id: string;
  email: string;
  display_name: string | null;
  status: "pending" | "verified";
  is_default: boolean;
  created_at: string;
  verified_at: string | null;
}

/** The onboarding wizard's payload — business identity + profile answers. */
export interface OnboardingInput {
  business_name?: string;
  address_line?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
  business_types: string[];
  previous_provider?: string | null;
}

/** Plan-included + purchased live-workspace capacity (unlimited shown as -1). */
export interface WorkspaceLimit {
  included: number;
  purchased: number;
  used: number;
  capacity: number;
  remaining: number;
  can_create: boolean;
}

export interface WorkspacesResult {
  object: "list";
  data: Workspace[];
  workspaces_limit: WorkspaceLimit;
}

export type PlanId = "free" | "pro" | "scale" | "enterprise";

/** A DNS record a customer publishes to receive replies on their own domain. */
export interface ReplyDnsRecord {
  type: "MX" | "TXT";
  host: string;
  value: string;
  priority?: number;
  required: boolean;
  detail: string;
}

export interface ReplyDomainCheck {
  type: "MX" | "TXT";
  host: string;
  ok: boolean;
  expected: string;
  found: string[];
  detail?: string;
}

export interface Organization {
  object: "organization";
  id: string;
  name: string;
  is_beta?: boolean;
  plan: PlanId;
  postal_address: string | null;
  data_region: string;
  dedicated_ip_status: "none" | "requested" | "active";
  dedicated_ip_address: string | null;
  /** How replies come back: "inbox" (captured into the Replies inbox) or "own_mailbox". */
  reply_mode: "inbox" | "own_mailbox";
  /** Branded own-domain replies: the subdomain, its provisioning status, and the DNS to publish. */
  reply_domain: string | null;
  reply_domain_status: "none" | "pending" | "active";
  reply_domain_verified: boolean;
  reply_dns_records: ReplyDnsRecord[];
  business_types: string[];
  previous_provider: string | null;
  onboarding_completed: boolean;
  /** Effective entitlements (tier ∪ add-ons) — present on GET /v1/organization;
   * the single source of truth for keeping cross-links entitlement-aware. */
  features?: string[];
}

/** A SAML SSO connection — with the SP values (entity id, ACS, metadata) the
 * customer pastes into their identity provider. */
export interface SsoConnection {
  object: "sso_connection";
  id: string;
  email_domain: string;
  idp_entity_id: string;
  idp_sso_url: string;
  default_role: "admin" | "member";
  enforced: boolean;
  active: boolean;
  sp_entity_id: string;
  acs_url: string;
  metadata_url: string;
  scim_enabled: boolean;
  scim_base_url: string;
  created_at: string;
  updated_at: string;
}

/** Returned once when SCIM provisioning is enabled — the token is never shown again. */
export interface ScimTokenResult {
  object: "scim_token";
  token: string | null;
  base_url?: string;
}

export interface SsoConnectionResult {
  object: "sso_connection_result";
  connection: SsoConnection | null;
}

export interface SsoConnectionInput {
  email_domain: string;
  idp_entity_id: string;
  idp_sso_url: string;
  idp_certificate: string;
  default_role: "admin" | "member";
  enforced: boolean;
  active: boolean;
}

export interface Plan {
  id: PlanId;
  name: string;
  price: number | null;
  price_yearly: number | null;
  monthly_quota: number;
  allow_overage: boolean;
  overage_per_1000: number;
  included_sub_tenants: number;
  seats: number;
  workspace_limit: number;
  trial_days: number;
  ai_credits: number;
  features: string[];
  // Public sale (null when not on sale); prices are the already-discounted amounts.
  sale_percent_off: number | null;
  sale_ends_at: string | null;
  sale_price: number | null;
  sale_price_yearly: number | null;
}

export type AddonId =
  | "extra_seat"
  | "dedicated_ip"
  | "subtenant_pack"
  | "workspace_pack"
  | "ai_credit_pack";

export interface BillingAddonLine {
  id: string;
  name: string;
  quantity: number;
  unit_amount: number;
  original_unit_amount: number | null;
  sale_percent_off: number | null;
  amount: number;
}

export interface AddonCatalogItem {
  id: string;
  name: string;
  unit: string;
  /** Plain-English "what one unit is" (kills pack confusion). */
  unit_note: string;
  /** The boolean capability this add-on unlocks (roles/sso/proof/residency), or null. */
  grants_feature: string | null;
  /** Max quantity (1 = a toggle); null = stackable. */
  max: number | null;
  /** Grouping: "transactional" folds into blocks; "platform" shows everywhere. */
  group: WingId;
  description: string;
  unit_amount: number;
  unit_amount_yearly: number;
  sale_percent_off: number | null;
  sale_price: number | null;
  sale_price_yearly: number | null;
  sale_ends_at: string | null;
}

/** A wing tier or an add-on set to purchase via in-app (embedded) checkout. */
export type CheckoutPayload =
  | {
      kind: "wing";
      wing: string;
      tier_id: string;
      interval?: "month" | "year";
      blocks?: number;
      contacts?: number;
      /** This wing's own add-ons, folded into the same checkout (one subscription). */
      addons?: Record<string, number>;
    }
  | { kind: "addons"; addons: Record<string, number> };

export interface EmbeddedCheckoutResponse {
  object: "embedded_checkout";
  available: boolean;
  client_secret?: string;
  publishable_key?: string;
  /** When available=false: "assigned" (free/local applied, no payment) or "updated"
   * (an existing add-ons subscription was modified — only the delta is billed). */
  mode?: "assigned" | "updated";
}

export interface Invoice {
  id: string;
  number: string | null;
  created: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  status: string | null;
  hosted_invoice_url: string | null;
  invoice_pdf: string | null;
}

export interface BillingSummaryLine {
  label: string;
  kind: string;
  amount: number;
}

export interface BillingSummary {
  currency: string;
  interval: "month" | "year";
  custom: boolean;
  lines: BillingSummaryLine[];
  seats: { included: number; purchased: number; used: number; capacity: number; unit_price: number };
  add_ons: BillingAddonLine[];
  monthly_total: number;
  yearly_option: {
    plan_amount: number;
    addons_amount: number;
    total: number;
    equivalent_monthly: number;
    savings_vs_monthly: number;
  } | null;
  total: number;
}

export type WingId = "transactional" | "marketing" | "platform";

/** A tier in one per-wing pricing ladder (PRICING-WINGS-SPEC.md). */
export interface WingTier {
  id: string;
  wing: WingId;
  name: string;
  rank: number;
  price_monthly: number | null;
  price_yearly: number | null;
  ai_credits: number;
  features: string[];
  trial_days: number;
  included_sends: number | null;
  block_size: number | null;
  /** Transactional per-day burst cap: flat (no blocks) and per purchased block. */
  included_daily_sends: number | null;
  daily_per_block: number | null;
  allow_overage: boolean;
  overage_per_1000: number;
  included_sub_tenants: number | null;
  included_contacts: number | null;
  /** Marketing contact-size multipliers: price/sends/daily = contacts × these. */
  per_thousand_cents: number | null;
  sends_per_contact: number | null;
  daily_per_contact: number | null;
  included_audiences: number | null;
  seats: number | null;
  workspace_limit: number | null;
}
export interface WingLadder {
  current_tier_id: string | null;
  tiers: WingTier[];
}
export interface BlockBracket {
  up_to_blocks: number;
  per_block: number;
}
/** The transactional wing adds the block model (quantity × block_size sends/mo). */
export interface TransactionalLadder extends WingLadder {
  blocks: number;
  block_size: number;
  free_sends: number;
  free_daily_sends: number;
  daily_per_block: number;
  max_blocks: number;
  brackets: BlockBracket[];
}
/** The marketing wing: the user chooses a CONTACT SIZE that the tier multiplies
 * into price, monthly sends, and a daily cap. */
export interface MarketingLadder extends WingLadder {
  contacts: number;
  free_contacts: number;
  contact_steps: number[];
  max_contacts: number;
}
export interface Wings {
  transactional: TransactionalLadder;
  marketing: MarketingLadder;
  // Platform is no longer a sellable wing — its extras are add-ons (shown everywhere).
}

export interface WingCheckoutResult {
  object: "wing_checkout";
  /** stripe → redirect to `url`; assigned → applied directly; contact_sales → sales; local → applied. */
  mode: "stripe" | "assigned" | "contact_sales" | "local";
  url?: string;
  wing?: WingId;
  tier_id?: string;
  blocks?: number;
  contacts?: number;
}

export interface Billing {
  object: "billing";
  organization_id: string;
  billing_mode: "stripe" | "local";
  /** False while paid plans are closed: every purchase is refused by the API. */
  purchases_open?: boolean;
  billing_interval: "month" | "year";
  plan_status: string;
  plan: Plan;
  usage: {
    period: string;
    used: number;
    quota: number;
    remaining: number;
    /** Transactional sends today vs the block-scaled per-day burst cap (-1 = uncapped). */
    used_today: number;
    daily_limit: number;
    overage: number;
    overage_cost: number;
    over_limit: boolean;
    /** Org-level AI credits (base + packs, across both wings). */
    ai_credits: number;
    ai_used: number;
    /** Marketing volume is metered against the contact-scaled monthly + daily caps. */
    marketing_sent: number;
    marketing_allowance: number;
    marketing_sent_today: number;
    marketing_daily_limit: number;
    contacts_used: number;
    contacts_limit: number;
    audiences_used: number;
    audiences_limit: number;
  };
  summary: BillingSummary;
  addons_catalog: AddonCatalogItem[];
  // The three independent per-wing ladders (optional — absent on older API).
  wings?: Wings;
}

export interface Member {
  id: string;
  user_id: string;
  email: string;
  name: string | null;
  role: string;
  created_at: string;
}

export interface PendingInvite {
  id: string;
  email: string;
  role: string;
  expires_at: string;
}

export type SequenceStepDef =
  | { type: "wait"; hours: number }
  | { type: "send"; template: string }
  | { type: "branch"; event: "opened" | "clicked"; within_hours: number; goto: number };

export interface SequenceTriggerDef {
  type: "manual" | "contact_created" | "contact_tagged";
  tag?: string;
}

export interface Sequence {
  object: "sequence";
  id: string;
  name: string;
  status: "active" | "paused";
  trigger: SequenceTriggerDef;
  steps: SequenceStepDef[];
  exit_on: string[];
  created_at: string;
}

export interface Enrollment {
  object: "enrollment";
  id: string;
  sequence_id: string;
  email: string;
  status: string;
  current_step: number;
  next_run_at: string;
  created_at: string;
}

export interface ContactList {
  object: "contact_list";
  id: string;
  name: string;
  description: string | null;
  contacts: number;
  /** Public signup (audience growth) settings. */
  signup_enabled: boolean;
  double_opt_in: boolean;
  signup_tag: string | null;
  signup_redirect_url: string | null;
  /** Set when this audience is a live RULE rather than a membership. */
  filter: Record<string, unknown> | null;
  /** That rule as a sentence, so no UI has to re-derive it. */
  describes: string | null;
  created_at: string;
}

/** 30-day growth series + waitlist for one audience. */
export interface ListGrowth {
  object: "list_growth";
  list_id: string;
  days: { day: string; subscribed: number; unsubscribed: number }[];
  totals: { subscribed_30d: number; unsubscribed_30d: number };
  waitlisted: number;
  /** The audience's public hosted signup page. */
  hosted_url: string;
  /** The public endpoint an embedded form posts to. */
  subscribe_endpoint: string;
}

export interface ContactNote {
  id: string;
  body: string;
  author_user_id: string | null;
  created_at: string;
}

export interface ContactLifecycleEvent {
  id: string;
  kind: "subscribed" | "confirmed" | "unsubscribed" | "imported" | "waitlisted" | "admitted" | "stage_changed";
  list_id: string | null;
  list_name: string | null;
  metadata: Record<string, unknown>;
  occurred_at: string;
}

export interface ContactRecentMessage {
  id: string;
  subject: string;
  status: string;
  kind: string;
  sent_at: string;
  opened_at: string | null;
  clicked_at: string | null;
}

/** The CRM view of one contact: profile + audiences + notes + lifecycle + sends. */
export interface ContactDetail extends Contact {
  suppressed: boolean;
  lists: { id: string; name: string }[];
  notes: ContactNote[];
  events: ContactLifecycleEvent[];
  recent_messages: ContactRecentMessage[];
}

/** A tag-targeted A/B variant: contacts carrying `tag` get this template/subject
 * instead of the campaign's base message. */
export interface CampaignVariant {
  tag: string;
  template_id: string;
  subject?: string | null;
}

/** A tag carried by an audience's members, with how many carry it. */
export interface ListTag {
  tag: string;
  contacts: number;
}

export interface Campaign {
  object: "campaign";
  id: string;
  name: string;
  list_id: string | null;
  template_id: string | null;
  subject: string | null;
  from_email: string | null;
  segment_tag: string | null;
  variants: CampaignVariant[];
  status: "draft" | "scheduled" | "sending" | "sent";
  scheduled_at: string | null;
  sent_at: string | null;
  stats: { recipients: number; sent: number; suppressed: number; failed: number };
  created_at: string;
}

/** One person a campaign reached, with exactly how they engaged. */
export interface CampaignRecipient {
  message_id: string;
  email: string;
  name: string | null;
  status: MessageStatus;
  sent_at: string | null;
  opened_at: string | null;
  clicked_at: string | null;
  clicked_url: string | null;
}

export interface CampaignRecipientsBrowse extends ListResponse<CampaignRecipient> {
  total: number;
  limit: number;
  offset: number;
}

/** Message-funnel rollup shared by the per-campaign and per-sequence analytics. */
export interface MessageFunnelStats {
  total: number;
  by_status: Record<string, number>;
  funnel: { sent: number; delivered: number; opened: number; clicked: number };
  rates: { delivery: number; open: number; click: number; click_to_open: number; bounce: number };
}

export interface CampaignAnalytics extends MessageFunnelStats {
  object: "campaign_analytics";
  campaign_id: string;
}

export interface SequenceAnalytics extends MessageFunnelStats {
  object: "sequence_analytics";
  sequence_id: string;
  steps: { step: number; sent: number; delivered: number; opened: number; clicked: number }[];
}

export interface AssistantResponse {
  object: "assistant_response";
  reply: string;
  actions: { tool: string; status: number }[];
  source: "claude" | "mock";
  /** Present on chat-message replies: the chat's (possibly newly auto-set) title. */
  chat?: { id: string; title: string };
  credits: { used: number; allowance: number };
}

/** AI-credit balance (GET /v1/assistant/credits). allowance/remaining -1 = unlimited. */
export interface AiCredits {
  object: "ai_credits";
  used: number;
  allowance: number;
  remaining: number;
}

export interface AssistantChat {
  object: "assistant_chat";
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface AssistantChatMessage {
  object: "assistant_message";
  id: string;
  role: "user" | "assistant";
  content: string;
  actions: { tool: string; status: number }[];
  created_at: string;
}

export interface AssistantChatDetail extends AssistantChat {
  messages: AssistantChatMessage[];
}

export interface ProofResponse {
  object: "proof";
  bundle: Record<string, unknown>;
  signature: string;
  public_key: string;
  algorithm: string;
}

export interface Role {
  object: "role";
  id: string;
  key: string;
  name: string;
  permissions: string[];
  created_at: string;
}

export interface RolesResult {
  object: "list";
  permissions: string[];
  system_roles: Record<string, string[]>;
  data: Role[];
}

export interface MembersResult {
  object: "members";
  seats: { included: number; purchased: number; used: number; capacity: number; remaining: number };
  members: Member[];
  invitations: PendingInvite[];
}

export interface AiDraftResponse {
  object: "ai_draft";
  subject: string;
  blocks: Record<string, unknown>;
  source: "claude" | "mock";
  credits: { used: number; allowance: number };
}

export interface UploadedAsset {
  object: "asset";
  id: string;
  url: string;
  content_type: string;
  size: number;
  filename: string;
}

export interface Asset extends UploadedAsset {
  created_at: string;
}

export interface WebhookEndpoint {
  object: "webhook_endpoint";
  id: string;
  url: string;
  events: string[];
  description: string | null;
  status: "active" | "disabled";
  disabled_at: string | null;
  created_at: string;
}
export interface CreatedWebhookEndpoint extends WebhookEndpoint {
  secret: string;
}
export interface WebhookDelivery {
  object: "webhook_delivery";
  id: string;
  event: string;
  status: string;
  attempt: number;
  response_status: number | null;
  error: string | null;
  created_at: string;
}

export interface AuthSession extends MeResult {
  session_token: string;
  session_expires_at: string;
}

export interface SignupResult extends AuthSession {
  workspace: Workspace;
}

/** Login either returns a session, or — when MFA is on — a short-lived challenge
 * the client completes at /v1/auth/mfa/verify. */
export interface MfaChallenge {
  mfa_required: true;
  mfa_token: string;
}
export type LoginResult = AuthSession | MfaChallenge;

export interface MfaSetup {
  secret: string;
  otpauth_uri: string;
}
export interface MfaActivated {
  enabled: boolean;
  recovery_codes: string[];
}

export type ThreadStatus = "open" | "needs_reply" | "closed";

export type ThreadMessageKind =
  | "transactional"
  | "marketing"
  | "sales"
  | "campaign"
  | "sequence"
  | "reply"
  | "message";

export interface ThreadMessage {
  id: string;
  object: "thread_message";
  direction: "outbound" | "inbound";
  message_id: string | null;
  from: string;
  /** The sender's display name, when the linked message carried one. */
  from_name: string | null;
  to: string;
  body_html: string | null;
  body_text: string | null;
  created_at: string;
  /** Where an outbound entry came from (Campaign / Sequence / a plain send); inbound is "reply". */
  kind: ThreadMessageKind;
  /** The email's subject line. */
  subject: string | null;
  /** The email's own lifeline: delivery status + first open/click. Null for inbound. */
  status: string | null;
  opened_at: string | null;
  clicked_at: string | null;
  attachments: { filename: string; size: number; content_type: string }[];
}

export interface Thread {
  id: string;
  object: "thread";
  subject: string;
  status: ThreadStatus;
  contact_email: string;
  /** The contact's display name, when we know it. */
  contact_name: string | null;
  /** A short last-message preview for the conversation list. */
  preview: string | null;
  /** The real From of the latest reply (may differ from the contact). */
  last_reply_from?: string | null;
  sub_tenant_id: string | null;
  last_message_at: string;
  created_at: string;
  messages?: ThreadMessage[];
}

export type TemplateType = "transactional" | "marketing" | "sales" | "any";

export interface Template {
  id: string;
  object: "template";
  name: string;
  slug: string;
  type: TemplateType;
  subject: string;
  html: string;
  text: string | null;
  blocks: Record<string, unknown> | null;
  variables_schema: Record<string, unknown>;
  current_version: number;
  sub_tenant_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApiKey {
  id: string;
  object: "api_key";
  name: string;
  prefix: string;
  last4: string;
  mode: "live" | "test";
  /** Null = a workspace key. Set = pinned to that client and nothing else. */
  sub_tenant_id: string | null;
  revoked: boolean;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

/** Only returned by POST /v1/api-keys — the full secret, shown exactly once. */
export interface CreatedApiKey extends ApiKey {
  key: string;
}

export interface ListResponse<T> {
  object: "list";
  data: T[];
}

/** Paged contact browse (GET /v1/contacts). */
export interface ContactsBrowse extends ListResponse<Contact> {
  total: number;
  limit: number;
  offset: number;
}

/** Members of one audience — a page, plus the audience's whole lifecycle mix. */
export interface ListMembers extends ListResponse<Contact> {
  total: number;
  limit: number;
  offset: number;
  stages: Record<ContactStage, number>;
}

export interface DeliverabilityFactor {
  id: string;
  severity: "info" | "warning" | "critical";
  label: string;
  detail: string;
}

export interface EmailAuthItem {
  mechanism: "spf" | "dkim" | "dmarc" | "bimi";
  status: "pass" | "weak" | "missing" | "blocked";
  label: string;
  detail: string;
  recommendation: string | null;
  record: { type: "TXT"; host: string; value: string } | null;
  found: string[];
}

export interface EmailAuthReport {
  object: "email_auth";
  sub_tenant_id: string;
  domain: string;
  mode: "mock" | "live";
  dmarc_policy: "none" | "quarantine" | "reject" | null;
  items: EmailAuthItem[];
  summary: { passing: number; total: number; enforced: boolean };
}

export interface Analytics {
  object: "analytics";
  window_days: number;
  scope: { sub_tenant_id: string | null; type?: "transactional" | "marketing" | null };
  funnel: { sent: number; delivered: number; opened: number; clicked: number };
  rates: { delivery: number; open: number; click: number; click_to_open: number; bounce: number };
  /** Daily outcomes — sends, deliveries, engagement, and bounces per day. */
  series: {
    date: string;
    sent: number;
    delivered?: number;
    opened?: number;
    clicked?: number;
    bounced?: number;
  }[];
  top_templates: {
    template_id: string | null;
    name: string;
    sent: number;
    delivered: number;
    delivered_rate: number;
  }[];
}

export interface ImportResult {
  object: "import_result";
  kind: "suppressions" | "contacts";
  total: number;
  imported: number;
  invalid: number;
  duplicates?: number;
  existing?: number;
  list_id?: string | null;
  added_to_list?: number;
}

export interface RetentionPolicy {
  object: "retention";
  retention_days: number | null;
  retention_mode: "redact" | "delete";
  affected_now: number;
}

export interface ComplianceExport {
  object: "compliance_export";
  bundle: {
    workspace_id: string;
    sub_tenant_id: string | null;
    range: { from: string; to: string };
    generated_at: string;
    message_count: number;
    messages: unknown[];
  };
  signature: string;
  public_key: string;
  algorithm: "ed25519";
}

export interface Deliverability {
  object: "deliverability";
  scope: { sub_tenant_id: string | null };
  window_days: number;
  volume: {
    total: number;
    delivered: number;
    bounced: number;
    complained: number;
    failed: number;
    suppressed: number;
    in_flight: number;
  };
  rates: { delivery: number; bounce: number; complaint: number; failure: number };
  suppressions: { total: number; by_reason: Record<string, number> };
  domains: { total: number; verified: number; unverified: number };
  score: number | null;
  grade: "A" | "B" | "C" | "D" | "F" | null;
  status: "no_data" | "excellent" | "good" | "at_risk" | "critical";
  confidence: "none" | "low" | "high";
  factors: DeliverabilityFactor[];
  recommendations: string[];
}

/** A support conversation with the rootmail team (human, not the AI assistant). */
export interface SupportMessage {
  object: "support_message";
  id: string;
  ticket_id: string;
  author: "customer" | "staff";
  staff_user_id: string | null;
  body: string;
  created_at: string;
}

export interface SupportTicket {
  object: "support_ticket";
  id: string;
  organization_id: string | null;
  email: string;
  name: string | null;
  subject: string | null;
  status: "open" | "closed";
  handled_by_staff_id: string | null;
  last_message_at: string;
  created_at: string;
  /** Present on GET /v1/support/:id and after a reply. */
  messages?: SupportMessage[];
}

/** A reserved test address: the real send path, to a destination that can't be harmed. */
export interface TestRecipient {
  object: "test_recipient";
  slug: string;
  email: string;
  label: string;
  description: string;
  outcome: "delivered" | "bounced" | "complained" | "suppressed" | "delivered_ooto";
}

/** One recipient's actual copy of a campaign, resolved BEFORE it's sent.
 * (Distinct from CampaignRecipient, which is post-send engagement.) */
export interface CampaignPreviewRecipient {
  object: "campaign_recipient";
  email: string;
  name: string | null;
  tags: string[];
  /** The A/B variant tag their tags selected, if any. */
  variant_tag: string | null;
  template_name: string;
  /** True when someone edited this person's copy by hand. */
  edited: boolean;
  /** Fully rendered for THIS person — the same output the worker produces. */
  subject: string;
  html: string;
  text: string;
}

/**
 * The account a customer's mail actually leaves from.
 *
 * Absent `id` means nothing is connected and sending goes through rootmail's own
 * account. Credentials are never returned — only whether they work.
 */
export interface SendingProvider {
  object: "sending_provider";
  id?: string;
  connected?: false;
  provider?: "ses" | "mailgun" | "smtp";
  sending_domain?: string | null;
  status?: "pending" | "active" | "failed" | "awaiting_feedback";
  last_error?: string | null;
  verified_at?: string | null;
  last_checked_at?: string | null;
  note?: string;
  /** Present only when bring-your-own-provider is on for this org. */
  byo?: boolean;
  credential_hint?: string | null;
  sending_domains?: string[];
  configuration_set?: string | null;
  sns_topic_arn?: string | null;
  webhook_url?: string | null;
  /** SMTP: "none" — there is no event feed; bounces go to the tenant's own mailbox. */
  feedback?: { kind: "none" | "webhook"; note?: string };
  /** Present (non-null) only when ops enabled assume-role: what the tenant needs to create the role. */
  assume_role?: {
    assumer_role_arn: string;
    external_id: string;
    trust_policy: unknown;
    permissions_policy: unknown;
  } | null;
}

/** One suppressed address (GET /v1/suppressions). Read-only. */
export interface Suppression {
  object: "suppression";
  id: string;
  email: string;
  reason: "bounce" | "complaint" | "unsubscribe" | "manual";
  source: string | null;
  sub_tenant_id: string | null;
  created_at: string;
}

/** Paged suppression list, newest first. */
export interface SuppressionsPage extends ListResponse<Suppression> {
  scope: { sub_tenant_id: string | null };
  page: number;
  limit: number;
  total: number;
  has_more: boolean;
}
