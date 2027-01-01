import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { Errors, newId, type SuppressionReason } from "@rootmail/core";
import { auditEntries, contacts, db, listContacts, lists, suppressions } from "@rootmail/db";
import { authActor } from "../lib/dispatch";
import { requirePermission } from "../lib/permissions";
import { parse } from "../lib/validate";

// Migration on-ramps: bulk-import a suppression list or contacts from a previous
// provider's export (SendGrid / Postmark / Mailgun). The dashboard maps each
// provider's CSV columns to these normalized entries. Imports are plain upserts —
// they deliberately do NOT fire contact_created/tagged sequence triggers, so you
// can't accidentally blast a welcome series at thousands of migrated contacts.

const MAX = 25_000;
const emailSchema = z.string().email();

/** Map a provider's freeform reason/type/status column to our enum. */
function normalizeReason(raw?: string): SuppressionReason {
  const r = (raw ?? "").toLowerCase();
  if (r.includes("bounce") || r.includes("invalid") || r.includes("block")) return "bounce";
  if (r.includes("spam") || r.includes("complain") || r.includes("abuse")) return "complaint";
  if (r.includes("unsub")) return "unsubscribe";
  return "manual";
}

/**
 * What a contact row's status means. Opted-out words become the reason they may
 * not be emailed; a word we don't know is never read as permission.
 */
const ACTIVE = new Set(["", "active", "subscribed", "confirmed", "opted in", "opted_in", "true", "yes", "1"]);
const OPTED_OUT = new Set(["opted out", "opted_out", "false", "no", "0", "removed", "suppressed"]);
function readStatus(raw?: string | null): "active" | SuppressionReason | null {
  const s = (raw ?? "").trim().toLowerCase();
  if (ACTIVE.has(s)) return "active";
  if (OPTED_OUT.has(s)) return "unsubscribe";
  const reason = s === "cleaned" ? "bounce" : normalizeReason(s);
  return reason === "manual" ? null : reason;
}
const STATUS_FOR = { unsubscribe: "unsubscribed", bounce: "bounced", complaint: "complained", manual: "unsubscribed" } as const;

/** A statement takes 65,535 values, so a full import goes in as several. */
function* chunks<T>(rows: T[], size = 2_000) {
  for (let i = 0; i < rows.length; i += size) yield rows.slice(i, i + size);
}
async function addSuppressions(rows: (typeof suppressions.$inferInsert)[]): Promise<number> {
  let added = 0;
  for (const part of chunks(rows)) {
    added += (await db.insert(suppressions).values(part).onConflictDoNothing().returning({ id: suppressions.id })).length;
  }
  return added;
}

const suppressionBody = z.object({
  source: z.string().max(64).optional(),
  entries: z.array(z.object({ email: z.string(), reason: z.string().optional() })).min(1).max(MAX),
});

const contactsBody = z.object({
  list_id: z.string().optional(),
  /**
   * The importer's affirmation that everyone on this list gave them permission.
   *
   * Required, and deliberately un-defaulted: an uploaded list is the one place a
   * platform like ours can take on someone else's consent problem, and the only
   * honest control is to make the person doing it say so, on the record, every
   * time. `z.literal(true)` means omitting it is a validation error rather than
   * a quiet false.
   *
   * It is recorded on the import so the affirmation is auditable afterwards —
   * an affirmation nobody can look up later is not a control.
   */
  permission_confirmed: z.literal(true, {
    error:
      "Set permission_confirmed to true to confirm every address on this list gave you permission to email them. We can't accept purchased, rented or scraped lists.",
  }),
  entries: z
    .array(
      z.object({
        email: z.string(),
        name: z.string().nullish(),
        first_name: z.string().nullish(),
        last_name: z.string().nullish(),
        tags: z.array(z.string()).nullish(),
        /** Your own fields, for {{placeholders}} and rule audiences. */
        metadata: z.record(z.string(), z.unknown()).nullish(),
        /** As your last provider wrote it. Anyone who left goes on the do-not-send list instead. */
        status: z.union([z.string(), z.boolean()]).nullish(),
      }),
    )
    .min(1)
    .max(MAX),
});

