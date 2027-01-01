import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { Errors, replyDnsRecords, verifyReplyDns } from "@rootmail/core";
import {
  contacts,
  db,
  memberships,
  type Organization,
  organizations,
  subTenants,
  templates,
  users,
  workspaces,
  customerChanged,
} from "@rootmail/db";
import { hasExtra, loadOrg } from "../lib/features";
import { requirePermission } from "../lib/permissions";
import { autoProvisionReplyDomain } from "../lib/provisioning";
import { parse } from "../lib/validate";

const updateBody = z.object({
  name: z.string().min(1).max(120).optional(),
  // The CAN-SPAM postal address shown in marketing/sales footers. null clears it.
  postal_address: z.string().max(500).nullable().optional(),
  // How replies come back: "inbox" (capture into the Replies inbox) or
  // "own_mailbox" (replies go straight to the sender's own From address).
  reply_mode: z.enum(["inbox", "own_mailbox"]).optional(),
});

const deleteBody = z.object({ confirm: z.string() });

function serialize(org: Organization) {
  return {
    object: "organization",
    id: org.id,
    name: org.name,
    plan: org.isBeta ? "beta" : org.transactionalBlocks > 0 || org.marketingContacts > 0 ? "paid" : "free",
    // Closed-beta tester: drives the always-visible beta strip, and the
    // reason nothing in the product is locked for them.
    is_beta: org.isBeta,
    postal_address: org.postalAddress ?? null,
    // Residency surface — where this org's data lives (staff-managed).
    data_region: org.dataRegion,
    // Dedicated-IP add-on provisioning status (none | requested | active).
    dedicated_ip_status: org.dedicatedIpStatus,
    dedicated_ip_address: org.dedicatedIpAddress,
    // How replies come back (inbox = captured into the Replies inbox).
    reply_mode: org.replyMode,
    // Branded own-domain replies: the subdomain, its status, whether DNS is
    // verified, and the exact records to publish.
    reply_domain: org.replyDomain,
    reply_domain_status: org.replyDomainStatus,
    reply_domain_verified: org.replyDomainVerifiedAt != null,
    reply_dns_records: org.replyDomain ? replyDnsRecords(org.replyDomain, org.replyDomainToken ?? "") : [],
    // Onboarding profile — powers personalization + the migration nudge.
    business_types: org.businessTypes,
    previous_provider: org.previousProvider,
    onboarding_completed: org.onboardingCompletedAt != null,
  };
}

// The post-signup wizard's payload: the business identity + address that ground
// CAN-SPAM compliance, plus the two profile answers the product structurally uses.
const onboardingBody = z.object({
  business_name: z.string().trim().min(1).max(120).optional(),
  address_line: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  postal_code: z.string().trim().max(20).optional(),
  country: z.string().trim().max(100).optional(),
  business_types: z.array(z.string().trim().min(1).max(60)).max(8).default([]),
  previous_provider: z.string().trim().max(60).nullable().optional(),
});

