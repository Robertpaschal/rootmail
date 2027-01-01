import {
  Errors,
  enqueueSend,
  htmlToText,
  type MessageType,
  newId,
  type Priority,
  sha256Hex,
} from "@rootmail/core";
import { db, entitlementsFor, type Message, messages, type Organization, RECIPIENT_VERIFICATION_REQUIRED, sendsThrough, unverifiedSendRecipients, type Workspace } from "@rootmail/db";
import type { AuthContext } from "../context";
import { writeAudit } from "./audit";
import { assertWorkspaceCanSend, releaseSend, reserveOrRefuse } from "./limits";
import { findContact, isSuppressed } from "./queries";

/** Who's acting on a request — for audit actor attribution. */
export function authActor(auth: AuthContext): { actor: string; actorId: string | null } {
  if (auth.apiKey) return { actor: "api_key", actorId: auth.apiKey.id };
  if (auth.user) return { actor: "user", actorId: auth.user.id };
  return { actor: "system", actorId: null };
}

export interface DispatchInput {
  workspace: Workspace;
  subTenantId: string | null;
  org: Organization | null;
  mode: "live" | "test";
  type: MessageType;
  to: string;
  fromEmail: string;
  fromName?: string | null;
  replyTo?: string | null;
  subject: string;
  html: string;
  text?: string | null;
  templateId?: string | null;
  templateVersion?: number | null;
  priority?: Priority;
  tags?: string[];
  metadata?: Record<string, unknown>;
  idempotencyKey?: string | null;
  sendAt?: Date | null;
  sequenceId?: string | null;
  sequenceStep?: number | null;
  campaignId?: string | null;
  actor: { actor: string; actorId: string | null };
  ip?: string;
  userAgent?: string | null;
}

/**
 * Persist, meter, audit and enqueue an outbound message — the shared
 * mechanics behind a direct send and a thread reply. (The /v1/messages route
 * keeps its own idempotency handling; this path is for non-idempotent sends
 * like replies.)
 */
export async function dispatchMessage(
  input: DispatchInput,
): Promise<{ message: Message; suppressed: boolean }> {
  // The staff stop-switch, on the path every API send actually takes.
  //
  // It first went into `assertCanSend`, which turned out to be called by the
  // RETRY route and not by `POST /v1/messages` — so a suspended account kept
  // sending and only re-sends were refused. Putting it here, at the one function
  // all API sends funnel through, is what makes "suspended" mean suspended. The
  // worker's gate carries the same check for mail already queued.
  if (input.org?.sendingSuspended) {
    throw Errors.forbidden(
      input.org.sendingSuspendedReason?.trim()
        ? `Sending is suspended for this account: ${input.org.sendingSuspendedReason}`
        : "Sending is suspended for this account. Contact support to resolve it.",
    );
  }

  if (input.mode === "live") assertWorkspaceCanSend(input.workspace, input.subTenantId);

  // What a person typed in a reply is what goes out. Only a template is a template.
  const rendered = { subject: input.subject, html: input.html, text: input.text ?? htmlToText(input.html) };
  const contentHash = sha256Hex(rendered.html);
  const contact = await findContact(input.workspace.id, input.subTenantId, input.to);
  const suppressed = await isSuppressed(input.workspace.id, input.subTenantId, input.to, input.type);
  const id = newId("message");

  const counted = input.mode === "live" && !suppressed ? input.org : null;
  const through = counted ? await sendsThrough(counted.id, input.fromEmail, input.subTenantId) : "rootmail";
  if (counted && (await unverifiedSendRecipients(input.workspace.id, [input.to], through)).length) {
    throw Errors.badRequest(`${input.to} is not confirmed. ${RECIPIENT_VERIFICATION_REQUIRED}`);
  }
  if (counted) await reserveOrRefuse(counted, await entitlementsFor(counted), input.type, through);

  const [message] = await db
    .insert(messages)
    .values({
      id,
      workspaceId: input.workspace.id,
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
      renderedHtml: rendered.html,
      renderedText: rendered.text,
      contentHash,
      sendAt: input.sendAt ?? null,
      priority: input.priority ?? "normal",
      tags: input.tags ?? [],
      metadata: input.metadata ?? {},
      idempotencyKey: input.idempotencyKey ?? null,
      sequenceId: input.sequenceId ?? null,
      sequenceStep: input.sequenceStep ?? null,
      campaignId: input.campaignId ?? null,
      status: suppressed ? "suppressed" : "queued",
      sandbox: input.mode === "test",
    })
    .returning()
    .catch(async (err) => {
      if (counted) await releaseSend(counted, input.type, through);
      throw err;
    });

  await writeAudit(db, {
    workspaceId: input.workspace.id,
    subTenantId: input.subTenantId,
    messageId: id,
    event: "queued",
    actor: input.actor.actor,
    actorId: input.actor.actorId,
    ip: input.ip,
    userAgent: input.userAgent ?? null,
  });

  if (suppressed) {
    await writeAudit(db, {
      workspaceId: input.workspace.id,
      subTenantId: input.subTenantId,
      messageId: id,
      event: "suppressed",
      actor: "system",
      metadata: { reason: "recipient is on the suppression list" },
    });
    return { message, suppressed: true };
  }

  const delayMs = input.sendAt ? Math.max(0, input.sendAt.getTime() - Date.now()) : 0;
  await enqueueSend(
    { messageId: id, workspaceId: input.workspace.id },
    { priority: input.priority ?? "normal", delayMs },
  );
  return { message, suppressed: false };
}
