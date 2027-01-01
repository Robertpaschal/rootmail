import { buildDnsRecords, providerOfAccount, testRecipientFor } from "@rootmail/core";
import { distinctConversationMessages } from "@rootmail/db";
import type {
  ApiKey,
  AuditEntry,
  Contact,
  Message,
  SubTenant,
  Template,
  Thread,
  ThreadMessage,
  User,
  Workspace,
} from "@rootmail/db";

/** Everything the inbox needs to render one thread entry as a FULL email: where
 * it came from, its subject, delivery status + engagement times, the sender's
 * display name, and its attachments. Inbound entries are always kind "reply". */
export interface ThreadMessageSource {
  kind: "transactional" | "marketing" | "sales" | "campaign" | "sequence" | "reply" | "message";
  subject?: string | null;
  status?: string | null;
  fromName?: string | null;
  attachments?: { filename: string; size: number; content_type: string }[];
  openedAt?: Date | null;
  clickedAt?: Date | null;
}

export function serializeThreadMessage(m: ThreadMessage, source?: ThreadMessageSource) {
  return {
    id: m.id,
    object: "thread_message",
    direction: m.direction,
    message_id: m.messageId,
    from: m.fromEmail,
    from_name: source?.fromName ?? null,
    to: m.toEmail,
    body_html: m.bodyHtml,
    body_text: m.bodyText,
    created_at: m.createdAt,
    kind: source?.kind ?? (m.direction === "inbound" ? "reply" : "message"),
    subject: source?.subject ?? null,
    // The email's own lifeline — status advances via provider events; opens/clicks
    // come from the audit trail. Null for inbound entries.
    status: source?.status ?? null,
    opened_at: source?.openedAt ?? null,
    clicked_at: source?.clickedAt ?? null,
    attachments: source?.attachments ?? [],
  };
}

export interface ThreadExtras {
  contactName?: string | null;
  preview?: string | null;
  source?: (m: ThreadMessage) => ThreadMessageSource | undefined;
  /** The From of the newest inbound entry (list view). Derived from msgs when given. */
  lastReplyFrom?: string | null;
}

function latestInboundFrom(msgs: ThreadMessage[]): string | null {
  let best: ThreadMessage | null = null;
  for (const m of msgs) if (m.direction === "inbound" && (!best || m.createdAt > best.createdAt)) best = m;
  return best?.fromEmail ?? null;
}

export function serializeThread(t: Thread, msgs?: ThreadMessage[], extra?: ThreadExtras) {
  return {
    id: t.id,
    object: "thread",
    subject: t.subject,
    status: t.status,
    contact_email: t.contactEmail,
    contact_name: extra?.contactName ?? null,
    preview: extra?.preview ?? null,
    // The real sender of the latest reply — never assumed to be the contact.
    last_reply_from: extra?.lastReplyFrom ?? (msgs ? latestInboundFrom(msgs) : null),
    sub_tenant_id: t.subTenantId,
    last_message_at: t.lastMessageAt,
    created_at: t.createdAt,
    ...(msgs ? { messages: distinctConversationMessages(msgs).map((m) => serializeThreadMessage(m, extra?.source?.(m))) } : {}),
  };
}

export function serializeUser(u: User) {
  return {
    id: u.id,
    object: "user",
    email: u.email,
    name: u.name,
    avatar_url: u.avatarUrl,
    email_verified: u.emailVerifiedAt != null,
    mfa_enabled: u.mfaEnabledAt != null,
    announcement_opt_out: u.announcementOptOutAt != null,
    created_at: u.createdAt,
  };
}

export function serializeWorkspace(w: Workspace) {
  return {
    id: w.id,
    object: "workspace",
    name: w.name,
    slug: w.slug,
    environment: w.environment,
    region: w.region,
    // How the workspace's own mail is doing. Each client has its own.
    reputation: { state: w.reputationState, reason: w.reputationState === "ok" ? null : w.reputationReason },
    created_at: w.createdAt,
  };
}

/** First-open / first-click timestamps (from the audit trail) — engagement lives
 * there, not on the message row, so list callers pass it in when they've joined it. */