export async function organizationRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/organization", async (req) => {
    const org = await loadOrg(req);
    // The extras this account holds, by the same check the routes make. Every
    // other feature is on every plan, so there is nothing else to report.
    const [sso, compliance] = await Promise.all([hasExtra(org, "sso_scim"), hasExtra(org, "compliance")]);
    return {
      ...serialize(org),
      extras: [...(sso ? ["sso_scim"] : []), ...(compliance ? ["compliance"] : [])],
    };
  });

  app.patch("/v1/organization", async (req) => {
    await requirePermission(req, "billing.manage");
    const org = await loadOrg(req);
    const body = parse(updateBody, req.body);
    const [updated] = await db
      .update(organizations)
      .set({
        name: body.name ?? org.name,
        postalAddress: body.postal_address !== undefined ? body.postal_address : org.postalAddress,
        replyMode: body.reply_mode ?? org.replyMode,
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, org.id))
      .returning();
    return serialize(updated);
  });

  // --- Branded own-domain replies -----------------------------------------
  // Set (or replace/clear) the reply subdomain a customer wants replies to come
  // back on. Setting a new domain resets it to "pending" with a fresh ownership
  // token; verifying DNS then flags it; staff flip it to "active" once the SES
  // receipt rule exists. Reply-to keeps using the shared address until then.
  const replyDomainBody = z.object({
    // A subdomain like "reply.acme.com" — or null/"" to remove it.
    domain: z
      .string()
      .trim()
      .toLowerCase()
      .max(253)
      .regex(/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i, "Enter a valid subdomain, e.g. reply.yourcompany.com")
      .nullable(),
  });

  app.post("/v1/organization/reply-domain", async (req) => {
    await requirePermission(req, "billing.manage");
    const org = await loadOrg(req);
    const { domain } = parse(replyDomainBody, req.body);

    if (!domain) {
      const [updated] = await db
        .update(organizations)
        .set({ replyDomain: null, replyDomainToken: null, replyDomainStatus: "none", replyDomainVerifiedAt: null, updatedAt: new Date() })
        .where(eq(organizations.id, org.id))
        .returning();
      return serialize(updated);
    }

    // Same domain already set → no-op (keep its token/status).
    if (domain === org.replyDomain) return serialize(org);

    const [updated] = await db
      .update(organizations)
      .set({
        replyDomain: domain,
        replyDomainToken: randomUUID().replace(/-/g, ""),
        replyDomainStatus: "pending",
        replyDomainVerifiedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, org.id))
      .returning();
    return serialize(updated);
  });

  app.post("/v1/organization/reply-domain/verify", async (req) => {
    await requirePermission(req, "billing.manage");
    const org = await loadOrg(req);
    if (!org.replyDomain || !org.replyDomainToken) throw Errors.badRequest("Add a reply domain first.");

    const result = await verifyReplyDns(org.replyDomain, org.replyDomainToken);
    // DNS passing marks it verified (awaiting our activation); it never regresses
    // an already-active domain. Failing clears the verified flag.
    if (result.ok && org.replyDomainStatus !== "active") {
      await db
        .update(organizations)
        .set({ replyDomainVerifiedAt: new Date(), updatedAt: new Date() })
        .where(eq(organizations.id, org.id));
      // Verified and working are now one event. Previously this left the
      // customer on "pending" until a staff member noticed a queue and
      // hand-made an SES receipt rule — hours of waiting for a step that was
      // pure mechanism, with ownership already proved by the DNS check above.
      // Best-effort: a provisioning failure leaves them verified-but-pending,
      // exactly where they used to be, and staff can still finish it by hand.
      void autoProvisionReplyDomain(org.id).catch(() => undefined);
    } else if (!result.ok && org.replyDomainStatus === "pending") {
      await db
        .update(organizations)
        .set({ replyDomainVerifiedAt: null, updatedAt: new Date() })
        .where(eq(organizations.id, org.id));
    }
    return { object: "reply_domain_verification", ok: result.ok, checks: result.checks, organization: serialize(await loadOrg(req)) };
  });

  // --- Post-signup onboarding ----------------------------------------------
  // Saves the business profile and marks onboarding complete. The structured
  // address is assembled into postalAddress — the same field the CAN-SPAM footer
  // injector reads — so compliance is grounded at onboarding, not discovered later.
  app.post("/v1/onboarding", async (req) => {
    await requirePermission(req, "billing.manage");
    const org = await loadOrg(req);
    const b = parse(onboardingBody, req.body ?? {});

    const cityLine = [b.city, b.state, b.postal_code].filter(Boolean).join(", ");
    const assembled = [b.address_line, cityLine, b.country].filter(Boolean).join("\n");

    const [updated] = await db
      .update(organizations)
      .set({
        name: b.business_name || org.name,
        // Never blank an existing address with an empty wizard submission.
        postalAddress: assembled || org.postalAddress,
        businessTypes: b.business_types,
        previousProvider: b.previous_provider ?? org.previousProvider,
        onboardingCompletedAt: org.onboardingCompletedAt ?? new Date(),
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, org.id))
      .returning();
    // "onboarded" is a trait we segment on ("free and never finished setting
    // up"), so it has to be true in our audience the moment it's true here.
    customerChanged(org.id);
    return serialize(updated);
  });

  // --- GDPR: data export (portability) ------------------------------------
  app.get("/v1/account/export", async (req) => {
    await requirePermission(req, "billing.manage");
    const org = await loadOrg(req);
    const ws = await db
      .select({ id: workspaces.id, name: workspaces.name, environment: workspaces.environment })
      .from(workspaces)
      .where(eq(workspaces.organizationId, org.id));
    const wsIds = ws.map((w) => w.id);

    const members = await db
      .select({ email: users.email, role: memberships.role, created_at: memberships.createdAt })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.organizationId, org.id));

    const tenants = wsIds.length
      ? await db
          .select({ id: subTenants.id, sending_domain: subTenants.sendingDomain, status: subTenants.status })
          .from(subTenants)
          .where(inArray(subTenants.workspaceId, wsIds))
      : [];

    // Recipient data is the most GDPR-relevant; capped here (a production export
    // would stream/paginate the full set).
    const contactRows = wsIds.length
      ? await db
          .select({ email: contacts.email, name: contacts.name, status: contacts.status })
          .from(contacts)
          .where(inArray(contacts.workspaceId, wsIds))
          .limit(5000)
      : [];

    const templateRows = wsIds.length
      ? await db
          .select({ name: templates.name, slug: templates.slug, type: templates.type })
          .from(templates)
          .where(inArray(templates.workspaceId, wsIds))
      : [];

    return {
      object: "account_export",
      exported_at: new Date().toISOString(),
      organization: serialize(org),
      workspaces: ws,
      members,
      sub_tenants: tenants,
      contacts: contactRows,
      templates: templateRows,
    };
  });

  // --- GDPR: account deletion (right to erasure) --------------------------
  // Destructive + irreversible: owner-only, confirmed by typing the org name.
  // Deleting the org cascades all workspace data; orphaned member users (and
  // their sessions) are then removed.
  app.delete("/v1/account", async (req) => {
    const org = await loadOrg(req);

    if (req.auth.user) {
      const [m] = await db
        .select({ role: memberships.role })
        .from(memberships)
        .where(and(eq(memberships.userId, req.auth.user.id), eq(memberships.organizationId, org.id)))
        .limit(1);
      if (m?.role !== "owner") {
        throw Errors.forbidden("Only the organization owner can delete the account.");
      }
    }

    const body = parse(deleteBody, req.body ?? {});
    if (body.confirm !== org.name) {
      throw Errors.badRequest(`Type the organization name "${org.name}" to confirm deletion.`);
    }

    const memberIds = (
      await db.select({ userId: memberships.userId }).from(memberships).where(eq(memberships.organizationId, org.id))
    ).map((m) => m.userId);

    await db.delete(organizations).where(eq(organizations.id, org.id)); // cascades workspaces + all data

    for (const userId of memberIds) {
      const remaining = await db
        .select({ id: memberships.id })
        .from(memberships)
        .where(eq(memberships.userId, userId))
        .limit(1);
      if (remaining.length === 0) await db.delete(users).where(eq(users.id, userId));
    }

    return { object: "account", id: org.id, deleted: true };
  });
}
