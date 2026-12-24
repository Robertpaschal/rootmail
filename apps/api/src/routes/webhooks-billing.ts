import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { applySubscription, billingProvider, chaseLatePayment, orgForSubscription, type ProviderEvent, tellOwner } from "@rootmail/billing";
import { backToFreeEmail, newId, receiptEmail } from "@rootmail/core";
import { activeClientCount, billingEvents, db, organizations } from "@rootmail/db";

/**
 * Notices from the payment provider. Public, but each one is checked against the
 * provider's signature. The raw bytes are what was signed, so this plugin keeps
 * its own body parser. Every notice is handled once, however often it is sent.
 */
export async function billingWebhookRoutes(app: FastifyInstance): Promise<void> {
  app.addContentTypeParser("application/json", { parseAs: "buffer" }, (_req, body, done) => done(null, body));

  app.post("/v1/webhooks/stripe", async (req, reply) => {
    const provider = billingProvider();
    const signature = req.headers["stripe-signature"];
    if (provider.id !== "stripe" || typeof signature !== "string") {
      return reply.code(400).send({ error: { type: "bad_request", message: "Not a payment notice" } });
    }

    let event: ProviderEvent;
    try {
      event = await provider.readEvent(req.body as Buffer, signature);
    } catch (err) {
      app.log.warn({ err }, "payment notice refused");
      return reply.code(400).send({ error: { type: "bad_request", message: "Invalid signature" } });
    }

    const recorded = await db
      .insert(billingEvents)
      .values({ id: newId("billingEvent"), stripeEventId: event.id, type: event.type })
      .onConflictDoNothing()
      .returning();
    if (recorded.length === 0) return reply.send({ received: true, duplicate: true });

    try {
      await handle(event);
    } catch (err) {
      // Forget it, so the provider's next try is handled and not taken for a repeat.
      app.log.error({ err, type: event.type }, "payment notice failed");
      await db.delete(billingEvents).where(eq(billingEvents.stripeEventId, event.id));
      return reply.code(500).send({ error: { type: "internal_error", message: "processing failed" } });
    }
    return reply.send({ received: true });
  });
}

export async function handle(event: ProviderEvent): Promise<void> {
  switch (event.type) {
    case "subscription": {
      const before = await orgForSubscription(event.subscription);
      const clientsBefore = before ? await activeClientCount(before.id) : 0;
      const applied = await applySubscription(event.subscription, billingProvider().id);
      if (!applied) return;
      if (applied.org.pastDueSince) await chaseLatePayment(applied.org);
      if (applied.becameFree) {
        const clients = Math.max(0, clientsBefore - (await activeClientCount(applied.org.id)));
        await tellOwner(applied.org.id, (name) => backToFreeEmail(name, { why: "ended", clients, members: 0 }));
      }
      return;
    }
    case "payment_failed": {
      const [org] = await db.select().from(organizations).where(eq(organizations.billingCustomerId, event.customerId)).limit(1);
      // Only a renewal makes an account late. A first card that is refused is still
      // on the checkout page, where the person can see it and try another.
      if (!org || org.isInternal || !org.billingSubscriptionId || event.subscriptionId !== org.billingSubscriptionId) return;
      // The clock starts at the first refusal and doesn't restart on the next one.
      if (!org.pastDueSince) {
        const [late] = await db
          .update(organizations)
          .set({ pastDueSince: new Date(), planStatus: "past_due", updatedAt: new Date() })
          .where(eq(organizations.id, org.id))
          .returning();
        await chaseLatePayment(late);
      }
      return;
    }
    case "paid": {
      const [org] = await db.select().from(organizations).where(eq(organizations.billingCustomerId, event.customerId)).limit(1);
      if (!org || event.cents <= 0) return;
      await tellOwner(org.id, (name) => receiptEmail(name, event));
      return;
    }
    case "ignored":
      return;
  }
}
