import { and, eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { betaSenderAddress, env, Errors, newId, SENDS_THROUGH } from "@rootmail/core";
import { betaSenderDomain, db, isPlatformBetaFrom, senderIdentities, sendingAccess, threadReplyAddress, type SenderIdentity } from "@rootmail/db";
import { loadOrg } from "../lib/features";
import { pageOf, pageQuery } from "../lib/paging";
import { requirePermission } from "../lib/permissions";
import { assertByoFromAllowed, betaSendingDomainReady, ensureDefaultSender, identityVerified, removeIdentity, setDefaultSender, startIdentityVerification } from "../lib/senders";
import { parse } from "../lib/validate";

// The org's own from-addresses. Adding one triggers SES's confirmation email to
// that mailbox; "check" refreshes the status; only verified addresses are usable
// as a custom From (enforced in the send route).

function serialize(s: SenderIdentity) {
  return {
    object: "sender_identity" as const,
    id: s.id,
    email: s.email,
    display_name: s.displayName,
    status: s.status as "pending" | "verified",
    is_default: s.isDefault,
    sends_through: isPlatformBetaFrom(s.email) ? ("rootmail" as const) : s.sendsThrough,
    created_at: s.createdAt.toISOString(),
    verified_at: s.verifiedAt?.toISOString() ?? null,
  };
}

const createBody = z.object({
  email: z.string().trim().toLowerCase().email(),
  display_name: z.string().trim().max(120).optional(),
  /** "own" follows the connected account; "rootmail" keeps this address on Rootmail's setup. */
  sends_through: z.enum(SENDS_THROUGH).default("own"),
});
const updateBody = z.object({ sends_through: z.enum(SENDS_THROUGH) });

export async function senderRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/senders/beta", async (req) => {
    await requirePermission(req, "billing.manage");
    const org = await loadOrg(req);
    const access = await sendingAccess(req.auth.workspace.id);
    if (!org.isBeta || env.MAIL_PROVIDER !== "ses" || access.sandbox) {
      throw Errors.forbidden("The beta address is available in a beta account's Production workspace, through Rootmail's setup.");
    }
    if (!threadReplyAddress("beta-readiness")) {
      throw Errors.validation("Rootmail's beta reply service is not configured. Contact support; no address was activated.");
    }
    if (!(await betaSendingDomainReady())) {
      throw Errors.validation("Rootmail's beta sending domain is not ready. Contact support; no address was activated.");
    }
    // Issued on reply.<ROOTMAIL_DOMAIN> when INBOUND_DOMAIN is that subdomain, so
    // a reply to the From itself is routable (see betaSenderDomain).
    const email = betaSenderAddress(org.id, betaSenderDomain());
    const legacy = betaSenderAddress(org.id, env.ROOTMAIL_DOMAIN);
    const row = await db.transaction(async tx => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`beta-sender:${org.id}`}, 0))`);
      const [existing] = await tx.select().from(senderIdentities).where(eq(senderIdentities.email, email)).limit(1);
      if (existing && existing.organizationId !== org.id) throw Errors.conflict("This beta address needs support to resolve its ownership.");
      await tx.update(senderIdentities).set({ isDefault: false }).where(eq(senderIdentities.organizationId, org.id));
      // An org activated before the move still holds the apex form. Move THAT row
      // (same id, same history) rather than adding a second address beside it.
      if (!existing && legacy !== email) {
        const [old] = await tx.select().from(senderIdentities)
          .where(and(eq(senderIdentities.email, legacy), eq(senderIdentities.organizationId, org.id))).limit(1);
        if (old) {
          const [moved] = await tx.update(senderIdentities)
            .set({ email, isDefault: true, status: "verified", verifiedAt: old.verifiedAt ?? new Date() })
            .where(eq(senderIdentities.id, old.id)).returning();
          return moved;
        }
      }
      const [sender] = await tx.insert(senderIdentities).values({
        id: newId("senderIdentity"), organizationId: org.id, email,
        displayName: `${org.name || "Your workspace"} · Rootmail beta`, status: "verified", verifiedAt: new Date(), isDefault: true,
      }).onConflictDoUpdate({ target: senderIdentities.email, set: { isDefault: true, status: "verified", verifiedAt: new Date() } }).returning();
      return sender;
    });
    return serialize(row);
  });
  app.get("/v1/senders", async (req) => {
    const q = parse(pageQuery, req.query);
    const org = await loadOrg(req);
    const { rows, ...page } = await pageOf(q, { at: senderIdentities.createdAt, id: senderIdentities.id }, (p) =>
      db
        .select()
        .from(senderIdentities)
        .where(and(eq(senderIdentities.organizationId, org.id), p.after))
        .orderBy(...p.order)
        .limit(p.take),
    );
    return { object: "list", data: rows.map(serialize), ...page };
  });

  app.post("/v1/senders", async (req, reply) => {
    await requirePermission(req, "billing.manage");
    const org = await loadOrg(req);
    const b = parse(createBody, req.body);
    if (isPlatformBetaFrom(b.email)) {
      throw Errors.validation("Use the beta address setup instead of adding a managed address manually.");
    }

    const [existing] = await db
      .select({ orgId: senderIdentities.organizationId })
      .from(senderIdentities)
      .where(eq(senderIdentities.email, b.email))
      .limit(1);
    if (existing) {
      throw existing.orgId === org.id
        ? Errors.conflict("That address is already added.")
        : Errors.conflict("That address is connected to another organization.");
    }

    // Through the org's own account its provider has already vouched for the
    // address, or it hasn't and this says so. No confirmation mail from us.
    const ownAccount = b.sends_through === "own" && (await assertByoFromAllowed(org.id, b.email, null, "own"));
    if (!ownAccount) await startIdentityVerification(b.email);
    const [row] = await db
      .insert(senderIdentities)
      .values({
        id: newId("senderIdentity"),
        organizationId: org.id,
        email: b.email,
        displayName: b.display_name ?? null,
        sendsThrough: b.sends_through,
        ...(ownAccount ? { status: "verified" as const, verifiedAt: new Date() } : {}),
      })
      .returning();
    if (ownAccount) {
      await ensureDefaultSender(org.id);
      const [fresh] = await db.select().from(senderIdentities).where(eq(senderIdentities.id, row.id)).limit(1);
      return reply.status(201).send(serialize(fresh ?? row));
    }
    return reply.status(201).send(serialize(row));
  });

  // Move one address between the connected account and Rootmail's setup. Each has
  // to know the address for itself: theirs already does or refuses, and ours
  // writes to the mailbox once.
  app.patch("/v1/senders/:id", async (req) => {
    await requirePermission(req, "billing.manage");
    const org = await loadOrg(req);
    const { id } = req.params as { id: string };
    const b = parse(updateBody, req.body);
    const [row] = await db.select().from(senderIdentities).where(eq(senderIdentities.id, id)).limit(1);
    if (!row || row.organizationId !== org.id) throw Errors.notFound("Sender not found");
    if (isPlatformBetaFrom(row.email)) throw Errors.badRequest("The beta address is Rootmail's, so it always sends through Rootmail's setup.");
    if (b.sends_through === row.sendsThrough) return serialize(row);

    const ownAccount = b.sends_through === "own" && (await assertByoFromAllowed(org.id, row.email, null, "own"));
    if (!ownAccount) await startIdentityVerification(row.email);
    const ready = ownAccount || (await identityVerified(row.email));
    await db
      .update(senderIdentities)
      .set({
        sendsThrough: b.sends_through,
        ...(ready ? { status: "verified", verifiedAt: row.verifiedAt ?? new Date() } : { status: "pending", verifiedAt: null, isDefault: false }),
      })
      .where(eq(senderIdentities.id, row.id));
    await ensureDefaultSender(org.id);
    const [fresh] = await db.select().from(senderIdentities).where(eq(senderIdentities.id, row.id)).limit(1);
    return serialize(fresh ?? row);
  });

  // Refresh verification status from SES (the user clicks the link in the email
  // SES sent them, then comes back and checks).
  app.post("/v1/senders/:id/check", async (req) => {
    await requirePermission(req, "billing.manage");
    const org = await loadOrg(req);
    const { id } = req.params as { id: string };
    const [row] = await db
      .select()
      .from(senderIdentities)
      .where(eq(senderIdentities.id, id))
      .limit(1);
    if (!row || row.organizationId !== org.id) throw Errors.notFound("Sender not found");

    const ownAccount = row.status !== "verified" && (await assertByoFromAllowed(org.id, row.email));
    // Confirmed in an account that has since been disconnected: Amazon hasn't
    // written to this mailbox for us yet, so ask it to. Otherwise a no-op.
    if (row.status !== "verified" && !ownAccount) await startIdentityVerification(row.email);
    if (row.status !== "verified" && (ownAccount || (await identityVerified(row.email)))) {
      const [updated] = await db
        .update(senderIdentities)
        .set({ status: "verified", verifiedAt: new Date() })
        .where(eq(senderIdentities.id, row.id))
        .returning();
      // A newly-verified address becomes the default if the org had none.
      await ensureDefaultSender(org.id);
      const [fresh] = await db.select().from(senderIdentities).where(eq(senderIdentities.id, updated.id)).limit(1);
      return serialize(fresh ?? updated);
    }
    return serialize(row);
  });

  // Choose which verified address sends by default (campaigns + composes that
  // don't name a From use it).
  app.post("/v1/senders/:id/default", async (req) => {
    await requirePermission(req, "billing.manage");
    const org = await loadOrg(req);
    const { id } = req.params as { id: string };
    const [row] = await db.select().from(senderIdentities).where(eq(senderIdentities.id, id)).limit(1);
    if (!row || row.organizationId !== org.id) throw Errors.notFound("Sender not found");
    if (row.status !== "verified") throw Errors.badRequest("Verify the address before making it your default.");
    await setDefaultSender(org.id, row.id);
    return { object: "sender_identity", id: row.id, is_default: true };
  });

  app.delete("/v1/senders/:id", async (req) => {
    await requirePermission(req, "billing.manage");
    const org = await loadOrg(req);
    const { id } = req.params as { id: string };
    const [row] = await db
      .select()
      .from(senderIdentities)
      .where(eq(senderIdentities.id, id))
      .limit(1);
    if (!row || row.organizationId !== org.id) throw Errors.notFound("Sender not found");
    await removeIdentity(row.email);
    await db.delete(senderIdentities).where(eq(senderIdentities.id, row.id));
    // If the default was removed, promote another verified address.
    await ensureDefaultSender(org.id);
    return { object: "sender_identity", id: row.id, deleted: true };
  });
}
