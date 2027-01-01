"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { SEND_HALT_REASON } from "@/lib/home";
import { operatorReason } from "@/lib/provider-copy";
import { ApiError, ConnectionError, api, type SendBody, type SimulatableEvent } from "@/lib/rootmail";
import type { AuditEntry, Message } from "@/lib/types";

export interface SendState {
  error?: string;
}

export type MessageSnapshot = { message: Message; trail: AuditEntry[] } | { error: string };

/** Re-fetch a message + its trail — polled client-side so the send status
 * advances on its own (no manual refresh). */
export async function refreshMessage(id: string): Promise<MessageSnapshot> {
  try {
    const [message, audit] = await Promise.all([api.getMessage(id), api.getAudit(id)]);
    return { message, trail: audit.trail };
  } catch (err) {
    if (err instanceof ApiError || err instanceof ConnectionError) return { error: err.message };
    return { error: "Couldn't refresh the status." };
  }
}

/**
 * Re-send a message that failed, then return the fresh snapshot.
 *
 * The API decides whether it MAY be retried — it refuses anything the provider
 * already accepted (a second copy in someone's inbox has no undo) and anything
 * the recipient decided. So the error here is worth showing verbatim: it is the
 * reason, not a generic failure.
 */
export async function retryMessage(id: string): Promise<MessageSnapshot> {
  try {
    await api.retryMessage(id);
  } catch (err) {
    if (err instanceof ApiError || err instanceof ConnectionError) return { error: err.message };
    return { error: "Couldn't retry this message." };
  }
  return refreshMessage(id);
}

/** Sandbox only: record a simulated provider event, then return the fresh snapshot. */
export async function simulateEvent(id: string, event: SimulatableEvent): Promise<MessageSnapshot> {
  try {
    await api.recordEvent(id, { event });
  } catch {
    // best-effort — the refresh below reflects whatever actually changed
  }
  return refreshMessage(id);
}

async function haltUnlessSendable(): Promise<string | null> {

  try {
    const snd = await api.listSenders();
    if (snd.data.some((s) => s.status === "verified")) return null;
  } catch {
    /* cannot tell — do not send */
  }
  return SEND_HALT_REASON;
}

export async function sendMessage(
  _prev: SendState | null,
  formData: FormData,
): Promise<SendState> {
  const to = String(formData.get("to") ?? "").trim();
  const type = String(formData.get("type") ?? "transactional");
  const priority = String(formData.get("priority") ?? "normal");
  const subject = String(formData.get("subject") ?? "").trim();
  const html = String(formData.get("html") ?? "").trim();
  const template = String(formData.get("template") ?? "").trim();
  const subTenantId = String(formData.get("sub_tenant_id") ?? "").trim();
  const fromEmail = String(formData.get("from_email") ?? "").trim();
  const idempotencyKey = String(formData.get("idempotency_key") ?? "").trim();
  const variablesRaw = String(formData.get("variables") ?? "").trim();
  const attachmentsRaw = String(formData.get("attachments") ?? "").trim();
  const sendAt = String(formData.get("send_at") ?? "").trim();

  if (!to) return { error: "A recipient email is required." };
  if (!template && (!subject || !html)) {
    return { error: "Write a subject and a message first, or pick a template." };
  }

  let variables: Record<string, unknown> | undefined;
  if (variablesRaw) {
    try {
      const parsed: unknown = JSON.parse(variablesRaw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { error: "Those values couldn't be read. Go back a step and try again." };
      }
      variables = parsed as Record<string, unknown>;
    } catch {
      return { error: "Those values couldn't be read. Go back a step and try again." };
    }
  }

  const body: SendBody = {
    to,
    type: type as SendBody["type"],
    priority: priority as SendBody["priority"],
  };
  if (template) body.template = template;
  if (subject) body.subject = subject;
  if (html) body.html = html;
  if (subTenantId) body.sub_tenant_id = subTenantId;
  if (fromEmail) body.from = fromEmail;
  if (idempotencyKey) body.idempotency_key = idempotencyKey;
  if (variables) body.variables = variables;
  if (sendAt) {
    if (!(Date.parse(sendAt) > Date.now())) return { error: "That time has passed. Pick a later one, or send it now." };
    body.send_at = sendAt;
  }

  if (attachmentsRaw) {
    try {
      const ids = JSON.parse(attachmentsRaw);
      if (Array.isArray(ids) && ids.every((x) => typeof x === "string") && ids.length) {
        body.attachments = ids.map((id: string) => ({ id }));
      }
    } catch {
      /* no attachments */
    }
  }

  // A client domain is checked where it is used; everything else needs an address of its own.
  const halted = subTenantId ? null : await haltUnlessSendable();
  if (halted) return { error: halted };

  let id: string;
  try {
    const msg = await api.send(body);
    id = msg.id;
  } catch (err) {
    if (err instanceof ConnectionError || err instanceof ApiError) return { error: operatorReason(err.message) ?? err.message };
    return { error: "That didn't send. Your email is still here; try again." };
  }

  revalidatePath("/messages");
  revalidatePath("/");
  redirect(`/messages/${id}`);
}

