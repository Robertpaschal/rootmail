import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { describeMissing, Errors, MAX_SEQUENCE_STEPS, missingPlaceholders, newId, SEQUENCE_TRIGGER_TYPES, type SequenceStep } from "@rootmail/core";
import {
  auditEntries,
  contacts,
  db,
  messages,
  type Sequence,
  type SequenceEnrollment,
  sequenceEnrollments,
  sequences,
} from "@rootmail/db";
import { loadOrg } from "../lib/features";
import { messageFunnel } from "../lib/funnel";
import { isBlank, knownFor } from "../lib/gaps";
import { assertPostalAddress } from "../lib/limits";
import { pageOf, pageQuery } from "../lib/paging";
import { requirePermission } from "../lib/permissions";
import { findContact, isSuppressed, loadTemplate } from "../lib/queries";
import { parse } from "../lib/validate";

const stepSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("wait"), hours: z.number().min(0).max(24 * 90) }),
  z.object({ type: z.literal("send"), template: z.string().min(1) }),
  z.object({
    type: z.literal("branch"),
    event: z.enum(["opened", "clicked"]),
    within_hours: z.number().min(1).max(24 * 30),
    goto: z.number().int().min(0),
  }),
]);

const triggerSchema = z
  .object({
    type: z.enum(SEQUENCE_TRIGGER_TYPES),
    tag: z.string().trim().min(1).optional(),
  })
  .refine((t) => t.type !== "contact_tagged" || t.tag, 'Name the tag that starts it: { "type": "contact_tagged", "tag": "…" }.');

const fields = z.object({
  name: z.string().min(1).max(120),
  status: z.enum(["active", "paused"]),
  trigger: triggerSchema,
  steps: z.array(stepSchema).max(MAX_SEQUENCE_STEPS),
  exit_on: z.array(z.enum(["replied", "unsubscribed"])),
});

const createBody = fields.extend({
  status: fields.shape.status.default("active"),
  trigger: fields.shape.trigger.default({ type: "manual" }),
  steps: fields.shape.steps.default([]),
  exit_on: fields.shape.exit_on.default(["replied", "unsubscribed"]),
});

// Built from the fields without defaults: a partial of createBody would fill
// them in, so renaming a sequence would empty its steps.
export const updateBody = fields.partial();

function scopeOf(req: FastifyRequest): string | null {
  return req.auth.subTenant?.id ?? null;
}

function serialize(s: Sequence) {
  return {
    object: "sequence",
    id: s.id,
    name: s.name,
    status: s.status,
    trigger: s.trigger,
    steps: s.steps,
    exit_on: s.exitOn,
    created_at: s.createdAt.toISOString(),
  };
}

function serializeEnrollment(e: SequenceEnrollment) {
  return {
    object: "enrollment",
    id: e.id,
    sequence_id: e.sequenceId,
    email: e.email,
    status: e.status,
    current_step: e.currentStep,
    next_run_at: e.nextRunAt.toISOString(),
    created_at: e.createdAt.toISOString(),
  };
}

/** A step that sends a template nobody made would fail for every person, days later and out of sight. */
async function assertSteps(req: FastifyRequest, steps: SequenceStep[]): Promise<void> {
  for (const [i, step] of steps.entries()) {
    if (step.type === "branch" && step.goto > steps.length) {
      throw Errors.validation(`Step ${i + 1} goes to step ${step.goto}, and this sequence has ${steps.length}. Count from 0.`);
    }
    if (step.type === "send" && !(await stepTemplate(req, step.template))) {
      throw Errors.validation(`Step ${i + 1} sends "${step.template}", and there's no template with that slug or id. Make it first, then save the sequence.`);
    }
  }
}
const stepTemplate = async (req: FastifyRequest, ref: string) =>
  (await loadTemplate(req.auth.workspace.id, scopeOf(req), { id: ref })) ?? (await loadTemplate(req.auth.workspace.id, scopeOf(req), { slug: ref }));

async function getScoped(req: FastifyRequest, id: string): Promise<Sequence> {
  const subTenantId = scopeOf(req);
  const [s] = await db
    .select()
    .from(sequences)
    .where(
      and(
        eq(sequences.id, id),
        eq(sequences.workspaceId, req.auth.workspace.id),
        subTenantId ? eq(sequences.subTenantId, subTenantId) : isNull(sequences.subTenantId),
      ),
    )
    .limit(1);
  if (!s) throw Errors.notFound(`Sequence ${id} not found`);
  return s;
}