export interface MessageEngagement {
  openedAt?: Date | null;
  clickedAt?: Date | null;
}

export function serializeMessage(m: Message, engagement?: MessageEngagement) {
  return {
    id: m.id,
    object: "message",
    opened_at: engagement?.openedAt ?? null,
    clicked_at: engagement?.clickedAt ?? null,
    type: m.type,
    status: m.status,
    to: m.toEmail,
    from: m.fromName ? { name: m.fromName, email: m.fromEmail } : { email: m.fromEmail },
    reply_to: m.replyTo,
    subject: m.subject,
    sub_tenant_id: m.subTenantId,
    // A rootmail test alias (bounced@test.rootmail.dev …): the send takes the real
    // path but lands on the SES mailbox simulator. Surfaced so every view can say
    // so plainly instead of showing what looks like a real customer's bounce.
    test_recipient: testRecipientFor(m.toEmail)?.slug ?? null,
    // How many times a person re-sent this after a failure. Exposed because a
    // message DELIVERED on the second attempt would otherwise be indistinguishable
    // from one that worked first time — the status column is the current state,
    // and without this the earlier failure disappears from every view but the
    // audit trail. Analytics and reputation deliberately still count the message
    // ONCE, by its current status; this only restores the history to the screen.
    retry_count: m.retryCount,
    // Relationship: who this reached and where it came from — lets any message be
    // shown in the context of the contact and its source (campaign / sequence /
    // a direct transactional send), not just as a status + email address.
    to_contact_id: m.toContactId ?? null,
    campaign_id: m.campaignId ?? null,
    sequence_id: m.sequenceId ?? null,
    template_id: m.templateId,
    template_version: m.templateVersion,
    priority: m.priority,
    tags: m.tags,
    metadata: m.metadata,
    attachments: m.attachments,
    idempotency_key: m.idempotencyKey,
    provider: m.provider,
    provider_message_id: m.providerMessageId,
    content_hash: m.contentHash,
    ...(m.authExpiresAt ? { content_policy: "authentication-v1", workspace_id: m.workspaceId, expires_at: m.authExpiresAt } : {}),
    rendered_html: m.renderedHtml,
    rendered_text: m.renderedText,
    sandbox: m.sandbox,
    error: m.error,
    scheduled_at: m.sendAt,
    created_at: m.createdAt,
    updated_at: m.updatedAt,
  };
}

export function serializeAudit(e: AuditEntry) {
  return {
    event: e.event,
    actor: e.actorId ? `${e.actor}:${e.actorId}` : e.actor,
    ip: e.ip ?? undefined,
    user_agent: e.userAgent ?? undefined,
    provider: e.provider ?? undefined,
    provider_message_id: e.providerMessageId ?? undefined,
    metadata: e.metadata,
    timestamp: e.occurredAt,
  };
}

/** Everything a client's DNS records are built from, wherever its domain lives. */
export function dnsInputFor(t: SubTenant): Parameters<typeof buildDnsRecords>[0] {
  return {
    domain: t.sendingDomain,
    verificationToken: t.verificationToken,
    dkimSelector: t.dkimSelector,
    dkimValue: t.dkimPublicKey,
    // During a rotation the caller must see BOTH records — the list is what
    // the dashboard renders, and showing only the new one would read as
    // "replace this", which is the one instruction that breaks signing.
    pendingDkimSelector: t.nextDkimSelector,
    pendingDkimValue: t.nextDkimPublicKey,
    sesDkimTokens: t.sesDkimTokens,
    identityAccount: t.identityAccount,
    providerDns: t.providerDns,
  };
}

