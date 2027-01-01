export type MessageType = "transactional" | "marketing" | "sales";
export type Priority = "high" | "normal" | "low";
export type ContactStatus = "active" | "unsubscribed" | "bounced" | "complained";

export interface Address {
  email: string;
  name?: string;
}

export interface SendParams {
  to: string | Address;
  from?: string | Address;
  replyTo?: string;
  subject?: string;
  template?: string;
  templateId?: string;
  /**
   * Values merged into the template's {{placeholders}} (Handlebars). When the
   * recipient is a saved contact, their details (email, name, first_name,
   * last_name, phone, and any custom metadata fields) merge in automatically
   * first — values you pass here override them. {{unsubscribe_url}} is always
   * rootmail's signed link. The same auto-personalization applies to campaign
   * recipients and sequence enrollees.
   */
  variables?: Record<string, unknown>;
  html?: string;
  text?: string;
  type?: MessageType;
  priority?: Priority;
  tags?: string[];
  metadata?: Record<string, unknown>;
  sendAt?: string | Date;
  idempotencyKey?: string;
  subTenantId?: string;
  /** Files to attach — each references an asset uploaded via POST /v1/assets. */
  attachments?: { id: string }[];
}

export interface Message {
  id: string;
  object: "message";
  type: MessageType;
  status: string;
  to: string;
  from: Address;
  subject: string;
  provider_message_id: string | null;
  content_hash: string | null;
  /** First open/click (from the delivery events), null until they happen. */
  opened_at: string | null;
  clicked_at: string | null;
  created_at: string;
  [key: string]: unknown;
}

/** Newest first. Pass `next_cursor` back as `cursor` for the next page; null means this was the last. */
export interface ListResponse<T> {
  object: "list";
  data: T[];
  next_cursor: string | null;
  has_more: boolean;
}

/** Which page of a list. `limit` is 1 to 100, and 50 when left out. */
export interface PageParams {
  limit?: number;
  cursor?: string;
}

export interface AuditEvent {
  event: string;
  timestamp: string;
  [key: string]: unknown;
}

export interface AuditTrail {
  message_id: string;
  status: string;
  trail: AuditEvent[];
}

export interface CreateSubTenantParams {
  name: string;
  externalId?: string;
  sendingDomain: string;
  inheritsTemplatesFrom?: "parent" | "none";
  /** "own" (the default) follows your connected account. "rootmail" keeps this client on rootmail's setup. */
  sendsThrough?: "own" | "rootmail";
}

export interface DnsRecord {
  purpose: "ownership" | "dkim" | "spf";
  type: "TXT";
  host: string;
  value: string;
  required: boolean;
}

