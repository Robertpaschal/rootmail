import { and, eq } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  assertPublicUrl,
  Errors,
  newId,
  randomToken,
  WEBHOOK_ENDPOINT_STATUSES,
  WEBHOOK_EVENTS,
  WEBHOOK_REPLAY_DAYS,
  webhookBodies,
  webhookBody,
} from "@rootmail/core";
import { db, deliverWebhook, type WebhookDelivery, type WebhookEndpoint, webhookDeliveries, webhookEndpoints } from "@rootmail/db";
import { pageOf, pageQuery } from "../lib/paging";
import { requirePermission } from "../lib/permissions";
import { parse } from "../lib/validate";

const eventName = z
  .string()
  .refine((e) => e === "*" || (WEBHOOK_EVENTS as readonly string[]).includes(e), "Unknown event name");

const createBody = z.object({
  url: z.string().url(),
  events: z.array(eventName).min(1).default(["*"]),
  description: z.string().max(200).optional(),
});

const updateBody = z.object({
  url: z.string().url().optional(),
  events: z.array(eventName).min(1).optional(),
  description: z.string().max(200).nullable().optional(),
  status: z.enum(WEBHOOK_ENDPOINT_STATUSES).optional(),
});

function serialize(e: WebhookEndpoint, opts: { secret?: boolean } = {}) {
  return {
    object: "webhook_endpoint",
    id: e.id,
    url: e.url,
    events: e.events,
    description: e.description,
    status: e.status,
    disabled_at: e.disabledAt?.toISOString() ?? null,
    created_at: e.createdAt.toISOString(),
    // The signing secret is shown ONLY on create (and never again).
    ...(opts.secret ? { secret: e.secret } : {}),
  };
}

/** One line of the log. `body` is what was sent, while we still keep it. */
function serializeDelivery(d: WebhookDelivery, body: string | null) {
  const payload = body ? (JSON.parse(body) as { id?: string }) : null;
  return {
    object: "webhook_delivery",
    id: d.id,
    event: d.event,
    event_id: payload?.id ?? null,
    status: d.status,
    attempt: d.attempt,
    response_status: d.responseStatus,
    error: d.error,
    payload,
    can_replay: payload !== null,
    created_at: d.createdAt.toISOString(),
  };
}

async function getScoped(req: FastifyRequest, id: string): Promise<WebhookEndpoint> {
  const [row] = await db
    .select()
    .from(webhookEndpoints)
    .where(and(eq(webhookEndpoints.id, id), eq(webhookEndpoints.workspaceId, req.auth.workspace.id)))
    .limit(1);
  if (!row) throw Errors.notFound(`Webhook endpoint ${id} not found`);
  return row;
}

async function validateUrl(url: string): Promise<void> {
  try {
    await assertPublicUrl(url);
  } catch (err) {
    throw Errors.validation(err instanceof Error ? err.message : "Invalid webhook URL");
  }
}

