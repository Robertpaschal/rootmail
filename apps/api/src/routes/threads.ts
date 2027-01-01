import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { enqueueWebhookEvent, env, Errors, THREAD_STATUSES } from "@rootmail/core";
import {
  activeReplyDomain,
  appendInbound,
  appendOutbound,
  auditEntries,
  contacts,
  db,
  findThreadForReply,
  messages,
  organizations,
  resolveReplyTo,
  savedSenderName,
  subTenants,
  type Thread,
  threadMessages,
  threadReplyFrom,
  threads,
  defaultFromFor,
  sendsThrough,
} from "@rootmail/db";
import { assertCanSend } from "../lib/limits";
import { authActor, dispatchMessage } from "../lib/dispatch";
import { exitEnrollments } from "../lib/sequence-triggers";
import { pageFields, pageOf } from "../lib/paging";
import { requirePermission } from "../lib/permissions";
import { serializeThread, type ThreadMessageSource } from "../lib/serialize";
import { parse } from "../lib/validate";

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const listQuery = z.object({
  status: z.enum(THREAD_STATUSES).optional(),
  ...pageFields,
});

const replyBody = z
  .object({
    html: z.string().optional(),
    text: z.string().optional(),
  })
  .refine((b) => b.html?.trim() || b.text?.trim(), "Write something to send: pass html, text or both.");

const inboundBody = z.object({
  from: z.string().email(),
  to: z.string().email(),
  in_reply_to: z.string().min(1),
  subject: z.string().optional(),
  body_html: z.string().optional(),
  body_text: z.string().optional(),
});

const simulateBody = z.object({
  body_text: z.string().default("Thanks — can you tell me more?"),
});

function scopeOf(req: FastifyRequest): string | null {
  return req.auth.subTenant?.id ?? null;
}

async function getScopedThread(req: FastifyRequest, id: string): Promise<Thread> {
  const subTenantId = scopeOf(req);
  const [t] = await db
    .select()
    .from(threads)
    .where(
      and(
        eq(threads.id, id),
        eq(threads.workspaceId, req.auth.workspace.id),
        subTenantId ? eq(threads.subTenantId, subTenantId) : isNull(threads.subTenantId),
      ),
    )
    .limit(1);
  if (!t) throw Errors.notFound(`Thread ${id} not found`);
  return t;
}

/**
 * The From for a reply in a conversation we never sent into (no outbound entry
 * to copy the address from). The same default as any send that names no From
 * (messages.ts resolveFrom): a client domain's no-reply for a sub-tenant thread,
 * else the org's default verified sender, else the platform no-reply. Each of
 * those is covered by a verified sending identity. This used to be
 * no-reply@<slug>.rootmail.dev, which no SES identity of ours covers.
 */
export async function fallbackReplyFrom(thread: Pick<Thread, "subTenantId">, organizationId: string): Promise<string> {
  if (thread.subTenantId) {
    const [st] = await db.select({ domain: subTenants.sendingDomain }).from(subTenants).where(eq(subTenants.id, thread.subTenantId)).limit(1);
    if (st?.domain) return `no-reply@${st.domain}`;
  }
  const own = await defaultFromFor(organizationId);
  return own?.email ?? `no-reply@${env.ROOTMAIL_DOMAIN}`;
}

