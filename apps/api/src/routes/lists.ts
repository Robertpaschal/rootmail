import { and, eq, gte, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { CONTACT_STAGES, env, Errors, newId } from "@rootmail/core";
import { audienceSize, contactEvents, contacts, db, describeSegment, isSegment, type List, listContacts, lists, segmentWhere, validateSegmentFilter, WAITING_BECAUSE, waitingSignups } from "@rootmail/db";
import { pageFields, pageOf, pageQuery } from "../lib/paging";
import { requirePermission } from "../lib/permissions";
import { findContact } from "../lib/queries";
import { serializeContact } from "../lib/serialize";
import { parse } from "../lib/validate";

// Lists are on every plan.

function scopeOf(req: FastifyRequest): string | null {
  return req.auth.subTenant?.id ?? null;
}

function serialize(l: List, contactCount: number) {
  return {
    object: "contact_list",
    id: l.id,
    name: l.name,
    description: l.description,
    contacts: contactCount,
    // Public signup (audience growth): the hosted page + embed form settings.
    signup_enabled: l.signupEnabled,
    double_opt_in: l.doubleOptIn,
    signup_tag: l.signupTag,
    signup_redirect_url: l.signupRedirectUrl,
    // A rule-based audience: `filter` is how it decides who is in it, and
    // `describes` is that rule as a sentence so a UI never has to re-derive it.
    filter: l.filter ?? null,
    describes: l.filter ? describeSegment(l.filter as never) : null,
    created_at: l.createdAt.toISOString(),
  };
}

async function getScoped(req: FastifyRequest, id: string): Promise<List> {
  const subTenantId = scopeOf(req);
  const [l] = await db
    .select()
    .from(lists)
    .where(
      and(
        eq(lists.id, id),
        eq(lists.workspaceId, req.auth.workspace.id),
        subTenantId ? eq(lists.subTenantId, subTenantId) : isNull(lists.subTenantId),
      ),
    )
    .limit(1);
  if (!l) throw Errors.notFound(`List ${id} not found`);
  return l;
}

/**
 * How many people this audience reaches — membership OR rule.
 *
 * Takes the ROW, not an id: counting a rule audience by joining membership
 * returns zero, and "0 contacts" on an audience that in fact holds hundreds is
 * the kind of quiet wrongness that makes someone abandon a working feature.
 */
async function countOf(l: List): Promise<number> {
  return audienceSize({
    id: l.id,
    workspaceId: l.workspaceId,
    subTenantId: l.subTenantId,
    filter: l.filter,
  });
}

/** Who is in this audience: the people added to it, or everyone its rule matches. */
function membersOf(l: List): SQL {
  return isSegment(l)
    ? segmentWhere(l.filter as never, l.workspaceId, l.subTenantId)
    : inArray(contacts.id, db.select({ id: listContacts.contactId }).from(listContacts).where(eq(listContacts.listId, l.id)));
}

export async function listRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/lists", async (req) => {
    const q = parse(pageQuery, req.query);
    const subTenantId = scopeOf(req);
    const { rows, ...page } = await pageOf(q, { at: lists.createdAt, id: lists.id }, (p) =>
      db
        .select({ list: lists, count: sql<number>`count(${listContacts.id})::int` })
        .from(lists)
        .leftJoin(listContacts, eq(listContacts.listId, lists.id))
        .where(
          and(
            eq(lists.workspaceId, req.auth.workspace.id),
            subTenantId ? eq(lists.subTenantId, subTenantId) : isNull(lists.subTenantId),
            p.after,
          ),
        )
        .groupBy(lists.id)
        .orderBy(...p.order)
        .limit(p.take),
      (r) => r.list.id,
    );
    // The join gives 0 for a rule-based audience (it has no membership rows),
    // so those are counted by their rule instead. Only the rule ones cost an
    // extra query — an ordinary audience keeps the single grouped count.
    return {
      object: "list",
      data: await Promise.all(
        rows.map(async (r) => serialize(r.list, r.list.filter ? await countOf(r.list) : r.count)),
      ),
      ...page,
    };
  });

  /**
   * How many contacts a rule WOULD reach, without saving it.
   *
   * A rule you cannot see the result of is a rule you cannot trust. This is
   * also the guard against the silent-zero trap: a rule matching nobody looks
   * exactly like a rule that works, right up until the campaign goes out to an
   * empty audience. Reading only — it never writes an audience.
   */
  app.post("/v1/lists/preview-segment", async (req) => {
    await requirePermission(req, "read");
    const body = parse(z.object({ filter: z.record(z.string(), z.unknown()) }), req.body);
    let filter;
    try {
      filter = validateSegmentFilter(body.filter);
    } catch (err) {
      throw Errors.badRequest(err instanceof Error ? err.message : "Invalid audience rule.");
    }
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(contacts)
      .where(segmentWhere(filter, req.auth.workspace.id, scopeOf(req)));
    return { object: "segment_preview", size: row?.n ?? 0, describes: describeSegment(filter) };
  });

  app.post("/v1/lists", async (req, reply) => {
    await requirePermission(req, "content.manage");
    const body = parse(
      z.object({
        name: z.string().min(1).max(120),
        description: z.string().max(500).optional(),
        // Seed the new audience with everyone carrying this tag (a "subset").
        from_tag: z.string().min(1).max(80).optional(),
        // A live rule instead of a membership. Validated below before it is
        // stored, so a bad rule fails here rather than at send time.
        filter: z.record(z.string(), z.unknown()).optional(),
      }),
      req.body,
    );
    // Compile the rule NOW. A rule that only fails at send time fails against a
    // real campaign, in front of a real audience.
    if (body.filter) {
      try {
        validateSegmentFilter(body.filter);
      } catch (err) {
        throw Errors.badRequest(err instanceof Error ? err.message : "Invalid audience rule.");
      }
    }
    const [row] = await db
      .insert(lists)
      .values({
        id: newId("list"),
        workspaceId: req.auth.workspace.id,
        subTenantId: scopeOf(req),
        name: body.name,
        description: body.description ?? null,
        filter: body.filter ?? null,
      })
      .returning();

    let seeded = 0;
    if (body.from_tag) {
      const subTenantId = scopeOf(req);
      const members = await db
        .select({ id: contacts.id })
        .from(contacts)
        .where(
          and(
            eq(contacts.workspaceId, req.auth.workspace.id),
            subTenantId ? eq(contacts.subTenantId, subTenantId) : isNull(contacts.subTenantId),
            sql`${contacts.tags} @> ${JSON.stringify([body.from_tag])}::jsonb`,
          ),
        );
      for (let i = 0; i < members.length; i += 500) {
        const chunk = members.slice(i, i + 500);
        await db
          .insert(listContacts)
          .values(chunk.map((m) => ({ id: newId("listContact"), listId: row.id, contactId: m.id })))
          .onConflictDoNothing();
      }
      seeded = members.length;
    }
    return reply.status(201).send(serialize(row, seeded));
  });

  app.get("/v1/lists/:id", async (req) => {
    const { id } = req.params as { id: string };
    const l = await getScoped(req, id);
    return serialize(l, await countOf(l));
  });

  app.patch("/v1/lists/:id", async (req) => {
    await requirePermission(req, "content.manage");
    const { id } = req.params as { id: string };
    const body = parse(
      z.object({
        name: z.string().min(1).max(120).optional(),
        description: z.string().max(500).nullable().optional(),
        signup_enabled: z.boolean().optional(),
        double_opt_in: z.boolean().optional(),
        signup_tag: z.string().trim().max(60).nullable().optional(),
        signup_redirect_url: z.string().url().max(500).nullable().optional(),
        filter: z.record(z.string(), z.unknown()).nullable().optional(),
      }),
      req.body,
    );
    const existing = await getScoped(req, id);
    if (body.filter) {
      try {
        validateSegmentFilter(body.filter);
      } catch (err) {
        throw Errors.badRequest(err instanceof Error ? err.message : "Invalid audience rule.");
      }
    }
    const [updated] = await db
      .update(lists)
      .set({
        filter: body.filter !== undefined ? body.filter : existing.filter,
        name: body.name ?? existing.name,
        description: body.description !== undefined ? body.description : existing.description,
        signupEnabled: body.signup_enabled ?? existing.signupEnabled,
        doubleOptIn: body.double_opt_in ?? existing.doubleOptIn,
        signupTag: body.signup_tag !== undefined ? body.signup_tag : existing.signupTag,
        signupRedirectUrl: body.signup_redirect_url !== undefined ? body.signup_redirect_url : existing.signupRedirectUrl,
        updatedAt: new Date(),
      })
      .where(eq(lists.id, existing.id))
      .returning();
    return serialize(updated, await countOf(updated));
  });

  // --- Growth: subs vs unsubs by day + the waitlist, for the Grow panel ------
  app.get("/v1/lists/:id/growth", async (req) => {
    const { id } = req.params as { id: string };
    const list = await getScoped(req, id);

    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const rows = await db
      .select({
        day: sql<string>`to_char(${contactEvents.occurredAt}, 'YYYY-MM-DD')`,
        kind: contactEvents.kind,
        n: sql<number>`count(*)::int`,
      })
      .from(contactEvents)
      .where(
        and(
          eq(contactEvents.workspaceId, req.auth.workspace.id),
          eq(contactEvents.listId, list.id),
          gte(contactEvents.occurredAt, since),
          inArray(contactEvents.kind, ["subscribed", "unsubscribed", "admitted"]),
          // Asking isn't joining: it counts when they confirm.
          sql`${contactEvents.metadata} -> 'pending_confirmation' is null`,
        ),
      )
      .groupBy(sql`1`, contactEvents.kind);

    const byDay = new Map<string, { subscribed: number; unsubscribed: number }>();
    for (const r of rows) {
      const d = byDay.get(r.day) ?? { subscribed: 0, unsubscribed: 0 };
      if (r.kind === "unsubscribed") d.unsubscribed += r.n;
      else d.subscribed += r.n;
      byDay.set(r.day, d);
    }
    const days: { day: string; subscribed: number; unsubscribed: number }[] = [];
    for (let i = 29; i >= 0; i--) {
      const day = new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      days.push({ day, ...(byDay.get(day) ?? { subscribed: 0, unsubscribed: 0 }) });
    }

    // People who asked to join and haven't been sent their confirmation, and why.
    const waiting = await waitingSignups(list.id);
    const reasons = [...new Set(waiting.map((w) => w.reason))];

    return {
      object: "list_growth",
      list_id: list.id,
      days,
      totals: {
        subscribed_30d: days.reduce((a, d) => a + d.subscribed, 0),
        unsubscribed_30d: days.reduce((a, d) => a + d.unsubscribed, 0),
      },
      waiting: {
        total: waiting.length,
        reasons: reasons.map((reason) => ({ reason, people: waiting.filter((w) => w.reason === reason).length, message: WAITING_BECAUSE[reason] })),
        people: waiting.slice(0, 20).map((w) => ({ email: w.email, name: w.name, reason: w.reason, since: w.since.toISOString() })),
      },
      // Ready-to-share growth surfaces (the API knows the public bases).
      hosted_url: `${env.DASHBOARD_URL.replace(/\/$/, "")}/subscribe/${list.id}`,
      subscribe_endpoint: `${env.PUBLIC_API_URL.replace(/\/$/, "")}/v1/subscribe`,
    };
  });

  app.delete("/v1/lists/:id", async (req) => {
    await requirePermission(req, "content.manage");
    const { id } = req.params as { id: string };
    const l = await getScoped(req, id);
    await db.delete(lists).where(eq(lists.id, l.id));
    return { object: "contact_list", id: l.id, deleted: true };
  });

  // Distinct tags carried by this list's members, with how many members carry
  // each — feeds the campaign composer's segment + A/B pickers.
  app.get("/v1/lists/:id/tags", async (req) => {
    const { id } = req.params as { id: string };
    const l = await getScoped(req, id);
    const rows = (await db.execute(sql`
      select tag, count(*)::int as n
      from ${contacts}, lateral jsonb_array_elements_text(${contacts.tags}) as tag
      where ${membersOf(l)}
      group by tag
      order by n desc, tag asc
      limit 100
    `)) as unknown as { tag: string; n: number }[];
    return {
      object: "list",
      data: rows.map((r) => ({ tag: r.tag, contacts: r.n })),
    };
  });

  // --- Membership ---------------------------------------------------------
  app.get("/v1/lists/:id/contacts", async (req) => {
    const { id } = req.params as { id: string };
    const l = await getScoped(req, id);
    const q = parse(
      z.object({
        q: z.string().max(200).optional(),
        stage: z.enum(CONTACT_STAGES).optional(),
        ...pageFields,
        offset: z.coerce.number().int().min(0).default(0),
      }),
      req.query,
    );

    const base = [membersOf(l)];
    const filtered = [...base];
    if (q.q) {
      const needle = `%${q.q}%`;
      filtered.push(or(ilike(contacts.email, needle), ilike(contacts.name, needle))!);
    }
    if (q.stage) filtered.push(eq(contacts.stage, q.stage));

    // A rule audience has no membership rows, so its people are ordered by when
    // they became a contact rather than by when they joined.
    const joined = and(eq(listContacts.contactId, contacts.id), eq(listContacts.listId, l.id));
    const by = isSegment(l) ? { at: contacts.createdAt, id: contacts.id } : { at: listContacts.createdAt, id: listContacts.id };
    const [{ rows, ...page }, [cnt], stageRows] = await Promise.all([
      pageOf(q, by, (p) =>
        db
          .select({ contact: contacts, member: listContacts.id })
          .from(contacts)
          .leftJoin(listContacts, joined)
          .where(and(...filtered, p.after))
          .orderBy(...p.order)
          .limit(p.take)
          .offset(q.cursor ? 0 : q.offset),
        (r) => (isSegment(l) ? r.contact.id : r.member!),
      ),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(contacts)
        .where(and(...filtered)),
      // The audience's true lifecycle mix (ignores the q/stage filter) — the "at a glance".
      db
        .select({ stage: contacts.stage, n: sql<number>`count(*)::int` })
        .from(contacts)
        .where(and(...base))
        .groupBy(contacts.stage),
    ]);

    const stages = Object.fromEntries(CONTACT_STAGES.map((s) => [s, 0])) as Record<string, number>;
    for (const r of stageRows) stages[r.stage] = (stages[r.stage] ?? 0) + r.n;

    return {
      object: "list",
      data: rows.map((r) => serializeContact(r.contact)),
      total: cnt?.n ?? 0,
      limit: q.limit,
      offset: q.offset,
      ...page,
      stages,
    };
  });

  // Add a contact by id or email (creating the contact if the email is new).
  app.post("/v1/lists/:id/contacts", async (req, reply) => {
    await requirePermission(req, "content.manage");
    const { id } = req.params as { id: string };
    const body = parse(z.object({ email: z.string().email().optional(), contact_id: z.string().optional() }), req.body);
    const l = await getScoped(req, id);
    const subTenantId = scopeOf(req);

    let contactId = body.contact_id ?? null;
    if (!contactId) {
      if (!body.email) throw Errors.validation("Provide `email` or `contact_id`.");
      const found = await findContact(req.auth.workspace.id, subTenantId, body.email);
      if (found) contactId = found.id;
      else {
        const [created] = await db
          .insert(contacts)
          .values({
            id: newId("contact"),
            workspaceId: req.auth.workspace.id,
            subTenantId,
            email: body.email.trim().toLowerCase(),
            status: "active",
          })
          .returning();
        contactId = created.id;
      }
    } else {
      const [c] = await db
        .select({ id: contacts.id })
        .from(contacts)
        .where(and(eq(contacts.id, contactId), eq(contacts.workspaceId, req.auth.workspace.id)))
        .limit(1);
      if (!c) throw Errors.notFound(`Contact ${contactId} not found`);
    }

    // Never refused for the size of the account: people are saved, and new
    // campaigns wait instead (assertRoomForPeople).
    await db
      .insert(listContacts)
      .values({ id: newId("listContact"), listId: l.id, contactId })
      .onConflictDoNothing();
    return reply.status(201).send({ object: "list_contact", list_id: l.id, contact_id: contactId });
  });

  app.delete("/v1/lists/:id/contacts/:contactId", async (req) => {
    await requirePermission(req, "content.manage");
    const { id, contactId } = req.params as { id: string; contactId: string };
    const l = await getScoped(req, id);
    await db
      .delete(listContacts)
      .where(and(eq(listContacts.listId, l.id), eq(listContacts.contactId, contactId)));
    return { object: "list_contact", list_id: l.id, contact_id: contactId, deleted: true };
  });
}