export async function webhookRoutes(app: FastifyInstance): Promise<void> {
  // --- Create (reveals the signing secret once) ---------------------------
  app.post("/v1/webhook-endpoints", async (req, reply) => {
    await requirePermission(req, "webhooks.manage");
    const body = parse(createBody, req.body);
    await validateUrl(body.url);

    const [row] = await db
      .insert(webhookEndpoints)
      .values({
        id: newId("webhookEndpoint"),
        workspaceId: req.auth.workspace.id,
        url: body.url,
        secret: `whsec_${randomToken(32)}`,
        events: body.events,
        description: body.description ?? null,
      })
      .returning();
    return reply.status(201).send(serialize(row, { secret: true }));
  });

  // --- List ---------------------------------------------------------------
  app.get("/v1/webhook-endpoints", async (req) => {
    const { rows, ...page } = await pageOf(parse(pageQuery, req.query), { at: webhookEndpoints.createdAt, id: webhookEndpoints.id }, (p) =>
      db
        .select()
        .from(webhookEndpoints)
        .where(and(eq(webhookEndpoints.workspaceId, req.auth.workspace.id), p.after))
        .orderBy(...p.order)
        .limit(p.take),
    );
    return { object: "list", data: rows.map((r) => serialize(r)), ...page };
  });

  // --- Retrieve -----------------------------------------------------------
  app.get("/v1/webhook-endpoints/:id", async (req) => {
    const { id } = req.params as { id: string };
    return serialize(await getScoped(req, id));
  });

  // --- Recent deliveries (the log) — read baseline ------------------------
  app.get("/v1/webhook-endpoints/:id/deliveries", async (req) => {
    const { id } = req.params as { id: string };
    await getScoped(req, id); // workspace scope + existence check
    const { rows, ...page } = await pageOf(parse(pageQuery, req.query), { at: webhookDeliveries.createdAt, id: webhookDeliveries.id }, (p) =>
      db
        .select()
        .from(webhookDeliveries)
        .where(and(eq(webhookDeliveries.endpointId, id), p.after))
        .orderBy(...p.order)
        .limit(p.take),
    );
    const bodies = await webhookBodies(rows.map((d) => d.id));
    return { object: "list", data: rows.map((d, i) => serializeDelivery(d, bodies[i] ?? null)), ...page };
  });

  // --- Send a test event, now -----------------------------------------------
  // Whatever the endpoint is subscribed to, and even while it's disabled: this is
  // how you find out whether your receiver works before turning it back on.
  app.post("/v1/webhook-endpoints/:id/test", async (req) => {
    await requirePermission(req, "webhooks.manage");
    const endpoint = await getScoped(req, (req.params as { id: string }).id);
    const body = webhookBody("webhook.test", { endpoint_id: endpoint.id });
    return serializeDelivery(await deliverWebhook(endpoint, "webhook.test", body), body);
  });

  // --- Send a past delivery again -------------------------------------------
  // The same bytes with the same event id, freshly signed, so a receiver that
  // already has the event can tell.
  app.post("/v1/webhook-endpoints/:id/deliveries/:deliveryId/replay", async (req) => {
    await requirePermission(req, "webhooks.manage");
    const { id, deliveryId } = req.params as { id: string; deliveryId: string };
    const endpoint = await getScoped(req, id);
    const [past] = await db
      .select()
      .from(webhookDeliveries)
      .where(and(eq(webhookDeliveries.id, deliveryId), eq(webhookDeliveries.endpointId, endpoint.id)))
      .limit(1);
    if (!past) throw Errors.notFound(`Delivery ${deliveryId} not found`);
    const [body] = await webhookBodies([past.id]);
    if (!body) {
      throw Errors.badRequest(
        `A delivery can be sent again for ${WEBHOOK_REPLAY_DAYS} days, and this one is older. GET /v1/messages/:id has the message as it stands now.`,
      );
    }
    return serializeDelivery(await deliverWebhook(endpoint, past.event, body), body);
  });

  // --- Update (re-validates the URL; can re-enable a disabled endpoint) ----
  app.patch("/v1/webhook-endpoints/:id", async (req) => {
    await requirePermission(req, "webhooks.manage");
    const { id } = req.params as { id: string };
    const body = parse(updateBody, req.body);
    const existing = await getScoped(req, id);
    if (body.url && body.url !== existing.url) await validateUrl(body.url);

    const [updated] = await db
      .update(webhookEndpoints)
      .set({
        url: body.url ?? existing.url,
        events: body.events ?? existing.events,
        description: body.description !== undefined ? body.description : existing.description,
        status: body.status ?? existing.status,
        // Re-enabling clears the failure counter so it gets a fresh start.
        consecutiveFailures: body.status === "active" ? 0 : existing.consecutiveFailures,
        disabledAt: body.status === "active" ? null : existing.disabledAt,
        updatedAt: new Date(),
      })
      .where(eq(webhookEndpoints.id, existing.id))
      .returning();
    return serialize(updated);
  });

  // --- Delete -------------------------------------------------------------
  app.delete("/v1/webhook-endpoints/:id", async (req) => {
    await requirePermission(req, "webhooks.manage");
    const { id } = req.params as { id: string };
    const e = await getScoped(req, id);
    await db.delete(webhookEndpoints).where(eq(webhookEndpoints.id, e.id));
    return { object: "webhook_endpoint", id: e.id, deleted: true };
  });
}