/** Fetch a signed Layer-3 proof bundle for download. */
export async function getProofAction(
  id: string,
): Promise<{ proof?: string; error?: string }> {
  try {
    const p = await api.getProof(id);
    return { proof: JSON.stringify(p, null, 2) };
  } catch (err) {
    if (err instanceof ApiError || err instanceof ConnectionError) return { error: err.message };
    return { error: "The proof couldn't be made just now. Try again." };
  }
}

/** Upload a file to attach to a compose, returning its asset reference. */
export async function uploadAttachmentAction(
  formData: FormData,
): Promise<{ id?: string; filename?: string; size?: number; content_type?: string; error?: string }> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "No file selected." };
  try {
    const a = await api.uploadAsset(file);
    return { id: a.id, filename: a.filename, size: a.size, content_type: a.content_type };
  } catch (err) {
    if (err instanceof ApiError || err instanceof ConnectionError) return { error: err.message };
    return { error: "Upload failed." };
  }
}


/**
 * Send the composer's current draft as a TEST — a real send on the real path,
 * to either the user's own address or a reserved outcome-forcing address.
 * Deliberately reuses the same send endpoint: a test that took a special code
 * path wouldn't prove anything about the real one.
 */
export async function sendTestMessage(input: {
  to: string;
  subject: string;
  html: string;
  template?: string;
  from_email?: string;
}): Promise<string | null> {
  if (!input.subject && !input.template) return "Add a subject (or pick a template) first.";
  if (!input.html && !input.template) return "Write something in the body first.";
  const halted = await haltUnlessSendable();
  if (halted) return halted;
  try {
    await api.send({
      to: input.to,
      type: "transactional", // a one-to-one test IS transactional, by definition
      subject: input.subject || undefined,
      html: input.html || undefined,
      template: input.template || undefined,
      from: input.from_email || undefined,
      tags: ["test"],
    });
    revalidatePath("/messages");
    return null;
  } catch (err) {
    if (err instanceof ApiError || err instanceof ConnectionError) return operatorReason(err.message) ?? err.message;
    return "Couldn't send the test. Please try again.";
  }
}

/**
 * Who is this going to, really?
 *
 * Before showing a "this is what they'll receive" preview we look the address up
 * in the audience, so the preview is rendered with THEIR name and custom fields
 * — the same values the send path will substitute. An unknown address still
 * previews; it just fills in less.
 */
export async function lookupRecipient(
  email: string,
): Promise<{ email: string; name: string | null; extra: Record<string, unknown>; real: boolean }> {
  const clean = email.trim().toLowerCase();
  if (!clean) return { email: "", name: null, extra: {}, real: false };
  try {
    const r = await api.browseContacts({ q: clean, limit: 5 });
    const hit = r.data.find((c) => c.email.toLowerCase() === clean);
    if (hit) return { email: hit.email, name: hit.name, extra: hit.metadata, real: true };
  } catch {
    /* previewing must never depend on the audience being reachable */
  }
  return { email: clean, name: null, extra: {}, real: false };
}