export async function importRoutes(app: FastifyInstance): Promise<void> {
  // --- Suppression list import -------------------------------------------
  app.post("/v1/imports/suppressions", async (req) => {
    await requirePermission(req, "content.manage");
    const body = parse(suppressionBody, req.body);
    const subTenantId = req.auth.subTenant?.id ?? null;

    const seen = new Set<string>();
    let invalid = 0;
    const rows: (typeof suppressions.$inferInsert)[] = [];
    for (const e of body.entries) {
      const email = e.email.trim().toLowerCase();
      if (!emailSchema.safeParse(email).success) {
        invalid++;
        continue;
      }
      if (seen.has(email)) continue;
      seen.add(email);
      rows.push({
        id: newId("suppression"),
        workspaceId: req.auth.workspace.id,
        subTenantId,
        email,
        reason: normalizeReason(e.reason),
        source: body.source ?? "import",
      });
    }
    // onConflictDoNothing → returning tells us how many were actually new.
    const imported = await addSuppressions(rows);
    return {
      object: "import_result",
      kind: "suppressions",
      total: body.entries.length,
      imported,
      duplicates: rows.length - imported,
      invalid,
    };
  });

  // --- Contacts import ----------------------------------------------------
  app.post("/v1/imports/contacts", async (req) => {
    await requirePermission(req, "content.manage");
    const body = parse(contactsBody, req.body);
    const subTenantId = req.auth.subTenant?.id ?? null;

    let listId: string | null = null;
    if (body.list_id) {
      const [l] = await db
        .select()
        .from(lists)
        .where(and(eq(lists.id, body.list_id), eq(lists.workspaceId, req.auth.workspace.id)))
        .limit(1);
      if (!l) throw Errors.notFound(`List ${body.list_id} not found`);
      listId = l.id;
    }

    // Normalize + dedupe valid entries. Somebody listed twice who left once has left.
    type Row = { name: string | null; tags: string[]; metadata: Record<string, unknown> };
    const byEmail = new Map<string, Row>();
    const gone = new Map<string, SuppressionReason>();
    let invalid = 0;
    let skipped = 0;
    for (const e of body.entries) {
      const email = e.email.trim().toLowerCase();
      if (!emailSchema.safeParse(email).success) {
        invalid++;
        continue;
      }
      const status = readStatus(e.status == null ? null : String(e.status));
      if (status === null) {
        skipped++;
        continue;
      }
      if (status !== "active") {
        gone.set(email, status);
        continue;
      }
      if (byEmail.has(email)) continue;
      const [first, last] = [e.first_name?.trim(), e.last_name?.trim()];
      byEmail.set(email, {
        name: e.name?.trim() || [first, last].filter(Boolean).join(" ") || null,
        tags: [...new Set((e.tags ?? []).map((t) => t.trim()).filter(Boolean))],
        metadata: { ...e.metadata, ...(first ? { first_name: first } : {}), ...(last ? { last_name: last } : {}) },
      });
    }
    for (const email of gone.keys()) byEmail.delete(email);

    const scope = and(
      eq(contacts.workspaceId, req.auth.workspace.id),
      subTenantId ? eq(contacts.subTenantId, subTenantId) : isNull(contacts.subTenantId),
    );
    await addSuppressions(
      [...gone].map(([email, reason]) => ({
        id: newId("suppression"), workspaceId: req.auth.workspace.id, subTenantId, email, reason, source: "import",
      })),
    );
    for (const reason of new Set(gone.values())) {
      const emails = [...gone].filter(([, r]) => r === reason).map(([email]) => email);
      await db.update(contacts).set({ status: STATUS_FOR[reason], updatedAt: new Date() }).where(and(scope, eq(contacts.status, "active"), inArray(contacts.email, emails)));
    }

    // Which already exist (scoped to this workspace + sub-tenant)?
    const emails = [...byEmail.keys()];
    const existing = emails.length
      ? await db.select({ id: contacts.id, email: contacts.email }).from(contacts).where(and(scope, inArray(contacts.email, emails)))
      : [];
    const existingByEmail = new Map(existing.map((c) => [c.email, c.id]));

    // People we already hold get the new tags and fields; their name stays unless it was empty.
    const changes = existing
      .map((c) => ({ id: c.id, ...byEmail.get(c.email)! }))
      .filter((c) => c.name || c.tags.length > 0 || Object.keys(c.metadata).length > 0);
    for (const part of chunks(changes)) {
      await db.execute(sql`
        update ${contacts} as c set
          name = coalesce(nullif(c.name, ''), v.name),
          metadata = c.metadata || v.metadata,
          tags = (select coalesce(jsonb_agg(distinct t), '[]'::jsonb) from jsonb_array_elements(c.tags || v.tags) as t),
          updated_at = now()
        from jsonb_to_recordset(${JSON.stringify(part)}::text::jsonb) as v(id text, name text, tags jsonb, metadata jsonb)
        where c.id = v.id`);
    }

    // Insert the new ones in bulk. Someone already on the do-not-send list comes in
    // as unsubscribed, so the audience never shows them as somebody it can reach.
    const blocked = new Set(
      emails.length
        ? (
            await db
              .select({ email: suppressions.email })
              .from(suppressions)
              .where(
                and(
                  eq(suppressions.workspaceId, req.auth.workspace.id),
                  subTenantId ? or(isNull(suppressions.subTenantId), eq(suppressions.subTenantId, subTenantId)) : isNull(suppressions.subTenantId),
                  inArray(suppressions.email, emails),
                ),
              )
          ).map((r) => r.email)
        : [],
    );
    const toInsert = emails
      .filter((e) => !existingByEmail.has(e))
      .map((email) => ({
        id: newId("contact"),
        workspaceId: req.auth.workspace.id,
        subTenantId,
        email,
        ...byEmail.get(email)!,
        status: blocked.has(email) ? ("unsubscribed" as const) : ("active" as const),
      }));
    for (const part of chunks(toInsert)) await db.insert(contacts).values(part);

    // Optionally add everyone (new and existing) to the target list. Nobody is
    // refused for the size of the account; new campaigns wait instead.
    let addedToList = 0;
    if (listId) {
      const memberships = [...existingByEmail.values(), ...toInsert.map((c) => c.id)].map((contactId) => ({
        id: newId("listContact"), listId: listId as string, contactId,
      }));
      for (const part of chunks(memberships)) {
        addedToList += (await db.insert(listContacts).values(part).onConflictDoNothing().returning({ id: listContacts.id })).length;
      }
    }

    // The affirmation, on the record. An import is the one moment we take on
    // someone else's consent problem, so who said what, and when, has to survive
    // the request — including when the list later turns out to be bad.
    await db.insert(auditEntries).values({
      id: newId("audit"),
      workspaceId: req.auth.workspace.id,
      subTenantId,
      messageId: null,
      event: "contacts_imported",
      actor: authActor(req.auth).actor,
      actorId: authActor(req.auth).actorId,
      metadata: {
        permission_confirmed: true,
        total: body.entries.length,
        imported: toInsert.length,
        suppressed: gone.size,
        list_id: listId,
        ip: req.ip,
      },
    });

    return {
      object: "import_result",
      kind: "contacts",
      permission_confirmed: true,
      total: body.entries.length,
      imported: toInsert.length,
      existing: existingByEmail.size,
      updated: changes.length,
      // Marked as unsubscribed, bounced or complained: on the do-not-send list, not in the audience.
      suppressed: gone.size,
      // A status we couldn't read. Never guessed to be permission.
      skipped,
      invalid,
      list_id: listId,
      added_to_list: addedToList,
    };
  });
}
