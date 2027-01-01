import { and, eq, isNotNull } from "drizzle-orm";
import {
  type AuditEvent,
  decryptSecret,
  enqueueSendDeferred,
  enqueueWebhookEvent,
  newId,
  REPUTATION_MAX_DEFERRALS,
  type SendJobData,
  takeThrottleToken,
  testRecipientFor,
  WEBHOOK_EVENTS,
  buildMessageId,
  replyThreadingHeaders,
  env,
  MAX_ATTACHMENT_BYTES,
  assertPublicUrl,
  BETA_REPLY_CAPTURE_UNAVAILABLE,
  byoFailureMessage,
  byoFromNotVerified,
  byoFromIsAClients,
  ownFromAllowed,
} from "@rootmail/core";
import { activeReplyDomain, auditEntries, betaReplyCaptureAvailable, clientDomainIn, db, isAnotherClientsDomain, isPlatformBetaFrom, threadReplyParent, isSuppressed,
  sameAddress, type Message, type MessageAttachment, messages, openConversationForSend, organizations, orgSendingProviders, resolveReplyTo, sendsThrough, type SubTenant, subTenants, suppressions, workspaces } from "@rootmail/db";
import { ByoProviderUnavailable, resolveProviderForMessage, type ResolvedProvider } from "./providers/for-org";
import { clientTenant, notePauseFromSend } from "./own-accounts";
import { addSesNoTrack, isInternalWorkspace, isPlatformMessage, platformConfigurationSet } from "./platform-mail";
import { unverifiedSendRecipients, RECIPIENT_VERIFICATION_REQUIRED } from "@rootmail/db";
import type { OutboundAttachment } from "./providers/types";
import { processAuthSend, type AuthSend } from "./auth-send";
import type { SendsThrough } from "@rootmail/core";
import { AUTH_SEND_MARGIN_MS, assertAuthLifetime, getAuthContentVault } from "@rootmail/core";

/** Fetch each attachment's bytes from its public asset URL (host-independent). */
/**
 * Fetch the bytes for each attachment.
 *
 * The URL comes from the CUSTOMER, and this used to be a bare `fetch` — which is
 * a server-side request forgery with delivery attached: point an attachment at
 * `http://169.254.169.254/latest/meta-data/`, or at anything else inside our
 * network, and we would fetch it and email the contents to an address of your
 * choosing. `assertPublicUrl` is the same guard webhooks have used all along; it
 * simply was never applied here.
 *
 * Also capped. Without a size limit a customer could point at an arbitrarily
 * large file and have the worker hold it in memory — and SES rejects the message
 * anyway well below that.
 */
