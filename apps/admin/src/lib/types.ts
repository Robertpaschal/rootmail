export type StaffRole = "superadmin" | "billing" | "support" | "readonly";
export type StaffPermission =
  | "staff.read"
  | "support.manage"
  | "commerce.manage"
  | "announce.send"
  | "content.publish"
  | "staff.manage";

// --- CMS (admin-managed blog + changelog) ---------------------------------
export type CmsStatus = "draft" | "published";
export type PostCategory = "Company" | "Guide" | "Things we like";
export type ChangeKind = "New" | "Improved" | "Fixed";
export interface ChangeItem {
  kind: ChangeKind;
  text: string;
}

export interface AdminBlogPost {
  object: "blog_post";
  id: string;
  slug: string;
  title: string;
  description: string;
  category: PostCategory;
  author: string;
  body: string;
  cover_image_url: string | null;
  external_url: string | null;
  source: string | null;
  reading_minutes: number;
  date: string;
  status: CmsStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminChangelogEntry {
  object: "changelog_entry";
  id: string;
  title: string;
  date: string;
  changes: ChangeItem[];
  status: CmsStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StaffUser {
  object: "staff_user";
  id: string;
  email: string;
  name: string | null;
  role: StaffRole;
  active: boolean;
  created_at: string;
}

export interface MeResult {
  staff: StaffUser;
  permissions: StaffPermission[];
}

export interface StaffAuditEntry {
  object: "staff_audit";
  id: string;
  actor_email: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  created_at: string;
}

export interface LoginResult {
  staff: StaffUser;
  session_token: string;
  session_expires_at: string;
}

/** Customer purchases that need staff to set up by hand (dedicated IPs today). */
export interface ProvisioningQueue {
  object: "provisioning_queue";
  dedicated_ip: { org_id: string; org_name: string; since: string }[];
  reply_domain: { org_id: string; org_name: string; domain: string | null; dns_verified: boolean; since: string }[];
}

/** What decides an account's limits. */
export type Standing = "internal" | "beta" | "custom" | "late" | "paid" | "free";
export const STANDING_LABEL: Record<Standing, string> = {
  internal: "Ours",
  beta: "Beta",
  custom: "Agreed price",
  late: "Payment failed",
  paid: "Paid",
  free: "Free",
};

export interface OrgSummary {
  object: "org_summary";
  id: string;
  name: string;
  slug: string;
  standing: Standing;
  past_due_since: string | null;
  members: number;
  usage_this_period: number;
  created_at: string;
}

export interface OrgWorkspace {
  id: string;
  name: string;
  environment: "live" | "test";
}

export interface OrgMember {
  user_id: string;
  email: string;
  name: string | null;
  role: string;
}

export interface CustomPlan {
  object: "custom_plan";
  id: string;
  organization_id: string;
  lead_id: string | null;
  name: string;
  price_cents: number;
  interval: "month" | "year";
  monthly_quota: number;
  allow_overage: boolean;
  overage_per_1000_cents: number;
  included_sub_tenants: number;
  seats: number;
  ai_credits: number;
  people: number;
  active: boolean;
  stripe_product_id: string | null;
  stripe_price_id: string | null;
  created_at: string;
  updated_at: string;
}

// An agreed price and whose it is, for the list on /pricing.
export interface CustomPlanListItem extends CustomPlan {
  organization: { id: string; name: string; past_due_since: string | null };
}

export interface BillingStatus {
  /** Who takes the money. "local" charges nothing. */
  provider: "stripe" | "local";
  live: boolean;
  publishable_set: boolean;
  /** Payment news from the provider can be read. */
  notices_set: boolean;
  /** Customers can buy. */
  purchases_open: boolean;
}

export interface CustomPlanInput {
  name: string;
  price_cents: number;
  interval: "month" | "year";
  monthly_quota: number;
  allow_overage: boolean;
  overage_per_1000_cents: number;
  included_sub_tenants: number;
  seats: number;
  ai_credits: number;
  people: number;
  lead_id?: string;
}

export interface OrgDetail {
  object: "org_detail";
  id: string;
  name: string;
  slug: string;
  standing: Standing;
  postal_address: string | null;
  data_region: string;
  dedicated_ip_status: "none" | "requested" | "active";
  dedicated_ip_address: string | null;
  dedicated_ip_config_set: string | null;
  reply_domain: string | null;
  reply_domain_status: "none" | "pending" | "active";
  reply_domain_verified: boolean;
  created_at: string;
  workspaces: OrgWorkspace[];
  members: OrgMember[];
  usage_this_period: number;
  total_messages: number;
  sub_tenants: number;
  custom_plan: CustomPlan | null;
  /** What they bought, what it costs and who collects it. */
  billing: {
    interval: "month" | "year";
    route: "rootmail" | "own";
    blocks: number;
    people: number;
    extras: Record<string, number>;
    lines: BillLine[];
    cents: number;
    price_version: string | null;
    paid_since: string | null;
    renews_at: string | null;
    past_due_since: string | null;
    pending: { blocks: number; people: number; interval: "month" | "year" } | null;
    spending_limit_cents: number | null;
    limit_overrides: { members?: number; workspaces?: number } | null;
    provider: string | null;
    customer_id: string | null;
    subscription_id: string | null;
  };
  /** Null is no limit. */
  limits: {
    emails: number | null;
    emailsPerDay: number | null;
    rootmailPerDay: number | null;
    people: number | null;
    marketingEmails: number | null;
    clients: number | null;
    members: number | null;
    workspaces: number | null;
    assistantQuestions: number | null;
  };
  usage: {
    emails: number;
    emailsToday: number;
    emailsRootmailToday: number;
    marketingRootmailToday: number;
    marketing: number;
    questions: number;
    people: number;
    clients: number;
    members: number;
    extra_emails: number;
    extra_cents: number;
  };
}

export interface BillLine {
  key: string;
  label: string;
  detail: string;
  cents: number;
}

type PriceSteps = { upTo: number; cents: number }[];
/** The one price list, as the API publishes it. Read only: it is written in the code. */
export interface PriceList {
  object: "price_list";
  version: string;
  yearly_free_months: number;
  emails: { per_block: number; steps: Record<"rootmail" | "own", PriceSteps>; extra_cents_per_1000: number; max_blocks: number };
  people: { unit: number; steps: Record<"rootmail" | "own", PriceSteps>; marketing_emails_each: number; max: number };
  clients: { included_free: number; included_paid: number; cents_each: number; ceiling_cents: number; max: number };
  free: { emails: number; emailsPerDay: number; people: number; marketingEmails: number; clients: number; members: number; workspaces: number; assistantQuestions: number };
  extras: { id: string; name: string; description: string; cents: number; unit: string }[];
  custom_floor_cents_per_1000: number;
}

export interface ListResponse<T> {
  object: "list";
  data: T[];
}

export interface AdminBilling {
  object: "admin_billing";
  invoices: { id: string; number: string | null; status: string; cents: number; currency: string; created_at: string; url: string | null }[];
}

export interface Promotion {
  object: "promotion";
  id: string;
  code: string;
  active: boolean;
  discount: string;
  duration: string | null;
  duration_in_months: number | null;
  times_redeemed: number;
  max_redemptions: number | null;
  expires_at: number | null;
}

export interface CreatePromotion {
  code: string;
  type: "percent" | "amount";
  value: number;
  duration: "once" | "repeating" | "forever";
  duration_in_months?: number;
  max_redemptions?: number;
}

export interface Suppression {
  object: "suppression";
  id: string;
  email: string;
  reason: string;
  source: string | null;
  sub_tenant_id: string | null;
  created_at: string;
}

export type LeadStatus = "new" | "contacted" | "qualified" | "proposal" | "won" | "lost";

export const LEAD_STATUSES: LeadStatus[] = [
  "new",
  "contacted",
  "qualified",
  "proposal",
  "won",
  "lost",
];

export interface Lead {
  object: "lead";
  id: string;
  name: string;
  email: string;
  company: string | null;
  website: string | null;
  phone: string | null;
  company_size: string | null;
  expected_volume: string | null;
  current_provider: string | null;
  message: string | null;
  status: LeadStatus;
  source: string;
  owner_staff_id: string | null;
  owner_email: string | null;
  organization_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeadNote {
  object: "lead_note";
  id: string;
  body: string;
  kind: string;
  staff_user_id: string | null;
  staff_email: string | null;
  created_at: string;
}

export interface LeadDetail extends Lead {
  organization: { id: string; name: string; standing: Standing } | null;
  notes: LeadNote[];
}

export interface LeadListResponse extends ListResponse<Lead> {
  counts: Record<LeadStatus, number>;
}

export type LeadPatch = Partial<{
  status: LeadStatus;
  owner_staff_id: string | null;
  organization_id: string | null;
}>;

export interface AnnouncementRecipients {
  object: "announcement_recipients";
  count: number;
}

/** An archived staff broadcast — the durable record of what went out. */
export interface Announcement {
  object: "announcement";
  id: string;
  subject: string;
  body: string;
  recipient_count: number;
  sent_by_email: string | null;
  created_at: string;
}

export interface AdminAnalytics {
  object: "admin_analytics";
  period: string;
  orgs: {
    total: number;
    paid: number;
    /** Customers by what they pay for. */
    mix: { free: number; emails: number; people: number; both: number; agreed: number };
  };
  revenue: {
    currency: string;
    mrr_estimate: number;
    by_stream: { emails: number; people: number; clients: number; extras: number; agreed: number };
    /** Emails sent past people's plans this month. */
    extra_emails: number;
    arr: number;
    arpa: number;
    trend: { period: string; mrr: number }[];
  };
  /** What decides whether a price moves. */
  price_signals: {
    free_accounts_at_a_limit: number;
    of_those_upgraded: number;
    ever_paid: number;
    stopped_paying: number;
    sales_questions_30_days: number;
  };
  volume: { emails_this_period: number; trend: { period: string; emails: number }[] };
  deliverability: {
    total: number;
    by_status: Record<string, number>;
    delivered_rate: number;
    bounce_rate: number;
    complaint_rate: number;
    /** Deliberate test sends, excluded from `total` and every rate. */
    tests_excluded: number;
  };
  ai: { credits_this_period: number };
  growth: { new_orgs_30d: number; prev_30d: number; change_pct: number | null };
}

export interface MessageSummary {
  id: string;
  object: "message";
  type: string;
  status: string;
  to: string;
  subject: string;
  sub_tenant_id: string | null;
  sandbox: boolean;
  created_at: string;
}

export interface AuditEvent {
  event: string;
  actor: string;
  ip?: string;
  user_agent?: string;
  provider?: string;
  provider_message_id?: string;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export interface MessageDetail extends MessageSummary {
  from: { name?: string; email: string };
  reply_to: string | null;
  content_hash: string | null;
  provider: string | null;
  provider_message_id: string | null;
  error: string | null;
  organization: { id: string; name: string } | null;
  workspace_id: string | null;
  audit: AuditEvent[];
}

// --- Support (customer-care tickets — distinct from sales leads) -----------
export type SupportTicketStatus = "open" | "closed";

export interface SupportMessage {
  object: "support_message";
  id: string;
  ticket_id: string;
  author: "customer" | "staff";
  staff_user_id: string | null;
  body: string;
  created_at: string;
}

export interface SupportTicketListItem {
  object: "support_ticket";
  id: string;
  organization_id: string | null;
  organization_name: string | null;
  email: string;
  name: string | null;
  subject: string | null;
  status: SupportTicketStatus;
  handled_by_staff_id: string | null;
  last_message_at: string;
  created_at: string;
  message_count: number;
  last_message: { author: "customer" | "staff"; body: string; created_at: string } | null;
}

export interface SupportTicketDetail {
  object: "support_ticket";
  id: string;
  organization_id: string | null;
  organization_name: string | null;
  email: string;
  name: string | null;
  subject: string | null;
  status: SupportTicketStatus;
  handled_by_staff_id: string | null;
  last_message_at: string;
  created_at: string;
  messages: SupportMessage[];
}

/**
 * Our own outreach to one customer.
 *
 * Read out of rootmail's own workspace — the same messages and contact any
 * customer sees for their own sends. The admin console shows it and links to
 * the real thing; it never composes or sends, because a second sender here
 * would be a second email product with none of the deliverability work.
 */
/** Our own account, as the bridge page reads it. Same tables a customer's
 *  dashboard uses — nothing here is a staff-only measurement. */
export interface InternalSummary {
  object: "internal_summary";
  organization_id: string;
  workspace_id: string;
  audience: { total: number; active: number };
  suppressed: number;
  open_threads: number;
  /** Null = our marketing footers ship without a CAN-SPAM address. */
  postal_address: string | null;
  sends_30d: {
    total: number;
    sent: number;
    bounced: number;
    complained: number;
    suppressed: number;
    failed: number;
    /** Test sends in the window — excluded from every figure above. */
    tests: number;
  };
  recent: {
    id: string;
    subject: string;
    to_email: string;
    status: string;
    /** security | transactional | marketing */
    kind: string | null;
    created_at: string;
  }[];
}

export interface CustomerOutreach {
  object: "customer_outreach";
  workspace_id: string;
  email?: string;
  contact: {
    id: string;
    status: string;
    tags: string[];
    traits: Record<string, unknown>;
  } | null;
  suppressions?: { reason: string; created_at: string }[];
  messages: {
    id: string;
    subject: string;
    status: string;
    /** security | transactional | marketing — what may stop it. */
    kind: string | null;
    error: string | null;
    created_at: string;
  }[];
}