export async function sequenceRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/sequences", async (req) => {
    const q = parse(pageQuery, req.query);
    const subTenantId = scopeOf(req);
    const { rows, ...page } = await pageOf(q, { at: sequences.createdAt, id: sequences.id }, (p) =>
      db
        .select()
        .from(sequences)
        .where(
          and(
            eq(sequences.workspaceId, req.auth.workspace.id),
            subTenantId ? eq(sequences.subTenantId, subTenantId) : isNull(sequences.subTenantId),
            p.after,
          ),
        )
        .orderBy(...p.order)
        .limit(p.take),
    );
    return { object: "list", data: rows.map(serialize), ...page };
  });

  app.post("/v1/sequences", async (req, reply) => {
    await requirePermission(req, "content.manage");
    const body = parse(createBody, req.body);
    await assertSteps(req, body.steps);
    const [row] = await db
      .insert(sequences)
      .values({
        id: newId("sequence"),
        workspaceId: req.auth.workspace.id,
        subTenantId: scopeOf(req),
        name: body.name,
        status: body.status,
        trigger: body.trigger,
        steps: body.steps,
        exitOn: body.exit_on,
        createdBy: req.auth.user?.id ?? req.auth.apiKey?.id ?? null,
      })
      .returning();
    return reply.status(201).send(serialize(row));
  });

  app.get("/v1/sequences/:id", async (req) => {
    const { id } = req.params as { id: string };
    return serialize(await getScoped(req, id));
  });

  // Per-sequence engagement: the overall funnel plus a per-step breakdown (sends,
  // delivered, opened, clicked per step) — where in the drip people drop off.
  app.get("/v1/sequences/:id/analytics", async (req) => {
    const { id } = req.params as { id: string };
    const s = await getScoped(req, id);
    const scope = [eq(messages.workspaceId, req.auth.workspace.id), eq(messages.sequenceId, s.id)];
    const stats = await messageFunnel(scope);

    // Step breakdown from message statuses…
    const stepRows = await db
      .select({
        step: messages.sequenceStep,
        status: messages.status,
        n: sql<number>`count(*)::int`,
      })
      .from(messages)
      .where(and(...scope, isNotNull(messages.sequenceStep)))
      .groupBy(messages.sequenceStep, messages.status);
    // …and per-step opens/clicks from the audit log.
    const engagementByStep = async (event: "opened" | "clicked") =>
      db
        .select({
          step: messages.sequenceStep,
          n: sql<number>`count(distinct ${auditEntries.messageId})::int`,
        })
        .from(auditEntries)
        .innerJoin(messages, eq(auditEntries.messageId, messages.id))
        .where(and(eq(auditEntries.event, event), ...scope, isNotNull(messages.sequenceStep)))
        .groupBy(messages.sequenceStep);
    const openedRows = await engagementByStep("opened");
    const clickedRows = await engagementByStep("clicked");

    const byStep = new Map<number, { sent: number; delivered: number; opened: number; clicked: number }>();
    const stepOf = (n: number | null) => {
      const k = n ?? 0;
      if (!byStep.has(k)) byStep.set(k, { sent: 0, delivered: 0, opened: 0, clicked: 0 });
      return byStep.get(k)!;
    };
    for (const r of stepRows) {
      const s2 = stepOf(r.step);
      if (["delivered", "bounced", "complained", "sent"].includes(r.status)) s2.sent += r.n;
      if (r.status === "delivered") s2.delivered += r.n;
    }
    for (const r of openedRows) stepOf(r.step).opened = r.n;
    for (const r of clickedRows) stepOf(r.step).clicked = r.n;

    return {
      object: "sequence_analytics",
      sequence_id: s.id,
      ...stats,
      steps: [...byStep.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([step, v]) => ({ step, ...v })),
    };
  });

  app.patch("/v1/sequences/:id", async (req) => {
    await requirePermission(req, "content.manage");
    const { id } = req.params as { id: string };
    const body = parse(updateBody, req.body);
    const existing = await getScoped(req, id);
    if (body.steps) await assertSteps(req, body.steps);
    const [updated] = await db
      .update(sequences)
      .set({
        name: body.name ?? existing.name,
        status: body.status ?? existing.status,
        trigger: body.trigger ?? existing.trigger,
        steps: body.steps ?? existing.steps,
        exitOn: body.exit_on ?? existing.exitOn,
        updatedAt: new Date(),
      })
      .where(eq(sequences.id, existing.id))
      .returning();
    return serialize(updated);
  });

  app.delete("/v1/sequences/:id", async (req) => {
    await requirePermission(req, "content.manage");
    const { id } = req.params as { id: string };
    const s = await getScoped(req, id);
    await db.delete(sequences).where(eq(sequences.id, s.id));
    return { object: "sequence", id: s.id, deleted: true };
  });

  // --- Enroll a contact ---------------------------------------------------
  app.post("/v1/sequences/:id/enroll", async (req, reply) => {
    await requirePermission(req, "content.manage");
    const { id } = req.params as { id: string };
    const body = parse(z.object({ email: z.string().email().optional(), contact_id: z.string().optional() }), req.body);
    const seq = await getScoped(req, id);
    const subTenantId = scopeOf(req);

    if (!body.contact_id && !body.email) throw Errors.validation("Provide `email` or `contact_id`.");
    const [contact] = body.contact_id
      ? await db
          .select()
          .from(contacts)
          .where(
            and(
              eq(contacts.id, body.contact_id),
              eq(contacts.workspaceId, req.auth.workspace.id),
              subTenantId ? eq(contacts.subTenantId, subTenantId) : isNull(contacts.subTenantId),
            ),
          )
          .limit(1)
      : [await findContact(req.auth.workspace.id, subTenantId, body.email!)];
    if (body.contact_id && !contact) throw Errors.notFound(`Contact ${body.contact_id} not found`);

    // A sequence is marketing mail, so it goes to people who joined and haven't left.
    // The same rule as a single marketing send.
    if (!contact) {
      throw Errors.badRequest(
        `${body.email} isn't in your audience, so they can't be put in a sequence. Sequences go to people you collected: add them through a signup form, or import them and confirm you have their permission.`,
      );
    }
    const email = contact.email.toLowerCase();
    const contactId = contact.id;
    if (contact.status !== "active" || (await isSuppressed(req.auth.workspace.id, subTenantId, contact.email))) {
      throw Errors.badRequest(`${contact.email} is ${contact.status === "active" ? "on your do-not-send list" : contact.status}, so no marketing email can go to them.`);
    }
    const steps = seq.steps as SequenceStep[];
    if (!steps.some((s) => s.type === "send")) throw Errors.badRequest("This sequence has no emails in it yet. Add one before putting people in it.");
    await assertSteps(req, steps);
    assertPostalAddress(await loadOrg(req));
    const gaps = new Set<string>();
    for (const s of steps) if (s.type === "send") for (const name of missingPlaceholders((await stepTemplate(req, s.template))!, knownFor(contact), isBlank)) gaps.add(name);
    if (gaps.size) {
      const { list, fallback } = describeMissing([...gaps]);
      throw Errors.badRequest(
        `${contact.email} has nothing for ${list}, so an email in this sequence would have a gap. Fill it in on the contact, or write what to say instead in the template: ${fallback}.`,
        { missing: [...gaps] },
      );
    }

    // Don't double-enroll an already-active contact.
    const existing = await db
      .select()
      .from(sequenceEnrollments)
      .where(
        and(
          eq(sequenceEnrollments.sequenceId, seq.id),
          eq(sequenceEnrollments.email, email),
          eq(sequenceEnrollments.status, "active"),
        ),
      )
      .limit(1);
    if (existing[0]) return reply.status(200).send(serializeEnrollment(existing[0]));

    const [row] = await db
      .insert(sequenceEnrollments)
      .values({
        id: newId("sequenceEnrollment"),
        sequenceId: seq.id,
        workspaceId: req.auth.workspace.id,
        subTenantId,
        contactId,
        email,
        status: "active",
        currentStep: 0,
        nextRunAt: new Date(),
      })
      .returning();
    return reply.status(201).send(serializeEnrollment(row));
  });

  app.get("/v1/sequences/:id/enrollments", async (req) => {
    const { id } = req.params as { id: string };
    const q = parse(pageQuery, req.query);
    const seq = await getScoped(req, id);
    const { rows, ...page } = await pageOf(q, { at: sequenceEnrollments.createdAt, id: sequenceEnrollments.id }, (p) =>
      db
        .select()
        .from(sequenceEnrollments)
        .where(and(eq(sequenceEnrollments.sequenceId, seq.id), p.after))
        .orderBy(...p.order)
        .limit(p.take),
    );
    return { object: "list", data: rows.map(serializeEnrollment), ...page };
  });

  // Cancel (exit) an active enrollment.
  app.post("/v1/sequences/:id/enrollments/:enrollmentId/cancel", async (req) => {
    const { id, enrollmentId } = req.params as { id: string; enrollmentId: string };
    const seq = await getScoped(req, id);
    const [updated] = await db
      .update(sequenceEnrollments)
      .set({ status: "exited", completedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(sequenceEnrollments.id, enrollmentId), eq(sequenceEnrollments.sequenceId, seq.id)))
      .returning();
    if (!updated) throw Errors.notFound(`Enrollment ${enrollmentId} not found`);
    return serializeEnrollment(updated);
  });
}