export async function threadRoutes(app: FastifyInstance): Promise<void> {
  // The Replies inbox is a platform baseline — every sender can see and answer
  // their replies, both wings, no plan gate ("never lose a reply"). Advanced reply
  // automation (drip auto-exit, webhook routing of received replies) rides on the
  // paid marketing tiers, but the inbox itself is always on.

  // --- List ---------------------------------------------------------------
  app.get("/v1/threads", async (req) => {
    const q = parse(listQuery, req.query);
    const subTenantId = scopeOf(req);
    const conditions = [eq(threads.workspaceId, req.auth.workspace.id)];
    conditions.push(subTenantId ? eq(threads.subTenantId, subTenantId) : isNull(threads.subTenantId));
    if (q.status) conditions.push(eq(threads.status, q.status));

    const { rows, ...page } = await pageOf(q, { at: threads.lastMessageAt, id: threads.id }, (p) =>
      db
        .select()
        .from(threads)
        .where(and(...conditions, p.after))
        .orderBy(...p.order)
        .limit(p.take),
    );

    // Enrich each conversation with the contact's name + a last-message preview so
    // the list reads like a messaging app (who + the gist), not a bare table.
    const emails = [...new Set(rows.map((t) => t.contactEmail))];
    const nameByEmail = new Map<string, string | null>();
    if (emails.length) {
      const cs = await db
        .select({ email: contacts.email, name: contacts.name })
        .from(contacts)
        .where(and(eq(contacts.workspaceId, req.auth.workspace.id), inArray(contacts.email, emails)));
      for (const c of cs) nameByEmail.set(c.email, c.name);
    }
    const tids = rows.map((t) => t.id);
    const previewByThread = new Map<string, string>();
    // Who ACTUALLY wrote the latest reply. Usually the contact, but a reply via
    // the thread's reply address can come from a colleague, an alias or a
    // forward — the inbox names that sender rather than assuming the contact.
    const lastReplyFromByThread = new Map<string, string>();
    if (tids.length) {
      const ms = await db
        .select({ threadId: threadMessages.threadId, bodyText: threadMessages.bodyText, bodyHtml: threadMessages.bodyHtml, direction: threadMessages.direction, fromEmail: threadMessages.fromEmail })
        .from(threadMessages)
        .where(inArray(threadMessages.threadId, tids))
        .orderBy(desc(threadMessages.createdAt));
      for (const m of ms) {
        if (m.direction === "inbound" && !lastReplyFromByThread.has(m.threadId)) lastReplyFromByThread.set(m.threadId, m.fromEmail);
        if (previewByThread.has(m.threadId)) continue;
        const text = (m.bodyText ?? m.bodyHtml?.replace(/<[^>]+>/g, " ") ?? "").replace(/\s+/g, " ").trim();
        previewByThread.set(m.threadId, text.slice(0, 140));
      }
    }
    return {
      object: "list",
      data: rows.map((t) =>
        serializeThread(t, undefined, {
          contactName: nameByEmail.get(t.contactEmail) ?? null,
          preview: previewByThread.get(t.id) ?? null,
          lastReplyFrom: lastReplyFromByThread.get(t.id) ?? null,
        }),
      ),
      ...page,
    };
  });

  // --- Retrieve (with messages) -------------------------------------------
  app.get("/v1/threads/:id", async (req) => {
    const { id } = req.params as { id: string };
    const thread = await getScopedThread(req, id);
    const msgs = await db
      .select()
      .from(threadMessages)
      .where(eq(threadMessages.threadId, thread.id))
      .orderBy(asc(threadMessages.createdAt));

    // Each outbound entry is a FULL email: join the message it created for its
    // source (Campaign / Sequence / plain send), subject, delivery status, sender
    // name, and attachments — and the audit trail for its open/click lifeline.
    const mids = msgs.map((m) => m.messageId).filter((x): x is string => !!x);
    const srcById = new Map<
      string,
      {
        type: string;
        campaignId: string | null;
        sequenceId: string | null;
        subject: string;
        status: string;
        fromName: string | null;
        attachments: { filename: string; size: number; content_type: string }[] | null;
      }
    >();
    const engagementById = new Map<string, { openedAt: Date | null; clickedAt: Date | null }>();
    if (mids.length) {
      const srcRows = await db
        .select({
          id: messages.id,
          type: messages.type,
          campaignId: messages.campaignId,
          sequenceId: messages.sequenceId,
          subject: messages.subject,
          status: messages.status,
          fromName: messages.fromName,
          attachments: messages.attachments,
        })
        .from(messages)
        .where(inArray(messages.id, mids));
      for (const s of srcRows) srcById.set(s.id, s);

      const eng = await db
        .select({
          messageId: auditEntries.messageId,
          openedAt: sql<Date | null>`min(${auditEntries.occurredAt}) filter (where ${auditEntries.event} = 'opened')`,
          clickedAt: sql<Date | null>`min(${auditEntries.occurredAt}) filter (where ${auditEntries.event} = 'clicked')`,
        })
        .from(auditEntries)
        .where(inArray(auditEntries.messageId, mids))
        .groupBy(auditEntries.messageId);
      for (const e of eng) {
        if (e.messageId) engagementById.set(e.messageId, { openedAt: e.openedAt, clickedAt: e.clickedAt });
      }
    }
    const source = (m: (typeof msgs)[number]): ThreadMessageSource => {
      if (m.direction === "inbound") return { kind: "reply", subject: null };
      const s = m.messageId ? srcById.get(m.messageId) : undefined;
      const e = m.messageId ? engagementById.get(m.messageId) : undefined;
      const kind: ThreadMessageSource["kind"] = s?.campaignId
        ? "campaign"
        : s?.sequenceId
          ? "sequence"
          : s?.type === "marketing" || s?.type === "sales" || s?.type === "transactional"
            ? s.type
            : "message";
      return {
        kind,
        subject: s?.subject ?? thread.subject,
        status: s?.status ?? null,
        fromName: s?.fromName ?? null,
        attachments: (s?.attachments ?? []).map((a) => ({ filename: a.filename, size: a.size, content_type: a.content_type })),
        openedAt: e?.openedAt ?? null,
        clickedAt: e?.clickedAt ?? null,
      };
    };

    const [c] = await db
      .select({ name: contacts.name })
      .from(contacts)
      .where(and(eq(contacts.workspaceId, thread.workspaceId), eq(contacts.email, thread.contactEmail)))
      .limit(1);

    return serializeThread(thread, msgs, { contactName: c?.name ?? null, source });
  });

  // --- Reply --------------------------------------------------------------
  // Sends the reply through the real pipeline (render → queue → provider) and
  // records it on the thread, linked to the message it created.
  app.post("/v1/threads/:id/reply", async (req) => {
    await requirePermission(req, "messages.send");
    const { id } = req.params as { id: string };
    const body = parse(replyBody, req.body);
    if (!body.html && !body.text) throw Errors.validation("Provide `html` or `text` to reply.");
    const thread = await getScopedThread(req, id);
    const fromEmail =
      (await threadReplyFrom(thread.id)) ?? (await fallbackReplyFrom(thread, req.auth.workspace.organizationId));

    // Replies count against the monthly quota like any other live send.
    const [org] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, req.auth.workspace.organizationId))
      .limit(1);
    if (req.auth.mode === "live" && org) {
      await assertCanSend(org, "transactional", await sendsThrough(org.id, fromEmail, thread.subTenantId));
    }

    const html = body.html ?? `<p>${escapeHtml(body.text ?? "").replace(/\n/g, "<br/>")}</p>`;
    const subject = /^re:/i.test(thread.subject) ? thread.subject : `Re: ${thread.subject}`;

    const { message } = await dispatchMessage({
      workspace: req.auth.workspace,
      subTenantId: thread.subTenantId,
      org: org ?? null,
      mode: req.auth.mode,
      type: "transactional",
      to: thread.contactEmail,
      fromEmail,
      fromName: await savedSenderName(req.auth.workspace.organizationId, fromEmail),
      // Keep the conversation captured: the recipient's next reply should route
      // back here too, honoring the org's reply mode (not silently to the sender).
      replyTo: resolveReplyTo({
        replyMode: org?.replyMode ?? null,
        conversationId: thread.id,
        fromEmail,
        replyDomain: org ? activeReplyDomain(org) : null,
      }),
      subject,
      html,
      text: body.text ?? null,
      actor: authActor(req.auth),
      ip: req.ip,
      userAgent: req.headers["user-agent"] ?? null,
    });

    await appendOutbound(thread, {
      fromEmail,
      toEmail: thread.contactEmail,
      bodyHtml: message.renderedHtml,
      bodyText: message.renderedText,
      messageId: message.id,
    });
    return serializeThread(await getScopedThread(req, id));
  });

  // --- Simulate an inbound reply (a SANDBOX demo tool) ---------------------
  app.post("/v1/threads/:id/simulate-reply", async (req) => {
    // Live inboxes hold only real email from real people — simulation is a
    // sandbox affordance, enforced here so no client (API/SDK/CLI/web) can
    // fabricate a "reply" into a live conversation.
    if (req.auth.mode === "live") {
      throw Errors.forbidden(
        "Simulated replies are a sandbox tool. Switch to your Sandbox workspace to demo the inbox — live conversations only ever contain real email.",
      );
    }
    const { id } = req.params as { id: string };
    const body = parse(simulateBody, req.body);
    const thread = await getScopedThread(req, id);
    const to = (await threadReplyFrom(thread.id)) ?? "inbox@rootmail.dev";

    await appendInbound(thread, {
      fromEmail: thread.contactEmail,
      toEmail: to,
      bodyText: body.body_text,
    });
    const msgs = await db
      .select()
      .from(threadMessages)
      .where(eq(threadMessages.threadId, thread.id))
      .orderBy(asc(threadMessages.createdAt));
    return serializeThread(await getScopedThread(req, id), msgs);
  });

  // --- Hand in a reply yourself (a SANDBOX tool) ----------------------------
  // Real replies arrive from the mail provider and are checked there. This takes
  // whatever it's given, so in a live workspace it would let anyone holding a key
  // put words in a customer's mouth.
  app.post("/v1/inbound", async (req) => {
    if (req.auth.mode === "live") {
      throw Errors.forbidden("Replies to live mail arrive on their own. Handing one in is for testing, with a rm_test_ key.");
    }
    const body = parse(inboundBody, req.body);
    const thread = await findThreadForReply(req.auth.workspace.id, body.in_reply_to);
    if (!thread) throw Errors.notFound(`No thread matches in_reply_to "${body.in_reply_to}"`);

    await appendInbound(thread, {
      fromEmail: body.from,
      toEmail: body.to,
      bodyHtml: body.body_html ?? null,
      bodyText: body.body_text ?? null,
    });
    void enqueueWebhookEvent({
      workspaceId: req.auth.workspace.id,
      subTenantId: thread.subTenantId,
      event: "message.received",
      data: { thread_id: thread.id, from: body.from, occurred_at: new Date().toISOString() },
    });
    // A reply exits the sender from any sequence configured to exit-on-reply.
    void exitEnrollments(req.auth.workspace.id, body.from, "replied");
    return { object: "thread", id: thread.id, status: "needs_reply" };
  });
}