export function serializeSubTenant(t: SubTenant, opts: { includeDns?: boolean } = {}) {
  const base = {
    id: t.id,
    object: "sub_tenant",
    name: t.name,
    external_id: t.externalId,
    sending_domain: t.sendingDomain,
    status: t.status,
    // False: left out when the account moved to a plan with fewer clients. It
    // keeps everything and can't send until it is made active again.
    active_on_plan: t.planPausedAt === null,
    inherits_templates: t.inheritsTemplates,
    // Where this client's domain is set up: your own account, or Rootmail's.
    sending_account: t.identityAccount ? providerOfAccount(t.identityAccount) : "rootmail",
    // The choice: "own" follows your connected account, "rootmail" stays on Rootmail's setup.
    sends_through: t.sendsThrough,
    // The client's own tenant in your Amazon account. Null when it has none.
    ses_tenant: t.sesTenantName,
    dkim_selector: t.dkimSelector,
    verified_at: t.verifiedAt,
    last_checked_at: t.lastCheckedAt,
    created_at: t.createdAt,
    // How this client's mail is actually landing, and what we're doing about it.
    // Always present so a caller can branch on it without a second request —
    // "why is my send failing" must be answerable from the object you already hold.
    reputation: {
      state: t.reputationState,
      score: t.reputationScore,
      reason: t.reputationReason,
      // While paused: "rootmail" (the numbers), "person", "amazon_policy" or "amazon".
      paused_by: t.reputationState === "paused" ? (t.reputationSource ?? "rootmail") : null,
      metrics: t.reputationMetrics,
      checked_at: t.reputationCheckedAt,
      changed_at: t.reputationChangedAt,
      resumed_at: t.reputationResumedAt,
    },
    // Whether the domain's records still resolve. Separate from `status` because
    // it answers a different question: status says whether this client may send,
    // dns says whether the thing that made them sendable is still true. A client
    // can be "verified" and already drifting — that hour is when it is cheap to fix.
    dns: {
      drifting: t.dnsFailingSince !== null,
      failing_since: t.dnsFailingSince,
      detail: t.dnsDriftDetail,
    },
    // Key rotation. `pending_selector` is the whole state a caller needs: while
    // it is set, a new record is waiting to be published and the CURRENT key is
    // still the one signing. Nothing switches until DNS agrees.
    dkim: {
      selector: t.dkimSelector,
      rotating: t.nextDkimSelector !== null,
      pending_selector: t.nextDkimSelector,
      rotation_started_at: t.dkimRotationStartedAt,
      rotated_at: t.dkimRotatedAt,
      // Still published, still needed: mail already sent verifies against it.
      previous_selector: t.previousDkimSelector,
      previous_removable_after: t.previousDkimRetireAt,
    },
  };
  if (!opts.includeDns) return base;
  return {
    ...base,
    dns_records: buildDnsRecords(dnsInputFor(t)),
  };
}

export function serializeTemplate(t: Template) {
  return {
    id: t.id,
    object: "template",
    name: t.name,
    slug: t.slug,
    type: t.type,
    subject: t.subject,
    html: t.html,
    text: t.text,
    blocks: t.blocks,
    variables_schema: t.variablesSchema,
    current_version: t.currentVersion,
    sub_tenant_id: t.subTenantId,
    created_at: t.createdAt,
    updated_at: t.updatedAt,
  };
}

export function serializeApiKey(k: ApiKey) {
  return {
    id: k.id,
    object: "api_key",
    name: k.name,
    // `rm_live` / `rm_test` + last 4 — enough to identify a key, never the secret.
    prefix: k.prefix,
    last4: k.last4,
    mode: k.mode,
    // Null = a workspace key that may act as any client via the header. Set = the
    // key IS that client and cannot reach anything else.
    sub_tenant_id: k.subTenantId,
    revoked: k.revokedAt != null,
    last_used_at: k.lastUsedAt,
    revoked_at: k.revokedAt,
    created_at: k.createdAt,
  };
}

export function serializeContact(c: Contact) {
  return {
    id: c.id,
    object: "contact",
    email: c.email,
    name: c.name,
    phone: c.phone,
    tags: c.tags,
    metadata: c.metadata,
    status: c.status,
    // CRM lifecycle stage — the relationship, distinct from deliverability status.
    stage: c.stage,
    sub_tenant_id: c.subTenantId,
    created_at: c.createdAt,
    updated_at: c.updatedAt,
  };
}