async function loadAttachments(list: MessageAttachment[]): Promise<OutboundAttachment[]> {
  const out: OutboundAttachment[] = [];
  let total = 0;
  for (const a of list) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      // Refuse before the request leaves, not after.
      await assertPublicUrl(a.url);
      const res = await fetch(a.url, { signal: controller.signal, redirect: "error" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      // Trust the body, not the header: Content-Length is advisory and absent on
      // a chunked response, so it is a fast reject and never the real check.
      const declared = Number(res.headers.get("content-length") ?? 0);
      if (declared > MAX_ATTACHMENT_BYTES) {
        throw new Error(`larger than the ${Math.round(MAX_ATTACHMENT_BYTES / 1024 / 1024)}MB limit`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      total += buf.byteLength;
      if (buf.byteLength > MAX_ATTACHMENT_BYTES || total > MAX_ATTACHMENT_BYTES) {
        throw new Error(`larger than the ${Math.round(MAX_ATTACHMENT_BYTES / 1024 / 1024)}MB limit`);
      }
      out.push({ filename: a.filename, contentType: a.content_type, content: buf });
    } catch (err) {
      // Surface a clear, recorded reason instead of an opaque "fetch failed".
      throw new Error(`Couldn't load attachment "${a.filename}": ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      clearTimeout(timer);
    }
  }
  return out;
}

interface AuditExtra {
  provider?: string | null;
  providerMessageId?: string | null;
  metadata?: Record<string, unknown>;
}

async function audit(message: Message, event: AuditEvent, extra: AuditExtra = {}): Promise<void> {
  await db.insert(auditEntries).values({
    id: newId("audit"),
    workspaceId: message.workspaceId,
    subTenantId: message.subTenantId,
    messageId: message.id,
    event,
    actor: "system",
    provider: extra.provider ?? null,
    providerMessageId: extra.providerMessageId ?? null,
    metadata: extra.metadata ?? {},
  });

  const evt = `message.${event}`;
  if ((WEBHOOK_EVENTS as readonly string[]).includes(evt)) {
    void enqueueWebhookEvent({
      workspaceId: message.workspaceId,
      subTenantId: message.subTenantId,
      event: evt,
      data: { id: message.id, event: evt, occurred_at: new Date().toISOString() },
    });
  }
}

async function isSuppressedAtSend(message: Message): Promise<boolean> {
  const rows = await db
    .select({ subTenantId: suppressions.subTenantId, reason: suppressions.reason })
    .from(suppressions)
    .where(
      and(eq(suppressions.workspaceId, message.workspaceId), sameAddress(suppressions.email, message.toEmail)),
    );
  // The decision — hierarchical scope, and "an unsubscribe is a bulk opt-out
  // only" — lives in @rootmail/db/suppression as a pure function so it can be
  // tested. See its comment for why both halves matter.
  return isSuppressed(rows, { type: message.type, subTenantId: message.subTenantId });
}

const CLIENT_PAUSED_ERROR =
  "Sending is paused for this client because of its bounces or complaints. You can resume it from its page in the dashboard.";
const WORKSPACE_PAUSED_ERROR =
  "Your own sending is paused because of its bounces or complaints. Your clients aren't affected. Start it again from the notice at the top of your dashboard.";

const SUSPENDED_ERROR =
  "Sending is suspended for this account. Contact support to resolve it.";
const OFF_PLAN_ERROR =
  "This client isn't one of those kept active on the account's plan, so the message wasn't sent. Make the client active again under Clients, or move to Paid, then retry it.";

const DNS_SUSPENDED_ERROR =
  "Sending is stopped for this client because its DNS records no longer resolve. Restore the record and sending resumes automatically at the next check.";

// "paused" is the reputation stop; "dns_suspended" is the domain-authentication
// stop. Two different causes with two different fixes, so they must not share a
// message — an operator told "paused for reputation" would go and look at bounce
// rates that are fine.
type ReputationGate = "ok" | "deferred" | "paused" | "dns_suspended" | "suspended" | "off_plan";

/** Auth gate failures may only transition queued rows, never another worker's claim. */
async function failBeforeSend(message: Message, reason: string): Promise<boolean> {
  const [updated] = await db.update(messages).set({ status: "failed", error: reason, updatedAt: new Date() })
    .where(and(eq(messages.id, message.id), message.authExpiresAt ? eq(messages.status, "queued") : undefined))
    .returning({ id: messages.id });
  return Boolean(updated);
}

/**
 * Apply the tenant's current reputation state to one send.
 *
 * - `paused`    → the message fails, with a reason a human can act on.
 * - `throttled` → the message is re-queued into the next window, NOT dropped.
 *                 Throttling is a rate, not a rejection: the mail still goes,
 *                 just slowly enough to stop the tenant burning the shared
 *                 provider account while its operator fixes the list.
 * - otherwise   → straight through.
 */
async function reputationGate(message: Message, data: SendJobData): Promise<ReputationGate> {
  // Which reputation applies: the sub-tenant's when the send is on behalf of a
  // client, otherwise the workspace's own.
  //
  // This used to `return "ok"` for anything without a sub-tenant, which — since
  // sub-tenancy is a paid feature — meant the enforcement loop protected only
  // customers on the multi-tenant tier. An ordinary account mailing a purchased
  // list met no gate at all.
  let scopeId: string;
  let state: string;

  if (message.subTenantId) {
    const [st] = await db
      .select({ state: subTenants.reputationState, status: subTenants.status, planPausedAt: subTenants.planPausedAt })
      .from(subTenants)
      .where(eq(subTenants.id, message.subTenantId))
      .limit(1);
    if (!st) return "ok";

    // DNS drift stops sending too, and it was enforced only at the API front
    // door. A campaign fan-out or a scheduled send queued BEFORE the domain was
    // suspended would still go out — under a domain whose DKIM record has gone,
    // which is precisely the unauthenticated mail the suspension exists to
    // prevent. The queue is exactly where the check was missing.
    if (st.status !== "verified") return "dns_suspended";
    // Not one of the clients kept active on the account's plan.
    if (st.planPausedAt) return "off_plan";

    scopeId = message.subTenantId;
    state = st.state;
  } else {
    const [ws] = await db
      .select({ state: workspaces.reputationState })
      .from(workspaces)
      .where(eq(workspaces.id, message.workspaceId))
      .limit(1);
    if (!ws) return "ok";
    scopeId = message.workspaceId;
    state = ws.state;
  }

  // The staff stop-switch, checked HERE as well as at the API. A campaign
  // already fanned out into the queue is exactly the case where "we suspended
  // them" has to mean the mail stops, not that the next request is refused.
  const [orgRow] = await db
    .select({ suspended: organizations.sendingSuspended })
    .from(organizations)
    .innerJoin(workspaces, eq(workspaces.organizationId, organizations.id))
    .where(eq(workspaces.id, message.workspaceId))
    .limit(1);
  if (orgRow?.suspended) return "suspended";

  if (state === "paused") return "paused";
  if (state !== "throttled") return "ok";

  const verdict = await takeThrottleToken(scopeId);
  if (verdict.allowed) return "ok";

  const deferrals = (data.throttleDeferrals ?? 0) + 1;
  if (message.authExpiresAt && Date.now() + verdict.retryInMs + AUTH_SEND_MARGIN_MS >= message.authExpiresAt.getTime()) {
    if (!await failBeforeSend(message, "auth_expired")) return "deferred";
    await audit(message, "failed", { metadata: { reason: "auth_expired" } });
    try { await getAuthContentVault().discard({ ...message, authExpiresAt: message.authExpiresAt }); } catch { /* TTL remains. */ }
    return "deferred";
  }
  if (deferrals > REPUTATION_MAX_DEFERRALS) {
    // Past a day of trying, a queue is just a place messages go to be forgotten.
    // Fail it honestly so it shows up as failed rather than eternally pending.
    if (!await failBeforeSend(message, `Held by a send throttle for over ${REPUTATION_MAX_DEFERRALS} hours.`)) return "deferred";
    await audit(message, "failed", {
      metadata: { reason: "throttle deferral limit reached", deferrals },
    });
    return "deferred";
  }

  await enqueueSendDeferred(
    { messageId: message.id, workspaceId: message.workspaceId, throttleDeferrals: deferrals },
    verdict.retryInMs,
    message.authExpiresAt ? { singleAttempt: true, priority: "high" } : undefined,
  );
  return "deferred";
}

/** The setup this message leaves by: the sender's own account, or Rootmail's. */
async function throughFor(message: Message): Promise<SendsThrough> {
  const [ws] = await db.select({ org: workspaces.organizationId }).from(workspaces).where(eq(workspaces.id, message.workspaceId)).limit(1);
  return ws ? sendsThrough(ws.org, message.fromEmail, message.subTenantId) : "rootmail";
}

/** Process one send job: suppression → provider → status + audit transitions. */
export async function processSend(data: SendJobData, authSend?: AuthSend): Promise<void> {
  const [message] = await db.select().from(messages).where(eq(messages.id, data.messageId)).limit(1);
  if (!message) {
    console.warn(`[send] message ${data.messageId} not found — skipping`);
    return;
  }
  // Idempotent: only process a message that's still queued/sending.
  if (message.status !== "queued" && message.status !== "sending") {
    return;
  }
  if (message.authExpiresAt) {
    if (message.status !== "queued") return;
    try { assertAuthLifetime(message.authExpiresAt); }
    catch {
      if (!await failBeforeSend(message, "auth_expired")) return;
      await audit(message, "failed", { metadata: { reason: "auth_expired" } });
      try { await getAuthContentVault().discard({ ...message, authExpiresAt: message.authExpiresAt }); } catch { /* TTL remains. */ }
      return;
    }
  }

  // Campaigns, sequences and scheduled mail must observe the same restriction
  // as the composer, including recipients removed after the mail was queued.
  if (!message.sandbox && (await unverifiedSendRecipients(message.workspaceId, [message.toEmail], await throughFor(message))).length) {
    const reason = `${message.toEmail} is not confirmed. ${RECIPIENT_VERIFICATION_REQUIRED}`;
    if (!await failBeforeSend(message, reason)) return;
    await audit(message, "failed", { metadata: { reason } });
    return;
  }

  // Reputation enforcement, BEFORE the "sending" transition.
  //
  // The API rejects sends for a paused tenant at request time, but this message
  // may have been queued (or scheduled days out, or fanned out by a campaign)
  // before the pause landed. A gate that only guards the front door lets exactly
  // the mail that caused the problem keep going out the back one.
  //
  // Checking here also means a throttled message can be deferred while it is
  // still honestly `queued` — flipping it to `sending` first would leave it
  // showing "sending" for an hour without anything being sent.
  const gate = await reputationGate(message, data);
  if (gate === "deferred") return;
  if (gate !== "ok") {
    const reason =
      gate === "paused"
        ? message.subTenantId ? CLIENT_PAUSED_ERROR : WORKSPACE_PAUSED_ERROR
        : gate === "suspended"
          ? SUSPENDED_ERROR
          : gate === "off_plan"
            ? OFF_PLAN_ERROR
            : DNS_SUSPENDED_ERROR;
    if (!await failBeforeSend(message, reason)) return;
    await audit(message, "failed", { metadata: { reason } });
    return;
  }

  if (message.authExpiresAt) {
    await processAuthSend(message, audit, () => isSuppressedAtSend(message), authSend);
    return;
  }

  await db
    .update(messages)
    .set({ status: "sending", updatedAt: new Date() })
    .where(eq(messages.id, message.id));
  await audit(message, "sending");

  if (await isSuppressedAtSend(message)) {
    await db
      .update(messages)
      .set({ status: "suppressed", updatedAt: new Date() })
      .where(eq(messages.id, message.id));
    await audit(message, "suppressed", { metadata: { reason: "suppressed at send time" } });
    return;
  }

  // No DKIM material is passed to the provider, deliberately.
  //
  // This used to decrypt the sub-tenant's private key and hand it over, which
  // read as per-customer signing and was not: `ses.ts` never looked at it, and
  // SES signs with Easy DKIM on whichever identity the From domain belongs to.
  // Carrying a key nobody uses is how "we sign as the customer" survived in the
  // codebase for months while being false.
  //
  // Customer domains are now registered with SES as their own identities (see
  // ensureSendingDomainIdentity), so Easy DKIM signs as the customer's domain
  // and Amazon holds and rotates the key. The signing is real; it just is not
  // ours to do.
  const dkim = null;

  // RFC 8058 one-click unsubscribe on bulk mail (a Gmail/Yahoo bulk-sender
  // requirement): the signed per-recipient unsubscribe URL was injected into the
  // template variables at create time; surface it as headers so mailbox providers
  // can render their native "Unsubscribe" affordance. Transactional mail is exempt.
  const unsubUrl =
    message.type === "marketing" || message.type === "sales"
      ? (message.variables as Record<string, unknown> | null)?.unsubscribe_url
      : undefined;
  const unsubHeaders =
    typeof unsubUrl === "string" && unsubUrl
      ? [
          { name: "List-Unsubscribe", value: `<${unsubUrl}>` },
          { name: "List-Unsubscribe-Post", value: "List-Unsubscribe=One-Click" },
        ]
      : [];

  // RFC 5322 threading (brief P2.5). Every outbound message gets a Message-ID
  // DERIVED from its own id — no storage, no lookup, and no race with the thread
  // row that is written after this job is queued. `findThreadForReply` already
  // resolves a `msg_…` id, so an id quoted back to us needs no new machinery.
  //
  // Note SES REPLACES this with its own `<id@region.amazonses.com>`. It is still
  // worth setting: it is what non-SES providers send, and the inbound matcher
  // recognises both shapes.
  const sendingDomain = message.fromEmail.split("@")[1] ?? env.ROOTMAIL_DOMAIN;
  const threadingHeaders: { name: string; value: string }[] = [
    { name: "Message-ID", value: buildMessageId(message.id, sendingDomain) },
  ];
  // In-Reply-To / References are appended below, once the conversation this
  // message belongs to is known — the worker opens it a few lines further down,
  // and that is the only place the thread id exists on this path.
  const headers = [...unsubHeaders, ...threadingHeaders];

  // Route real sends through the org's dedicated IP when it has one active — its
  // SES configuration set points at the dedicated IP pool. Sandbox sends use the
  // mock provider and never touch SES, so skip the lookup there — unless this is
  // a reserved test recipient, which takes the live path even from the sandbox.
  const scenario = testRecipientFor(message.toEmail);
  const livePath = !message.sandbox || scenario != null;
  let configurationSet: string | null = null;
  if (livePath) {
    const [org] = await db
      .select({ status: organizations.dedicatedIpStatus, configSet: organizations.dedicatedIpConfigSet })
      .from(organizations)
      .innerJoin(workspaces, eq(workspaces.organizationId, organizations.id))
      .where(eq(workspaces.id, message.workspaceId))
      .limit(1);
    if (org?.status === "active" && org.configSet) configurationSet = org.configSet;
  }

  // Open the conversation BEFORE sending, so an email a customer sends through
  // the API is as visible as one sent from the dashboard — and so a reply to it
  // has somewhere to land.
  //
  // This path is `POST /v1/messages`: the one a developer integrating rootmail
  // into their own product uses. Campaigns and sequences have threaded since
  // they were built; this never has. So the integration path — the one whose
  // replies are most likely to be a real person answering a real receipt — was
  // the only one where the answer went nowhere. (We hit the identical gap on our
  // own platform mail and fixed it for ourselves first, which is exactly the
  // asymmetry we said we would not ship.)
  //
  // Best-effort: threading must never fail a send that is otherwise fine — with
  // one exception below: a beta From with no reply address.
  let replyTo = message.replyTo;
  let threadingError: unknown = null;
  let replyDomain: string | null = null;
  try {
    const [wsRow] = await db
      .select({
        replyMode: organizations.replyMode,
        replyDomain: organizations.replyDomain,
        replyDomainStatus: organizations.replyDomainStatus,
      })
      .from(organizations)
      .innerJoin(workspaces, eq(workspaces.organizationId, organizations.id))
      .where(eq(workspaces.id, message.workspaceId))
      .limit(1);
    // Branded own-domain replies only once receiving is actually live for it;
    // otherwise the shared address, so no reply is lost while it's pending.
    replyDomain = wsRow ? activeReplyDomain(wsRow) : null;

    const thread = await openConversationForSend({
      workspaceId: message.workspaceId,
      subTenantId: message.subTenantId,
      contactEmail: message.toEmail,
      subject: message.subject,
      fromEmail: message.fromEmail,
      messageId: message.id,
      bodyHtml: message.renderedHtml,
      bodyText: message.renderedText,
    });

    // `explicit` wins inside resolveReplyTo, so a caller who set reply_to in
    // their API call keeps it — we add capture, we never override an
    // instruction their integration deliberately gave us. (Resolved BEFORE the
    // threading headers below, so a failure there cannot cost us the Reply-To.)
    replyTo = resolveReplyTo({
      replyMode: wsRow?.replyMode,
      conversationId: thread.id,
      fromEmail: message.fromEmail,
      explicit: message.replyTo,
      replyDomain,
    });
    if (replyTo !== message.replyTo) {
      await db.update(messages).set({ replyTo, updatedAt: new Date() }).where(eq(messages.id, message.id));
    }

    // Now that the conversation is known, point this message at what the contact
    // actually sent. Without it their client files our answer as a NEW thread
    // beside the one they are reading — which is the visible half of the bug:
    // our replies did not thread on the recipient's side at all.
    try {
      const parent = await threadReplyParent(thread.id);
      if (parent) {
        headers.push(
          ...replyThreadingHeaders({
            rfcMessageId: parent.rfcMessageId,
            references: parent.references,
          }),
        );
      }
    } catch {
      /* recipient-side threading is cosmetic; never costs the send */
    }
  } catch (err) {
    threadingError = err;
  }

  // A rootmail beta address is a sending identity, not a mailbox: our domain's
  // MX is a human mail host with no such user, so a reply that reaches the From
  // hard-bounces (5.1.3) and the customer never learns it was sent. The product
  // promises those replies arrive in the Replies inbox. If no routable Reply-To
  // could be attached — capture not configured on this process, or opening the
  // thread failed — refuse loudly instead of sending a mail whose answer is lost.
  if (isPlatformBetaFrom(message.fromEmail) && (!replyTo || isPlatformBetaFrom(replyTo))) {
    const cause = threadingError
      ? "threading_failed"
      : betaReplyCaptureAvailable({ replyDomain })
        ? "no_reply_address"
        : "inbound_domain_unset";
    console.error(
      `[reply-capture] refusing beta send ${message.id}: ${cause}` +
        (threadingError instanceof Error ? ` (${threadingError.message})` : ""),
    );
    await db
      .update(messages)
      .set({ status: "failed", error: BETA_REPLY_CAPTURE_UNAVAILABLE, updatedAt: new Date() })
      .where(eq(messages.id, message.id));
    await audit(message, "failed", { metadata: { reason: "beta_reply_capture_unavailable", cause } });
    return;
  }

  // rootmail-hq's own system/invite/transactional mail. Only when
  // SES_PLATFORM_CONFIGURATION_SET is set: that set (unless a dedicated-IP set
  // was chosen above, which always wins) and ses:no-track on its links. Unset:
  // nothing here runs; it is tracked on the shared set like all other mail.
  // Customer mail is untouched either way.
  const platformSet = platformConfigurationSet();
  const platform = platformSet !== null && livePath && isPlatformMessage(message, await isInternalWorkspace(message.workspaceId));
  if (platform) configurationSet = configurationSet ?? platformSet;

  // The customer's own account when they have connected one, ours otherwise.
  // For a BYO-flagged org an unusable connection is a loud failure, never a
  // silent fallback onto our account (see resolveProviderForMessage).
  let resolved: ResolvedProvider;
  try {
    resolved = await resolveProviderForMessage(message);
  } catch (err) {
    if (!(err instanceof ByoProviderUnavailable)) throw err;
    await failByo(message, err.organizationId, byoFailureMessage(err.provider, err.reason), "byo_provider_unavailable");
    return;
  }
  const provider = resolved.provider;

  // Through a tenant's own provider, the From must be an identity THAT provider
  // verified. Rootmail's beta+ address never gets here: it leaves through ours.
  // A client's domain is that client's alone.
  let client: SubTenant | null = null;
  let sesTenant: string | null = null;
  if (resolved.byo) {
    if (message.subTenantId) {
      client = (await db.select().from(subTenants).where(eq(subTenants.id, message.subTenantId)).limit(1))[0] ?? null;
    }
    const belongsToAnotherClient = await isAnotherClientsDomain(resolved.byo.organizationId, message.fromEmail, message.subTenantId);
    const refusal = ownFromAllowed({
      fromEmail: message.fromEmail,
      verified: resolved.byo.sendingDomains,
      clientDomain: clientDomainIn({ accountKey: resolved.byo.accountKey }, client),
      belongsToAnotherClient,
    })
      ? null
      : belongsToAnotherClient
        ? byoFromIsAClients(message.fromEmail)
        : byoFromNotVerified(message.fromEmail, resolved.byo.sendingDomains);
    if (refusal) {
      await failByo(message, null, refusal, "byo_from_not_verified");
      return;
    }
    if (client) sesTenant = await clientTenant(resolved.byo, client, message.fromEmail);
  }
  try {
    // Inside the try: if an attachment can't be fetched, the send fails cleanly
    // (status "failed" + reason) instead of throwing past the catch and leaving
    // the message stuck on "sending" while BullMQ retries forever.
    const attachments = message.attachments?.length ? await loadAttachments(message.attachments) : undefined;
    const result = await provider.send({
      messageId: message.id,
      from: { email: message.fromEmail, name: message.fromName },
      to: message.toEmail,
      replyTo,
      subject: message.subject,
      html: platform ? addSesNoTrack(message.renderedHtml ?? "") : (message.renderedHtml ?? ""),
      text: message.renderedText ?? "",
      dkim,
      sandbox: message.sandbox,
      configurationSet,
      sesTenant,
      headers,
      attachments,
    });

    await db
      .update(messages)
      .set({
        status: "sent",
        provider: result.provider,
        providerMessageId: result.providerMessageId,
        error: null,
        updatedAt: new Date(),
      })
      .where(eq(messages.id, message.id));
    // A send that went through clears a stale error on the tenant's card.
    if (resolved.byo) {
      await db
        .update(orgSendingProviders)
        .set({ lastError: null, lastCheckedAt: new Date() })
        .where(and(eq(orgSendingProviders.organizationId, resolved.byo.organizationId), isNotNull(orgSendingProviders.lastError)));
    }
    // Record the test-alias → simulator mapping on the trail, so the audit shows
    // exactly where a test send actually went (never a hidden rewrite).
    await audit(message, "sent", {
      provider: result.provider,
      providerMessageId: result.providerMessageId,
      metadata: scenario
        ? {
            test_recipient: scenario.slug,
            delivered_to: scenario.simulator,
            expected_outcome: scenario.outcome,
          }
        : {},
    });

    // The mock provider has no async feedback, so simulate delivery inline.
    // Real providers (SES) report delivery/bounce/complaint asynchronously via
    // webhooks (Phase 1.5), so the message stays "sent" until one arrives.
    if (result.provider === "mock") {
      await db
        .update(messages)
        .set({ status: "delivered", updatedAt: new Date() })
        .where(eq(messages.id, message.id));
      await audit(message, "delivered", {
        provider: result.provider,
        providerMessageId: result.providerMessageId,
      });
    }
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    // Amazon stopped this one client, not the account. Say that, on the client
    // and on the message, and leave the account's own card alone.
    const pausedReason = resolved.byo && client && sesTenant ? await notePauseFromSend(resolved.byo, client, err) : null;
    if (pausedReason) {
      await failByo(message, null, pausedReason, "client_paused_at_amazon");
      return;
    }
    // A tenant's own provider refusing the send is shown in the product's words
    // on the message AND recorded on the connection so the settings card shows it.
    const errorMessage = resolved.byo ? byoFailureMessage(resolved.byo.providerName, raw) : raw;
    await db
      .update(messages)
      .set({ status: "failed", error: errorMessage, updatedAt: new Date() })
      .where(eq(messages.id, message.id));
    await audit(message, "failed", { metadata: { error: errorMessage } });
    if (resolved.byo) await recordConnectionError(resolved.byo.organizationId, raw);
    throw err; // surface to BullMQ for retry/backoff
  }
}

/** Record the last provider error on a BYO connection (shown on the sending-account card). */
async function recordConnectionError(organizationId: string, error: string): Promise<void> {
  await db
    .update(orgSendingProviders)
    .set({ lastError: error.slice(0, 500), lastCheckedAt: new Date(), updatedAt: new Date() })
    .where(eq(orgSendingProviders.organizationId, organizationId));
}

/** Fail a message for a BYO reason: clear status + reason, audited, not retried. */
async function failByo(
  message: Message,
  organizationId: string | null,
  error: string,
  reason: string,
): Promise<void> {
  await db
    .update(messages)
    .set({ status: "failed", error, updatedAt: new Date() })
    .where(eq(messages.id, message.id));
  await audit(message, "failed", { metadata: { reason, error } });
  if (organizationId) await recordConnectionError(organizationId, error);
}