export interface SubTenant {
  id: string;
  object: "sub_tenant";
  name: string;
  sending_domain: string;
  status: string;
  dns_records?: DnsRecord[];
  /** Where the domain is set up: your own account, or rootmail's. */
  sending_account?: "rootmail" | "ses" | "mailgun" | "smtp";
  /** The choice behind it: "own" follows your connected account, "rootmail" stays on rootmail's setup. */
  sends_through?: "own" | "rootmail";
  reputation?: {
    state: "ok" | "warn" | "throttled" | "paused";
    score: number | null;
    reason: string | null;
    paused_by: "rootmail" | "person" | "amazon_policy" | "amazon" | null;
    [key: string]: unknown;
  };
  [key: string]: unknown;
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

export interface VerifyResult extends SubTenant {
  verified: boolean;
  checks: DnsCheck[];
}

export interface UpsertContactParams {
  email: string;
  name?: string;
  phone?: string;
  tags?: string[];
  metadata?: Record<string, unknown>;
  status?: ContactStatus;
}

export interface Contact {
  id: string;
  object: "contact";
  email: string;
  status: string;
  [key: string]: unknown;
}

// --- Templates ---
export interface Template {
  id: string;
  object: "template";
  name: string;
  slug: string;
  type: string;
  subject: string;
  [key: string]: unknown;
}
export interface CreateTemplateParams {
  name: string;
  slug: string;
  type: MessageType | "any";
  subject: string;
  html: string;
  text?: string;
}
export type UpdateTemplateParams = Partial<CreateTemplateParams>;

// --- Sequences ---
export interface Sequence {
  id: string;
  object: "sequence";
  name: string;
  status: "active" | "paused";
  [key: string]: unknown;
}
export interface Enrollment {
  id: string;
  object: "enrollment";
  email: string;
  status: string;
  [key: string]: unknown;
}

// --- Lists & campaigns ---
export interface ContactList {
  id: string;
  name: string;
  [key: string]: unknown;
}

/**
 * An audience that describes itself.
 *
 * Conditions read a contact's own fields (`tag`, `stage`, `status`, `email`,
 * `name`, `created_at`, `updated_at`) or any trait you sync, as `trait:<key>`.
 * Values are always sent as data — you never build a query.
 */
export interface SegmentFilter {
  /** "all" = every condition (default); "any" = at least one. */
  match?: "all" | "any";
  conditions: {
    field: string;
    op: "eq" | "neq" | "contains" | "exists" | "not_exists" | "before" | "after";
    value?: string | number | boolean | null;
  }[];
}
export interface Campaign {
  id: string;
  object: "campaign";
  name: string;
  status: string;
  [key: string]: unknown;
}

// --- Threads (Layer 2 conversations) ---
export interface Thread {
  id: string;
  object: "thread";
  status: string;
  [key: string]: unknown;
}

// --- Proof bundle (Layer 3) ---
export interface ProofBundle {
  [key: string]: unknown;
}

// --- Webhook endpoints ---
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
/** Returned only from `create` — carries the signing secret, shown once. */
export interface CreatedWebhookEndpoint extends WebhookEndpoint {
  secret: string;
}
export interface WebhookDelivery {
  object: "webhook_delivery";
  id: string;
  event: string;
  /** The event's own id. A retry or a replay repeats it, so you can spot one you already have. */
  event_id: string | null;
  status: "success" | "failed";
  attempt: number;
  response_status: number | null;
  error: string | null;
  /** What was sent. Kept for 7 days, then null. */
  payload: Record<string, unknown> | null;
  can_replay: boolean;
  created_at: string;
}
export interface CreateWebhookParams {
  url: string;
  events?: string[];
  description?: string;
}
export interface UpdateWebhookParams {
  url?: string;
  events?: string[];
  description?: string | null;
  status?: "active" | "disabled";
}

// --- Insights, compliance, migration, assistant ---------------------------

export interface Deliverability {
  object: "deliverability";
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
  status: string;
  confidence: string;
  factors: { id: string; severity: string; label: string; detail: string }[];
  recommendations: string[];
}

export interface Analytics {
  object: "analytics";
  window_days: number;
  funnel: { sent: number; delivered: number; opened: number; clicked: number };
  rates: { delivery: number; open: number; click: number; click_to_open: number };
  series: { date: string; sent: number }[];
  top_templates: { template_id: string | null; name: string; sent: number; delivered: number; delivered_rate: number }[];
}

/** Per-entity engagement rollup shared by campaign and sequence analytics. */
export interface EntityFunnel {
  total: number;
  by_status: Record<string, number>;
  funnel: { sent: number; delivered: number; opened: number; clicked: number };
  rates: { delivery: number; open: number; click: number; click_to_open: number; bounce: number };
}

export interface CampaignAnalytics extends EntityFunnel {
  object: "campaign_analytics";
  campaign_id: string;
}

export interface SequenceAnalytics extends EntityFunnel {
  object: "sequence_analytics";
  sequence_id: string;
  /** Engagement per sequence step — where the drip drops off. */
  steps: { step: number; sent: number; delivered: number; opened: number; clicked: number }[];
}

export interface EmailAuthReport {
  object: "email_auth";
  sub_tenant_id: string;
  domain: string;
  mode: "mock" | "live";
  dmarc_policy: "none" | "quarantine" | "reject" | null;
  items: {
    mechanism: string;
    status: string;
    label: string;
    detail: string;
    recommendation: string | null;
    record: { type: string; host: string; value: string } | null;
    found: string[];
  }[];
  summary: { passing: number; total: number; enforced: boolean };
}

export interface ComplianceExport {
  object: "compliance_export";
  bundle: Record<string, unknown>;
  signature: string;
  public_key: string;
  algorithm: "ed25519";
}

export interface RetentionPolicy {
  object: "retention";
  retention_days: number | null;
  retention_mode: "redact" | "delete";
  affected_now: number;
}

export interface ImportResult {
  object: "import_result";
  kind: "suppressions" | "contacts";
  total: number;
  imported: number;
  invalid: number;
  duplicates?: number;
  existing?: number;
  /** Contacts only: people you already had who gained a tag or a field. */
  updated?: number;
  /** Contacts only: rows marked as left or bounced, put on the do-not-send list. */
  suppressed?: number;
  /** Contacts only: rows whose status we couldn't read. */
  skipped?: number;
  list_id?: string | null;
  added_to_list?: number;
}

export interface AssistantResponse {
  object: "assistant_response";
  reply: string;
  actions: { tool: string; status: number }[];
  source: "claude" | "mock";
  credits: { used: number; allowance: number };
}

export interface SuppressionCheck {
  email: string;
  /** True when marketing email to them is blocked. */
  suppressed: boolean;
  /** Why, and null when they aren't on the list. An unsubscribe blocks marketing only. */
  reason: "unsubscribe" | "bounce" | "complaint" | "manual" | null;
  blocks: ("marketing" | "transactional")[];
}

export interface Billing {
  object: "billing";
  plan_status: string;
  plan: {
    id: string;
    name: string;
    price: number | null;
    monthly_quota: number;
    ai_credits: number;
    features: string[];
  };
  usage: { period: string; used: number; quota: number; remaining: number; overage: number };
}

/** A reserved test address: the real send path, to a destination that can't be harmed. */
export interface TestRecipient {
  object: "test_recipient";
  /** The local part: `<slug>@test.rootmail.dev`. */
  slug: string;
  email: string;
  label: string;
  description: string;
  outcome: "delivered" | "bounced" | "complained" | "suppressed" | "delivered_ooto";
}

export interface TestRecipientsReset {
  object: "test_recipients_reset";
  /** How many test-domain suppressions were cleared. */
  cleared: number;
  emails: string[];
}

/** One recipient's actual copy of a campaign, resolved before it's sent. */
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
  subject: string;
  html: string;
  text: string;
}

