import { and, eq, isNull, sql } from "drizzle-orm";
import {
  appendBrandingFooter,
  appendComplianceFooter,
  type AuditEvent,
  enqueueSend,
  enqueueWebhookEvent,
  env,
  type MessageType,
  newId,
  render,
  sha256Hex,
  unsubscribeUrl,
  viewInBrowserUrl,
  WEBHOOK_EVENTS,
} from "@rootmail/core";
import { activeReplyDomain, auditEntries, contacts, db, entitlementsFor, isSuppressed, messages, meterFor, openConversationForSend, organizations, recordSends, resolveReplyTo, sameAddress, sendsThrough, suppressions } from "@rootmail/db";

// Shared send primitive for worker-driven automation (sequences + campaigns).
// Mirrors the API's dispatchMessage (apps/api/src/lib/dispatch.ts) but lives in
// the worker because apps can't import each other's internals — render, meter,
// audit (+ webhook), suppress-check, enqueue. (Future cleanup: a shared
// @rootmail/messaging package would unify the two.)

export interface AutomationSendInput {
  workspaceId: string;
  subTenantId: string | null;
  organizationId: string | null;
  mode: "live" | "test";
  type: MessageType;
  to: string;
  fromEmail: string;
  fromName?: string | null;
  replyTo?: string | null;
  subject: string;
  html: string;
  text?: string | null;
  variables?: Record<string, unknown>;
  templateId?: string | null;
  templateVersion?: number | null;
  sequenceId?: string | null;
  sequenceStep?: number | null;
  campaignId?: string | null;
  /** Already counted with the rest of its campaign, so this must not count it again. */
  counted?: boolean;
}

async function emitAudit(
  messageId: string,
  workspaceId: string,
  subTenantId: string | null,
  event: AuditEvent,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  await db.insert(auditEntries).values({
    id: newId("audit"),
    workspaceId,
    subTenantId,
    messageId,
    event,
    actor: "system",
    metadata,
  });
  const evt = `message.${event}`;
  if ((WEBHOOK_EVENTS as readonly string[]).includes(evt)) {
    void enqueueWebhookEvent({
      workspaceId,
      subTenantId,
      event: evt,
      data: { id: messageId, event: evt, occurred_at: new Date().toISOString() },
    });
  }
}

function currentPeriod(d = new Date()): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export async function automationSend(
  input: AutomationSendInput,
): Promise<{ messageId: string; suppressed: boolean }> {
  // The message id is minted up here rather than at insert time because the
  // {{view_in_browser_url}} link has to name this message, and it has to be in
  // the variables BEFORE render() runs. newId is pure, so moving it earlier is
  // free; the insert below uses the same value.
  const id = newId("message");
  const variables = {
    ...(input.variables ?? {}),
    unsubscribe_url: unsubscribeUrl({ w: input.workspaceId, e: input.to, s: input.subTenantId }),
    view_in_browser_url: viewInBrowserUrl(id),
  };
  let rendered = render({
    subject: input.subject,
    html: input.html,
    text: input.text ?? null,
    variables,
  });
  // CAN-SPAM: campaigns/sequences are commercial mail — append the sender's
  // postal address + unsubscribe BEFORE hashing (so Layer-3 proof matches the
  // sent email). Transactional automation, if any, is exempt.
  // One account lookup drives both footers and the reply address.
  const [org] = input.organizationId
    ? await db.select().from(organizations).where(eq(organizations.id, input.organizationId)).limit(1)
    : [];
  const postalAddress = org?.postalAddress ?? null;
  const orgReplyMode = org?.replyMode ?? null;
  const orgReplyDomain = org ? activeReplyDomain(org) : null;
  if (input.type === "marketing" || input.type === "sales") {
    // Same rule as the single-send route, enforced here too because campaigns and
    // sequences reach this path without passing through it. Failing the send is
    // deliberately preferred to sending commercial mail with no postal address:
    // one is a visible error the operator fixes in a minute, the other is a
    // silent legal violation carried by every message in the campaign.
    if (!postalAddress?.trim()) {
      throw new Error(
        "No postal address is set. Marketing email must carry one by law. Set it under Settings → Sending.",
      );
    }
    rendered = {
      ...rendered,
      ...appendComplianceFooter(rendered, {
        postalAddress,
        unsubscribeUrl: variables.unsubscribe_url,
      }),
    };
  }
  // Free live mail carries "Sent with rootmail". Never on our own mail: that
  // would be an ad on our own letterhead, and the entitlements say so.
  if (input.mode === "live" && org && (await entitlementsFor(org)).footer) {
    rendered = { ...rendered, ...appendBrandingFooter(rendered, { url: env.MARKETING_URL }) };
  }
  const contentHash = sha256Hex(rendered.html);

  const suppRows = await db
    .select({ subTenantId: suppressions.subTenantId, reason: suppressions.reason })
    .from(suppressions)
    .where(and(eq(suppressions.workspaceId, input.workspaceId), sameAddress(suppressions.email, input.to)));
  const suppressed = isSuppressed(suppRows, { type: input.type, subTenantId: input.subTenantId });

  const [contact] = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(
      and(
        eq(contacts.workspaceId, input.workspaceId),
        input.subTenantId ? eq(contacts.subTenantId, input.subTenantId) : isNull(contacts.subTenantId),
        sameAddress(contacts.email, input.to),
      ),
    )
    .limit(1);

  await db.insert(messages).values({
    id,
    workspaceId: input.workspaceId,
    subTenantId: input.subTenantId,
    type: input.type,
    toEmail: input.to,
    toContactId: contact?.id ?? null,
    fromEmail: input.fromEmail,
    fromName: input.fromName ?? null,
    replyTo: input.replyTo ?? null,
    subject: rendered.subject,
    templateId: input.templateId ?? null,
    templateVersion: input.templateVersion ?? null,
    variables,
    renderedHtml: rendered.html,
    renderedText: rendered.text,
    contentHash,
    sequenceId: input.sequenceId ?? null,
    sequenceStep: input.sequenceStep ?? null,
    campaignId: input.campaignId ?? null,
    status: suppressed ? "suppressed" : "queued",
    sandbox: input.mode === "test",
  });

  // Roll this send into the recipient's conversation (Layer 2) and stamp the
  // Reply-To per the org's reply mode — capture into the Replies inbox by default
  // so campaign/sequence replies are threaded too, the sender's own mailbox if
  // they chose that. Best-effort: threading never fails the send. (Skip suppressed
  // — they were never really sent.)
  if (!suppressed) {
    try {
      const thread = await openConversationForSend({
        workspaceId: input.workspaceId,
        subTenantId: input.subTenantId,
        contactEmail: input.to,
        subject: rendered.subject,
        fromEmail: input.fromEmail,
        messageId: id,
        bodyHtml: rendered.html,
        bodyText: rendered.text,
      });
      const replyTo = resolveReplyTo({
        replyMode: orgReplyMode,
        conversationId: thread.id,
        fromEmail: input.fromEmail,
        explicit: input.replyTo ?? null,
        replyDomain: orgReplyDomain,
      });
      if (replyTo) await db.update(messages).set({ replyTo, updatedAt: new Date() }).where(eq(messages.id, id));
    } catch {
      /* threading is non-critical to the send */
    }
  }

  // Room was checked for the whole campaign, or for this step, before we got
  // here, so this only counts. Suppressed mail isn't sent and isn't counted.
  if (input.mode === "live" && input.organizationId && !suppressed && !input.counted) {
    await recordSends(input.organizationId, meterFor(input.type), 1, await sendsThrough(input.organizationId, input.fromEmail, input.subTenantId));
  }

  await emitAudit(id, input.workspaceId, input.subTenantId, "queued");
  if (suppressed) {
    await emitAudit(id, input.workspaceId, input.subTenantId, "suppressed", {
      reason: "recipient is on the suppression list",
    });
    return { messageId: id, suppressed: true };
  }

  await enqueueSend({ messageId: id, workspaceId: input.workspaceId });
  return { messageId: id, suppressed: false };
}