/** What's connected as the sending account. Credentials are never returned. */
export interface SendingProviderInfo {
  object: "sending_provider";
  id?: string;
  connected?: false;
  provider?: "ses" | "mailgun" | "smtp";
  sending_domain?: string | null;
  status?: "pending" | "active" | "failed" | "awaiting_feedback";
  /** Domains and addresses the account may send from. */
  sending_domains?: string[];
  /** What to create in AWS before connecting with a role. */
  assume_role?: { external_id: string; setup_command: string; permissions_command: string; trust_policy: unknown; permissions_policy: unknown } | null;
  /** Amazon only: whether clients are kept apart there, and what is missing if not. */
  clients?: { separate: boolean; missing_permissions: string[]; sandbox: boolean } | null;
  last_error?: string | null;
  verified_at?: string | null;
  note?: string;
}

/** Everything held about one recipient. Message BODIES are deliberately absent. */
export interface DataSubjectExport {
  object: "data_subject_export";
  email: string;
  generated_at: string;
  contact: Record<string, unknown> | null;
  audiences: { list: string; listId: string }[];
  messages: Record<string, unknown>[];
  conversations: Record<string, unknown>[];
  events: Record<string, unknown>[];
  suppressions: Record<string, unknown>[];
}

export interface ErasureResult {
  object: "erasure";
  email: string;
  erased: boolean;
  contact_deleted: boolean;
  messages_redacted: number;
  conversations_deleted: number;
  /** Kept on purpose: deleting it would mean emailing them again. */
  suppressions_retained: number;
  note: string;
}
