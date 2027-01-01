import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type Stripe from "stripe";
import { z } from "zod";
import {
  AppError,
  announcementUnsubscribeUrl,
  BILLING_INTERVALS,
  CLIENT_CENTS,
  CUSTOM_FLOOR_CENTS_PER_1000,
  emailCents,
  EXTRA_IDS,
  EXTRAS,
  extraEmailCents,
  FREE_LIMITS,
  peopleCents,
  publicPriceList,
  purchasesOpen,
  env,
  Errors,
  generateSessionToken,
  hashPassword,
  LEAD_STATUSES,
  newId,
  randomToken,
  safeEqual,
  sendSystemEmail,
  STAFF_PERMISSIONS,
  STAFF_ROLES,
  verifyPassword,
} from "@rootmail/core";
import {
  betaInvites,
  announcements,
  auditEntries,
  audienceWorkspaceId,
  type CustomPlan,
  customPlans,
  db,
  impersonationGrants,
  type Lead,
  leadNotes,
  leads,
  type LeadNote,
  type Message,
  memberships,
  contacts,
  ensureInternalAccount,
  messages,
  organizations,
  staffAudit,
  staffUsers,
  subTenants,
  suppressions,
  threads,
  usageRecords,
  users,
  workspaces,
  currentPeriod,
  entitlementsFor,
  extrasForOrg,
  type Organization,
  resolveEntitlements,
} from "@rootmail/db";
import { autoProvisionDedicatedIp } from "../lib/provisioning";
import {
  completeStaffReset,
  emailFingerprint,
  processStaffResetRequest,
  staffPassword,
  takeStaffRedeemSlot,
  takeStaffResetRequestSlot,
  trackStaffReset,
} from "../lib/staff-password-reset";
import { announcementEmail, betaInviteEmail } from "../lib/emails";
import { serializeAudit } from "../lib/serialize";
import {
  createStaffSession,
  deleteStaffSession,
  deleteStaffSessionsFor,
  hasStaffPermission,
  requireStaff,
  requireStaffPermission,
  serializeStaff,
  staffBearer,
  writeStaffAudit,
} from "../lib/admin-auth";
import { usageState } from "../lib/limits";
import { applySubscription, billFor, billingProvider, currentOrder, ownerOf, stripeClient } from "@rootmail/billing";
import { clearAuthFailures, isLockedOut, recordAuthFailure } from "../lib/login-throttle";
import {
  BETA_ADMITTED_TAG,
  BETA_INVITED_TAG,
  BETA_READY_TAG,
  BETA_WAITLIST_TAG,
  betaWaitlistAudience,
  mintStaffInvite,
} from "../lib/beta-waitlist";
import { CONFIRMATION_REQUESTED_AT } from "../lib/beta-resend";
import { platformRecipientsRestricted } from "../lib/platform-recipients";
import { ensureTesterIdentity, isTesterVerified } from "../lib/ses-provisioning";
import { resumeWorkspace } from "../lib/workspace-resume";
import { betaInviteAutomationStatus, hasBetaInviteEnrollment, realSendsOnly, testSendsOnly } from "@rootmail/db";
import { parse } from "../lib/validate";
import { SYSTEM_MAIL_PREVIEW_KINDS, sendSystemMailPreview } from "../lib/system-mail-preview";

const loginBody = z.object({ email: z.string().email(), password: z.string().min(1) });
const staffForgotBody = z.object({ email: z.string().email() });
const staffResetBody = z.object({ token: z.string().min(20).max(200), password: staffPassword });

/** The forgot-password answer, identical for every address. */
export const STAFF_FORGOT_NEUTRAL = {
  ok: true,
  message:
    "If that address belongs to a staff account, a reset link is on its way. It works once and expires in 30 minutes.",
} as const;

// Slim message view for support — deliberately omits rendered_html/text (heavy,
// and not needed to triage). Use the customer API for the full rendered body.
function slimMessage(m: Message) {
  return {
    id: m.id,
    object: "message" as const,
    type: m.type,
    status: m.status,
    to: m.toEmail,
    subject: m.subject,
    sub_tenant_id: m.subTenantId,
    sandbox: m.sandbox,
    created_at: m.createdAt,
  };
}

function serializePromo(p: Stripe.PromotionCode) {
  const c = typeof p.promotion.coupon === "object" ? p.promotion.coupon : null;
  const discount = c
    ? c.percent_off
      ? `${c.percent_off}% off`
      : c.amount_off
        ? `$${(c.amount_off / 100).toFixed(2)} off`
        : ""
    : "";
  return {
    object: "promotion" as const,
    id: p.id,
    code: p.code,
    active: p.active,
    discount,
    duration: c?.duration ?? null,
    duration_in_months: c?.duration_in_months ?? null,
    times_redeemed: p.times_redeemed,
    max_redemptions: p.max_redemptions ?? null,
    expires_at: p.expires_at ?? null,
  };
}

function serializeLead(l: Lead, ownerEmail?: string | null) {
  return {
    object: "lead" as const,
    id: l.id,
    name: l.name,
    email: l.email,
    company: l.company,
    website: l.website,
    phone: l.phone,
    company_size: l.companySize,
    expected_volume: l.expectedVolume,
    current_provider: l.currentProvider,
    message: l.message,
    status: l.status,
    source: l.source,
    owner_staff_id: l.ownerStaffId,
    owner_email: ownerEmail ?? null,
    organization_id: l.organizationId,
    created_at: l.createdAt,
    updated_at: l.updatedAt,
  };
}

function serializeCustomPlan(c: CustomPlan) {
  return {
    object: "custom_plan" as const,
    id: c.id,
    organization_id: c.organizationId,
    lead_id: c.leadId,
    name: c.name,
    price_cents: c.priceCents,
    interval: c.interval,
    monthly_quota: c.monthlyQuota,
    allow_overage: c.allowOverage,
    overage_per_1000_cents: c.overagePer1000Cents,
    included_sub_tenants: c.includedSubTenants,
    seats: c.seats,
    ai_credits: c.aiCredits,
    people: c.people,
    active: c.active,
    stripe_product_id: c.stripeProductId,
    stripe_price_id: c.stripePriceId,
    created_at: c.createdAt,
    updated_at: c.updatedAt,
  };
}

function serializeLeadNote(n: LeadNote, authorEmail?: string | null) {
  return {
    object: "lead_note" as const,
    id: n.id,
    body: n.body,
    kind: n.kind,
    staff_user_id: n.staffUserId,
    staff_email: authorEmail ?? null,
    created_at: n.createdAt,
  };
}

// Admin surface — cross-org, staff-authenticated. Mounted under /v1/admin, which
// the customer auth hook treats as public so these routes can do their OWN staff
// auth (a customer key/session never reaches admin data).
export async function adminRoutes(app: FastifyInstance): Promise<void> {
  app.post("/v1/admin/auth/login", async (req) => {
    const body = parse(loginBody, req.body);
    const email = body.email.toLowerCase();
    if (await isLockedOut("staff", email)) {
      throw Errors.rateLimited("Too many attempts. Try again in a few minutes.");
    }
    const [staff] = await db.select().from(staffUsers).where(eq(staffUsers.email, email)).limit(1);
    const ok = verifyPassword(body.password, staff?.passwordHash);
    if (!staff || !ok) {
      await recordAuthFailure("staff", email);
      throw Errors.unauthorized("Invalid email or password.");
    }
    if (staff.deactivatedAt) throw Errors.forbidden("This staff account has been deactivated.");
    await clearAuthFailures("staff", email);
    const { token, session } = await createStaffSession(staff.id);
    return { staff: serializeStaff(staff), session_token: token, session_expires_at: session.expiresAt };
  });

  // --- Forgot password ---------------------------------------------------
  // PUBLIC. One answer for every address, sent before any lookup happens, so
  // neither the body nor the timing says whether someone is staff. The work
  // (lookup, token, email, audit) runs after the reply.
  app.post("/v1/admin/auth/forgot-password", async (req, reply) => {
    const body = parse(staffForgotBody, req.body);
    const email = body.email.trim().toLowerCase();
    const slot = await takeStaffResetRequestSlot(req.ip, email);
    if (!slot.ok) {
      req.log.warn({ event: "staff.password_reset.rate_limited", scope: slot.scope, email_fp: emailFingerprint(email) }, "staff reset rate-limited");
      throw Errors.rateLimited("Too many reset requests. Try again later.");
    }
    void trackStaffReset(processStaffResetRequest(email, req.ip, req.log)).catch((err) =>
      req.log.error({ err }, "staff reset request failed"),
    );
    return reply.code(202).send(STAFF_FORGOT_NEUTRAL);
  });

  // PUBLIC. Redeem a reset link (emailed, or printed by `staff:reset-link`).
  // The password is validated BEFORE the token is spent, so a too-short
  // password doesn't burn the link. Every failure reads the same.
  app.post("/v1/admin/auth/reset-password", async (req) => {
    if (!(await takeStaffRedeemSlot(req.ip))) {
      throw Errors.rateLimited("Too many attempts. Try again later.");
    }
    const body = parse(staffResetBody, req.body);
    const result = await completeStaffReset(body.token, body.password, req.ip);
    if (!result.ok) {
      // Known tokens are audited inside completeStaffReset; an unknown one has
      // no staff id to audit against, so it is logged.
      req.log.warn({ event: "staff.password_reset.failed", reason: result.reason }, "staff reset link refused");
      throw Errors.badRequest("This reset link is invalid or has expired. Ask for a new one.");
    }
    return { ok: true };
  });

  app.post("/v1/admin/auth/logout", async (req) => {
    const token = staffBearer(req);
    if (token) await deleteStaffSession(token);
    return { ok: true };
  });

  app.get("/v1/admin/auth/me", async (req) => {
    const staff = await requireStaff(req);
    // The admin UI uses this to render only what this role can do.
    return { staff: serializeStaff(staff), permissions: STAFF_PERMISSIONS.filter((p) => hasStaffPermission(staff, p)) };
  });

  // Public: does the console still need its first staff account? The login page
  // uses this to show the create-superadmin form before anyone exists. Reveals
  // only a boolean (and bootstrap still requires INTERNAL_API_SECRET).
  app.get("/v1/admin/auth/status", async () => {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(staffUsers);
    return { object: "admin_status", needs_bootstrap: n === 0 };
  });

  // --- First-run bootstrap (replaces seeding) ----------------------------
  // Create the very first staff account (superadmin). Allowed ONLY while no
  // staff exist AND the caller proves they hold INTERNAL_API_SECRET — then it
  // closes forever. So a stranger who finds the deployed console can't seize it,
  // and there's nothing to seed.
  const bootstrapBody = z.object({
    email: z.string().email(),
    name: z.string().trim().min(1).max(120).optional(),
    password: staffPassword,
    secret: z.string().min(1),
  });
  app.post("/v1/admin/auth/bootstrap", async (req) => {
    const body = parse(bootstrapBody, req.body);
    if (!env.INTERNAL_API_SECRET || !safeEqual(body.secret, env.INTERNAL_API_SECRET)) {
      throw Errors.unauthorized("Invalid bootstrap secret.");
    }
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(staffUsers);
    if (n > 0) {
      throw Errors.conflict("Staff already exist — bootstrap is closed. Ask a superadmin to add you.");
    }
    const [staff] = await db
      .insert(staffUsers)
      .values({
        id: newId("staffUser"),
        email: body.email.toLowerCase(),
        name: body.name ?? null,
        passwordHash: hashPassword(body.password),
        role: "superadmin",
      })
      .returning();
    await writeStaffAudit({
      staffUserId: staff.id,
      action: "staff.bootstrap",
      targetType: "staff_user",
      targetId: staff.id,
      metadata: { email: staff.email },
      ip: req.ip,
    });
    return { staff: serializeStaff(staff) };
  });

  // --- Staff administration ----------------------------------------------
  async function activeSuperadmins(): Promise<number> {
    const [r] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(staffUsers)
      .where(and(eq(staffUsers.role, "superadmin"), isNull(staffUsers.deactivatedAt)));
    return r?.n ?? 0;
  }

  // The roster + audit are visible to any staff (accountability); changes need staff.manage.
  app.get("/v1/admin/staff", async (req) => {
    requireStaffPermission(await requireStaff(req), "staff.read");
    const rows = await db.select().from(staffUsers).orderBy(asc(staffUsers.createdAt));
    return { object: "list", data: rows.map(serializeStaff) };
  });

  const createStaffBody = z.object({
    email: z.string().email(),
    name: z.string().trim().min(1).max(120).optional(),
    role: z.enum(STAFF_ROLES),
    password: staffPassword.optional(),
  });
  app.post("/v1/admin/staff", async (req) => {
    const actor = await requireStaff(req);
    requireStaffPermission(actor, "staff.manage");
    const body = parse(createStaffBody, req.body);
    const email = body.email.toLowerCase();
    const [existing] = await db.select().from(staffUsers).where(eq(staffUsers.email, email)).limit(1);
    if (existing) throw Errors.conflict("A staff member with that email already exists.");
    const password = body.password ?? randomToken(); // generated when not supplied
    const [staff] = await db
      .insert(staffUsers)
      .values({
        id: newId("staffUser"),
        email,
        name: body.name ?? null,
        passwordHash: hashPassword(password),
        role: body.role,
      })
      .returning();
    await writeStaffAudit({
      staffUserId: actor.id,
      action: "staff.create",
      targetType: "staff_user",
      targetId: staff.id,
      metadata: { email, role: body.role },
      ip: req.ip,
    });
    // Surface the generated password ONCE (only when we generated it).
    return { staff: serializeStaff(staff), ...(body.password ? {} : { generated_password: password }) };
  });

  const updateStaffBody = z.object({
    name: z.string().trim().min(1).max(120).optional(),
    role: z.enum(STAFF_ROLES).optional(),
  });
  app.patch("/v1/admin/staff/:id", async (req) => {
    const actor = await requireStaff(req);
    requireStaffPermission(actor, "staff.manage");
    const { id } = req.params as { id: string };
    const body = parse(updateStaffBody, req.body);
    const [target] = await db.select().from(staffUsers).where(eq(staffUsers.id, id)).limit(1);
    if (!target) throw Errors.notFound("Staff member not found.");
    if (body.role && body.role !== target.role) {
      if (target.id === actor.id) throw Errors.badRequest("You can't change your own role.");
      if (target.role === "superadmin" && (await activeSuperadmins()) <= 1) {
        throw Errors.badRequest("Can't demote the last superadmin.");
      }
    }
    const [updated] = await db
      .update(staffUsers)
      .set({ name: body.name ?? target.name, role: body.role ?? target.role, updatedAt: new Date() })
      .where(eq(staffUsers.id, id))
      .returning();
    await writeStaffAudit({
      staffUserId: actor.id,
      action: "staff.update",
      targetType: "staff_user",
      targetId: id,
      metadata: { name: body.name, role: body.role },
      ip: req.ip,
    });
    return serializeStaff(updated);
  });

  app.post("/v1/admin/staff/:id/deactivate", async (req) => {
    const actor = await requireStaff(req);
    requireStaffPermission(actor, "staff.manage");
    const { id } = req.params as { id: string };
    if (id === actor.id) throw Errors.badRequest("You can't deactivate yourself.");
    const [target] = await db.select().from(staffUsers).where(eq(staffUsers.id, id)).limit(1);
    if (!target) throw Errors.notFound("Staff member not found.");
    if (target.deactivatedAt) return serializeStaff(target);
    if (target.role === "superadmin" && (await activeSuperadmins()) <= 1) {
      throw Errors.badRequest("Can't deactivate the last superadmin.");
    }
    const [updated] = await db
      .update(staffUsers)
      .set({ deactivatedAt: new Date(), updatedAt: new Date() })
      .where(eq(staffUsers.id, id))
      .returning();
    await deleteStaffSessionsFor(id); // cut their access immediately
    await writeStaffAudit({
      staffUserId: actor.id,
      action: "staff.deactivate",
      targetType: "staff_user",
      targetId: id,
      metadata: { email: target.email },
      ip: req.ip,
    });
    return serializeStaff(updated);
  });

  app.post("/v1/admin/staff/:id/reactivate", async (req) => {
    const actor = await requireStaff(req);
    requireStaffPermission(actor, "staff.manage");
    const { id } = req.params as { id: string };
    const [updated] = await db
      .update(staffUsers)
      .set({ deactivatedAt: null, updatedAt: new Date() })
      .where(eq(staffUsers.id, id))
      .returning();
    if (!updated) throw Errors.notFound("Staff member not found.");
    await writeStaffAudit({
      staffUserId: actor.id,
      action: "staff.reactivate",
      targetType: "staff_user",
      targetId: id,
      metadata: { email: updated.email },
      ip: req.ip,
    });
    return serializeStaff(updated);
  });

  app.post("/v1/admin/staff/:id/reset-password", async (req) => {
    const actor = await requireStaff(req);
    requireStaffPermission(actor, "staff.manage");
    const { id } = req.params as { id: string };
    const [target] = await db.select().from(staffUsers).where(eq(staffUsers.id, id)).limit(1);
    if (!target) throw Errors.notFound("Staff member not found.");
    const password = randomToken();
    await db.update(staffUsers).set({ passwordHash: hashPassword(password), updatedAt: new Date() }).where(eq(staffUsers.id, id));
    await deleteStaffSessionsFor(id); // force re-login with the new password
    await writeStaffAudit({
      staffUserId: actor.id,
      action: "staff.reset_password",
      targetType: "staff_user",
      targetId: id,
      metadata: { email: target.email },
      ip: req.ip,
    });
    return { staff: serializeStaff(target), generated_password: password };
  });

  // Append-only staff action log — accountability across the team.
  app.get("/v1/admin/staff-audit", async (req) => {
    requireStaffPermission(await requireStaff(req), "staff.read");
    const rows = await db
      .select({ a: staffAudit, email: staffUsers.email })
      .from(staffAudit)
      .leftJoin(staffUsers, eq(staffUsers.id, staffAudit.staffUserId))
      .orderBy(desc(staffAudit.createdAt))
      .limit(100);
    return {
      object: "list",
      data: rows.map((r) => ({
        object: "staff_audit",
        id: r.a.id,
        actor_email: r.email,
        action: r.a.action,
        target_type: r.a.targetType,
        target_id: r.a.targetId,
        metadata: r.a.metadata,
        ip: r.a.ip,
        created_at: r.a.createdAt,
      })),
    };
  });

  // --- Cross-org directory (CRM) ------------------------------------------
  app.get("/v1/admin/orgs", async (req) => {
    await requireStaff(req);
    // Not our own account. rootmail is a tenant of rootmail — that org exists so
    // we can reach customers with the product we sell — but it is not a customer
    // and must not appear in the customer directory.
    const orgs = await db
      .select()
      .from(organizations)
      .where(eq(organizations.isInternal, false))
      .orderBy(desc(organizations.createdAt))
      .limit(200);
    const ids = orgs.map((o) => o.id);

    const memberCounts = ids.length
      ? await db
          .select({ orgId: memberships.organizationId, n: sql<number>`count(*)::int` })
          .from(memberships)
          .where(inArray(memberships.organizationId, ids))
          .groupBy(memberships.organizationId)
      : [];
    const usage = ids.length
      ? await db
          .select({ orgId: usageRecords.organizationId, sent: usageRecords.emailsSent })
          .from(usageRecords)
          .where(and(inArray(usageRecords.organizationId, ids), eq(usageRecords.period, currentPeriod())))
      : [];
    const mc = new Map(memberCounts.map((r) => [r.orgId, r.n]));
    const uc = new Map(usage.map((r) => [r.orgId, r.sent]));

    const agreed = ids.length
      ? await db.select().from(customPlans).where(and(inArray(customPlans.organizationId, ids), eq(customPlans.active, true)))
      : [];
    const agreedBy = new Map(agreed.map((c) => [c.organizationId, c]));

    return {
      object: "list",
      data: orgs.map((o) => ({
        object: "org_summary",
        id: o.id,
        name: o.name,
        slug: o.slug,
        standing: resolveEntitlements(o, { custom: agreedBy.get(o.id) }).standing,
        past_due_since: o.pastDueSince,
        members: mc.get(o.id) ?? 0,
        usage_this_period: uc.get(o.id) ?? 0,
        created_at: o.createdAt,
      })),
    };
  });

  /**
   * What WE have sent this customer, and how it landed.
   *
   * The admin console is the bridge, not a second sender. rootmail reaches its
   * customers through rootmail, so this reads out of our own workspace — the
   * same messages, statuses and contact any customer sees for their own sends —
   * and hands back the ids the dashboard needs to open the real thing. It has
   * no compose, no send, and no template of its own on purpose: the moment
   * staff can mail from here, we are maintaining two email products and only
   * one of them gets the deliverability work.
   */
  app.get("/v1/admin/orgs/:id/outreach", async (req) => {
    const staff = await requireStaff(req);
    void staff;
    const { id } = req.params as { id: string };
    const [org] = await db.select().from(organizations).where(eq(organizations.id, id)).limit(1);
    if (!org) throw Errors.notFound("Organization not found");

    const [owner] = await db
      .select({ email: users.email, name: users.name })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.organizationId, id), eq(memberships.role, "owner")))
      .limit(1);

    const { workspaceId } = await ensureInternalAccount();
    const email = owner?.email?.toLowerCase() ?? null;
    if (!email) {
      return { object: "customer_outreach", contact: null, messages: [], workspace_id: workspaceId };
    }

    // Their contact in OUR audience — the thing a campaign would actually reach.
    const [contact] = await db
      .select({ id: contacts.id, status: contacts.status, tags: contacts.tags, metadata: contacts.metadata })
      .from(contacts)
      .where(
        and(
          eq(contacts.workspaceId, workspaceId),
          isNull(contacts.subTenantId),
          eq(contacts.email, email),
        ),
      )
      .limit(1);

    const sent = await db
      .select({
        id: messages.id,
        subject: messages.subject,
        status: messages.status,
        metadata: messages.metadata,
        created_at: messages.createdAt,
        error: messages.error,
      })
      .from(messages)
      .where(and(eq(messages.workspaceId, workspaceId), eq(messages.toEmail, email)))
      .orderBy(desc(messages.createdAt))
      .limit(25);

    // Suppressions in OUR workspace: why a customer may have stopped hearing
    // from us. Security mail still reaches them — see SYSTEM_MAIL_CLASSES.
    const supp = await db
      .select({ reason: suppressions.reason, created_at: suppressions.createdAt })
      .from(suppressions)
      .where(and(eq(suppressions.workspaceId, workspaceId), eq(suppressions.email, email)));

    return {
      object: "customer_outreach",
      workspace_id: workspaceId,
      email,
      contact: contact
        ? {
            id: contact.id,
            status: contact.status,
            tags: contact.tags,
            traits: contact.metadata,
          }
        : null,
      suppressions: supp.map((r) => ({ reason: r.reason, created_at: r.created_at.toISOString() })),
      messages: sent.map((m) => ({
        id: m.id,
        subject: m.subject,
        status: m.status,
        kind: (m.metadata as { platform_mail_class?: string } | null)?.platform_mail_class ?? null,
        // Opens are audit-derived in this product, not a column here — so this
        // reports delivery only rather than inventing an engagement signal.
        error: m.error,
        created_at: m.created_at.toISOString(),
      })),
    };
  });

  app.get("/v1/admin/orgs/:id", async (req) => {
    await requireStaff(req);
    const { id } = req.params as { id: string };
    const [org] = await db.select().from(organizations).where(eq(organizations.id, id)).limit(1);
    if (!org) throw Errors.notFound("Organization not found");

    const ws = await db
      .select({ id: workspaces.id, name: workspaces.name, environment: workspaces.environment })
      .from(workspaces)
      .where(eq(workspaces.organizationId, id));
    const wsIds = ws.map((w) => w.id);

    const members = await db
      .select({ user_id: users.id, email: users.email, name: users.name, role: memberships.role })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.organizationId, id));

    const [usg] = await db
      .select({ sent: usageRecords.emailsSent })
      .from(usageRecords)
      .where(and(eq(usageRecords.organizationId, id), eq(usageRecords.period, currentPeriod())))
      .limit(1);
    const [msgCount] = wsIds.length
      ? await db.select({ n: sql<number>`count(*)::int` }).from(messages).where(inArray(messages.workspaceId, wsIds))
      : [{ n: 0 }];
    const [tenantCount] = wsIds.length
      ? await db.select({ n: sql<number>`count(*)::int` }).from(subTenants).where(inArray(subTenants.workspaceId, wsIds))
      : [{ n: 0 }];

    const [customPlan] = await db
      .select()
      .from(customPlans)
      .where(eq(customPlans.organizationId, id))
      .limit(1);

    const [state, order] = await Promise.all([usageState(org), currentOrder(org)]);
    const bill = billFor(
      { blocks: order.blocks, people: order.people, clients: state.clients, extras: order.extras, route: order.route },
      order.interval,
    );

    return {
      object: "org_detail",
      id: org.id,
      name: org.name,
      slug: org.slug,
      standing: state.entitlements.standing,
      postal_address: org.postalAddress ?? null,
      data_region: org.dataRegion,
      dedicated_ip_status: org.dedicatedIpStatus,
      dedicated_ip_address: org.dedicatedIpAddress,
      dedicated_ip_config_set: org.dedicatedIpConfigSet,
      reply_domain: org.replyDomain,
      reply_domain_status: org.replyDomainStatus,
      reply_domain_verified: org.replyDomainVerifiedAt != null,
      created_at: org.createdAt,
      workspaces: ws,
      members,
      usage_this_period: usg?.sent ?? 0,
      total_messages: msgCount?.n ?? 0,
      sub_tenants: tenantCount?.n ?? 0,
      custom_plan: customPlan ? serializeCustomPlan(customPlan) : null,
      // What they bought, what it costs, what they may do and what they've used.
      billing: {
        interval: order.interval,
        route: order.route,
        blocks: order.blocks,
        people: order.people,
        extras: order.extras,
        lines: bill.lines,
        cents: bill.cents,
        price_version: org.priceVersion,
        paid_since: org.paidSince,
        renews_at: org.currentPeriodEnd,
        past_due_since: org.pastDueSince,
        pending: org.pendingOrder,
        spending_limit_cents: org.spendingLimitCents,
        limit_overrides: org.limitOverrides,
        provider: org.billingProvider,
        customer_id: org.billingCustomerId,
        subscription_id: org.billingSubscriptionId,
      },
      limits: state.entitlements,
      usage: {
        ...state.usage,
        people: state.people,
        clients: state.clients,
        members: state.members,
        extra_emails: state.extraEmails,
        extra_cents: state.extraCents,
      },
    };
  });

  // --- Support inspection (read-only) -------------------------------------
  const msgQuery = z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) });

  app.get("/v1/admin/orgs/:id/messages", async (req) => {
    await requireStaff(req);
    const { id } = req.params as { id: string };
    const { limit } = parse(msgQuery, req.query);
    const ws = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.organizationId, id));
    const wsIds = ws.map((w) => w.id);
    if (wsIds.length === 0) return { object: "list", data: [] };
    const rows = await db
      .select()
      .from(messages)
      .where(inArray(messages.workspaceId, wsIds))
      .orderBy(desc(messages.createdAt))
      .limit(limit);
    return { object: "list", data: rows.map(slimMessage) };
  });

  // Inspect any message + its full audit trail (cross-org). Read-only.
  app.get("/v1/admin/messages/:id", async (req) => {
    await requireStaff(req);
    const { id } = req.params as { id: string };
    const [message] = await db.select().from(messages).where(eq(messages.id, id)).limit(1);
    if (!message) throw Errors.notFound("Message not found");

    let organization: { id: string; name: string } | null = null;
    if (message.workspaceId) {
      const [w] = await db
        .select({ orgId: workspaces.organizationId })
        .from(workspaces)
        .where(eq(workspaces.id, message.workspaceId))
        .limit(1);
      if (w) {
        const [o] = await db
          .select({ id: organizations.id, name: organizations.name })
          .from(organizations)
          .where(eq(organizations.id, w.orgId))
          .limit(1);
        organization = o ?? null;
      }
    }

    const trail = await db
      .select()
      .from(auditEntries)
      .where(eq(auditEntries.messageId, message.id))
      .orderBy(asc(auditEntries.occurredAt));

    return {
      ...slimMessage(message),
      from: message.fromName
        ? { name: message.fromName, email: message.fromEmail }
        : { email: message.fromEmail },
      reply_to: message.replyTo,
      content_hash: message.contentHash,
      provider: message.provider,
      provider_message_id: message.providerMessageId,
      error: message.error,
      organization,
      workspace_id: message.workspaceId,
      audit: trail.map(serializeAudit),
    };
  });

  // --- Suppression management (support tooling) ---------------------------
  app.get("/v1/admin/orgs/:id/suppressions", async (req) => {
    await requireStaff(req);
    const { id } = req.params as { id: string };
    const { limit } = parse(msgQuery, req.query);
    const ws = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.organizationId, id));
    const wsIds = ws.map((w) => w.id);
    if (wsIds.length === 0) return { object: "list", data: [] };
    const rows = await db
      .select()
      .from(suppressions)
      .where(inArray(suppressions.workspaceId, wsIds))
      .orderBy(desc(suppressions.createdAt))
      .limit(limit);
    return {
      object: "list",
      data: rows.map((s) => ({
        object: "suppression",
        id: s.id,
        email: s.email,
        reason: s.reason,
        source: s.source,
        sub_tenant_id: s.subTenantId,
        created_at: s.createdAt,
      })),
    };
  });

  // Clear a suppression (e.g. a wrongly-bounced contact). Audited; role-gated.
  app.delete("/v1/admin/suppressions/:id", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "support.manage"); // superadmin auto-passes; readonly rejected
    const { id } = req.params as { id: string };
    const [row] = await db.select().from(suppressions).where(eq(suppressions.id, id)).limit(1);
    if (!row) throw Errors.notFound("Suppression not found");
    await db.delete(suppressions).where(eq(suppressions.id, id));
    await writeStaffAudit({
      staffUserId: staff.id,
      action: "suppression.clear",
      targetType: "suppression",
      targetId: id,
      metadata: { email: row.email, reason: row.reason },
      ip: req.ip,
    });
    return { object: "suppression", id, deleted: true };
  });

  /**
   * Open OUR workspace — rootmail, in the rootmail dashboard.
   *
   * Everything else in this build made rootmail a tenant of itself: the org, the
   * audience, the send path, the record. None of it made us ABLE to use it. The
   * internal org had zero members, so there was no way for a person to open the
   * dashboard and be rootmail — only code could reach it. A product we cannot
   * open is not a product we are dogfooding.
   *
   * A staff member gets a real user + membership in the internal org, and then
   * the ordinary customer dashboard. Not a special staff view of it: THE
   * dashboard, the one customers use, with campaigns, templates, deliverability
   * and Replies exactly as shipped. If it is awkward for us it is awkward for
   * them, which is the entire point.
   *
   * A real membership rather than impersonation, deliberately: we are not
   * pretending to be a customer, we ARE the account. The handoff reuses the
   * impersonation code path only for its safety properties — one-time, 60s,
   * never a token in a URL — and stamps the staff id so every action inside is
   * attributable to a person.
   *
   * ── THE IDENTITY MUST NOT BE A CUSTOMER ACCOUNT ─────────────────────────────
   * This first shipped keyed on `staff.email`, reusing whatever `users` row had
   * that address. Staff are people who also have their own rootmail accounts, so
   * for the first person through the door it found their CUSTOMER account and
   * hung a `rootmail-hq` membership on it. Two failures, both bad:
   *
   *   1. It leaked. That membership outlives the handoff, so their ordinary
   *      sign-in — password or Google — carried access to our internal
   *      workspace, reachable from the workspace switcher with no `announce.send`
   *      check and nothing in the staff audit log. The gated door became optional.
   *   2. It landed wrong. The session picks its active workspace with
   *      `workspaces.find(w => w.environment === "live")` across every org the
   *      identity belongs to, unordered — so it opened their own Production
   *      workspace, showing an empty audience while our own held 12 customers.
   *
   * The identity is therefore keyed to the STAFF ID, at a domain that cannot
   * exist: `.invalid` is reserved by RFC 2606, so no mailbox can receive there,
   * no signup can verify it, and no OAuth provider can ever assert it. A staff
   * identity and a customer identity can never again be the same row.
   *
   * Gated on `announce.send`, which is the honest gate: being inside this
   * workspace IS the ability to email every customer we have. Superadmin holds
   * it today; it is the permission to grant a marketer, not a support seat.
   */
  /**
   * The dashboard identity for a staff member, at an address that cannot exist.
   *
   * `.invalid` is reserved by RFC 2606 — no mailbox can receive there, no
   * signup can verify it, no OAuth provider can assert it. That is the whole
   * point: a staff identity and a customer identity must never be able to
   * collide into one `users` row, whatever address the person actually uses.
   */
  function staffIdentityEmail(staffId: string): string {
    return `${staffId}@staff.rootmail.invalid`.toLowerCase();
  }

  app.post("/v1/admin/internal/open", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "announce.send");

    const { organizationId, workspaceId } = await ensureInternalAccount();

    // One identity per staff member, so the audit trail inside our own
    // workspace names a person rather than a shared "rootmail" login nobody
    // owns — but keyed to the STAFF ID at an unroutable domain, never to their
    // real address. See the block comment: keying on email adopted the staff
    // member's own customer account and leaked our workspace into it.
    const email = staffIdentityEmail(staff.id);
    let [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user) {
      [user] = await db
        .insert(users)
        .values({
          id: newId("user"),
          email,
          // The person's real name, so the dashboard and the audit read like a
          // human was here — it is only the ADDRESS that must be synthetic.
          name: staff.name ?? staff.email,
          // No password: this identity is reachable only through this
          // staff-gated door, never by signing in.
          passwordHash: null,
          emailVerifiedAt: new Date(),
        })
        .returning();
    }

    const [existing] = await db
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.userId, user.id), eq(memberships.organizationId, organizationId)))
      .limit(1);
    if (!existing) {
      await db.insert(memberships).values({
        id: newId("membership"),
        userId: user.id,
        organizationId,
        role: "admin",
      });
    }

    const { token: code, hash } = generateSessionToken();
    const expiresAt = new Date(Date.now() + 60_000);
    await db.insert(impersonationGrants).values({
      id: newId("impersonationGrant"),
      codeHash: hash,
      staffUserId: staff.id,
      targetUserId: user.id,
      // Land in OUR workspace explicitly. Leaving this to the session's default
      // is what opened the wrong account: it scans every workspace the identity
      // can reach and takes the first live one, in no defined order.
      workspaceId,
      expiresAt,
    });
    await writeStaffAudit({
      staffUserId: staff.id,
      action: "internal.open",
      targetType: "organization",
      targetId: organizationId,
      metadata: { workspace_id: workspaceId },
      ip: req.ip,
    });
    return { code, expires_at: expiresAt, workspace_id: workspaceId };
  });

  /**
   * Our own account, summarised — read from OUR workspace with OUR own tables.
   *
   * Deliberately thin. Everything here is also visible in the dashboard, which
   * is the point: this is the bridge's dashboard-shaped preview, not a second
   * analytics product. If a number is interesting the staff member opens the
   * real thing, where it has a page, a chart and a drill-down already.
   *
   * Readable by ANY staff role. Seeing that our own bounce rate is climbing is
   * not a privileged act; sending is (that stays on `announce.send`).
   */
  app.get("/v1/admin/internal/summary", async (req) => {
    await requireStaff(req);
    const { organizationId, workspaceId } = await ensureInternalAccount();
    const since = new Date(Date.now() - 30 * 86_400_000);

    // Our own compliance gaps, held to the standard we hold customers to. The
    // postal address is deliberately NOT invented at bootstrap: CAN-SPAM wants
    // a real one, so a placeholder would be worse than the empty state — it
    // would look satisfied while shipping a false address on every footer.
    const [self] = await db
      .select({ postalAddress: organizations.postalAddress })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);

    const [audience] = await db
      .select({
        total: sql<number>`count(*)::int`,
        active: sql<number>`count(*) FILTER (WHERE ${contacts.status} = 'active')::int`,
      })
      .from(contacts)
      .where(and(eq(contacts.workspaceId, workspaceId), isNull(contacts.subTenantId)));

    // Grouped in SQL rather than counted per status in a loop — one round trip,
    // and a status we add later shows up without editing this.
    const byStatus = await db
      .select({ status: messages.status, n: sql<number>`count(*)::int` })
      .from(messages)
      // Our own test sends are excluded here for the same reason a customer's
      // are excluded from theirs: a bounce we asked SES to produce is not a
      // deliverability problem. Dogfooding means our numbers obey our rules.
      .where(and(eq(messages.workspaceId, workspaceId), gte(messages.createdAt, since), ...realSendsOnly()))
      .groupBy(messages.status);

    // Counted, not blended — so "we ran tests" stays visible without ever
    // moving a rate.
    const [testSends] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(messages)
      .where(and(eq(messages.workspaceId, workspaceId), gte(messages.createdAt, since), testSendsOnly()));

    const [suppressed] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(suppressions)
      .where(eq(suppressions.workspaceId, workspaceId));

    const [openThreads] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(threads)
      .where(and(eq(threads.workspaceId, workspaceId), eq(threads.status, "open")));

    const recent = await db
      .select({
        id: messages.id,
        subject: messages.subject,
        toEmail: messages.toEmail,
        status: messages.status,
        metadata: messages.metadata,
        createdAt: messages.createdAt,
      })
      .from(messages)
      .where(eq(messages.workspaceId, workspaceId))
      .orderBy(desc(messages.createdAt))
      .limit(8);

    const counts = Object.fromEntries(byStatus.map((r) => [r.status, r.n]));
    const sent30d = byStatus.reduce((a, r) => a + r.n, 0);

    return {
      object: "internal_summary",
      organization_id: organizationId,
      workspace_id: workspaceId,
      audience: { total: audience?.total ?? 0, active: audience?.active ?? 0 },
      suppressed: suppressed?.n ?? 0,
      open_threads: openThreads?.n ?? 0,
      postal_address: self?.postalAddress ?? null,
      sends_30d: {
        total: sent30d,
        sent: (counts.sent ?? 0) + (counts.delivered ?? 0),
        bounced: counts.bounced ?? 0,
        complained: counts.complained ?? 0,
        suppressed: counts.suppressed ?? 0,
        failed: counts.failed ?? 0,
        /** Test sends in the window. Excluded from every figure above. */
        tests: testSends?.n ?? 0,
      },
      recent: recent.map((m) => ({
        id: m.id,
        subject: m.subject,
        to_email: m.toEmail,
        status: m.status,
        kind: (m.metadata as Record<string, unknown>)?.platform_mail_class ?? null,
        created_at: m.createdAt.toISOString(),
      })),
    };
  });

  // --- Impersonation (support/superadmin only) ----------------------------
  // Mints a ONE-TIME, 60s handoff code. The dashboard exchanges it for a
  // short-lived, impersonation-marked customer session — the session token
  // never travels in a URL. Every grant is written to the staff audit log.
  app.post("/v1/admin/users/:userId/impersonate", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "support.manage"); // superadmin auto-passes; readonly is rejected
    const { userId } = req.params as { userId: string };
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) throw Errors.notFound("User not found");

    const { token: code, hash } = generateSessionToken();
    const expiresAt = new Date(Date.now() + 60_000);
    await db.insert(impersonationGrants).values({
      id: newId("impersonationGrant"),
      codeHash: hash,
      staffUserId: staff.id,
      targetUserId: userId,
      expiresAt,
    });
    await writeStaffAudit({
      staffUserId: staff.id,
      action: "impersonate.grant",
      targetType: "user",
      targetId: userId,
      metadata: { email: user.email },
      ip: req.ip,
    });
    return { code, expires_at: expiresAt };
  });

  // --- Platform analytics (read-only) -------------------------------------
  app.get("/v1/admin/analytics", async (req) => {
    await requireStaff(req);
    const period = currentPeriod();

    // Revenue is what each account's own order costs on the price list, plus the
    // prices agreed with staff. Our own account pays nothing, so counting it
    // would report a lower average than we really have.
    const orgRows = await db
      .select()
      .from(organizations)
      .where(eq(organizations.isInternal, false));
    const activeCustom = await db.select().from(customPlans).where(eq(customPlans.active, true));
    const customByOrg = new Map(activeCustom.map((c) => [c.organizationId, c]));
    const extrasByOrg = new Map(
      await Promise.all(
        orgRows.filter((o) => o.billingSubscriptionId).map(async (o) => [o.id, await extrasForOrg(o.id)] as const),
      ),
    );

    /** Monthly dollars. A yearly customer counts as ten months over twelve. */
    const monthlyFrom = (o: Organization) => {
      const c = customByOrg.get(o.id);
      const share = o.billingInterval === "year" ? 10 / 12 : 1;
      const extras = extrasByOrg.get(o.id) ?? {};
      const emails = c ? 0 : (emailCents(o.transactionalBlocks, o.billingRoute) * share) / 100;
      const people = c ? 0 : (peopleCents(o.marketingContacts, o.billingRoute) * share) / 100;
      const clients = c ? 0 : (o.billedClients * CLIENT_CENTS * share) / 100;
      const extra = (EXTRA_IDS.reduce((sum, id) => sum + (extras[id] ?? 0) * EXTRAS[id].cents, 0) * share) / 100;
      const agreed = c ? (c.interval === "year" ? c.priceCents / 12 : c.priceCents) / 100 : 0;
      return { emails, people, clients, extras: extra, agreed, total: emails + people + clients + extra + agreed };
    };

    let totalOrgs = 0;
    let paidOrgs = 0;
    let mrr = 0;
    const stream = { emails: 0, people: 0, clients: 0, extras: 0, agreed: 0 };
    const mix = { free: 0, emails: 0, people: 0, both: 0, agreed: 0 };
    for (const o of orgRows) {
      totalOrgs++;
      const m = monthlyFrom(o);
      if (m.total > 0) paidOrgs++;
      mrr += m.total;
      for (const k of Object.keys(stream) as (keyof typeof stream)[]) stream[k] += m[k];
      if (m.agreed > 0) mix.agreed++;
      else if (m.emails > 0 && m.people > 0) mix.both++;
      else if (m.emails > 0) mix.emails++;
      else if (m.people > 0) mix.people++;
      else mix.free++;
    }

    // Emails past people's plans so far this month.
    const overThisMonth = await db
      .select({ sent: usageRecords.emailsSent, included: usageRecords.emailsIncluded })
      .from(usageRecords)
      .where(and(eq(usageRecords.period, period), gt(usageRecords.emailsIncluded, 0), gt(usageRecords.emailsSent, usageRecords.emailsIncluded)));
    const extraEmailRevenue = overThisMonth.reduce((sum, u) => sum + extraEmailCents(u.sent - u.included), 0) / 100;

    // What decides whether a price moves (docs page 6, "How a price changes").
    const reached = await db
      .selectDistinct({ id: usageRecords.organizationId })
      .from(usageRecords)
      .innerJoin(organizations, eq(organizations.id, usageRecords.organizationId))
      .where(
        and(
          eq(organizations.isInternal, false),
          eq(organizations.isBeta, false),
          sql`(${usageRecords.emailsSent} >= ${FREE_LIMITS.emails} or ${usageRecords.marketingSent} >= ${FREE_LIMITS.marketingEmails})`,
        ),
      );
    const reachedIds = new Set(reached.map((r) => r.id));
    const everPaid = orgRows.filter((o) => o.paidSince !== null);
    const [questions] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(leads)
      .where(gte(leads.createdAt, new Date(Date.now() - 30 * 86_400_000)));
    const priceSignals = {
      free_accounts_at_a_limit: reachedIds.size,
      of_those_upgraded: everPaid.filter((o) => reachedIds.has(o.id)).length,
      ever_paid: everPaid.length,
      stopped_paying: everPaid.filter((o) => o.planStatus === "canceled").length,
      sales_questions_30_days: questions?.n ?? 0,
    };

    // MRR trend (estimate) — current MRR accumulated by signup month, last 6
    // months. Approximate (uses today's holdings, excludes churn) but shows the
    // growth trajectory without historical snapshots.
    const nowD = new Date();
    const mrrTrend: { period: string; mrr: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const m = new Date(Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth() - i, 1));
      const nextMonth = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1));
      const key = `${m.getUTCFullYear()}-${String(m.getUTCMonth() + 1).padStart(2, "0")}`;
      let sum = 0;
      for (const o of orgRows) {
        if (o.createdAt < nextMonth) sum += monthlyFrom(o).total;
      }
      mrrTrend.push({ period: key, mrr: Math.round(sum) });
    }
    const arpa = paidOrgs > 0 ? Math.round(mrr / paidOrgs) : 0;

    // Email + AI volume this period.
    const [vol] = await db
      .select({
        emails: sql<number>`coalesce(sum(${usageRecords.emailsSent}),0)::int`,
        ai: sql<number>`coalesce(sum(${usageRecords.aiCreditsUsed}),0)::int`,
      })
      .from(usageRecords)
      .where(eq(usageRecords.period, period));

    // Volume trend — last 6 periods, oldest first for charting.
    const trendDesc = await db
      .select({
        period: usageRecords.period,
        emails: sql<number>`coalesce(sum(${usageRecords.emailsSent}),0)::int`,
      })
      .from(usageRecords)
      .groupBy(usageRecords.period)
      .orderBy(desc(usageRecords.period))
      .limit(6);

    // Deliverability — status breakdown of real (non-sandbox) messages.
    const statusRows = await db
      .select({ status: messages.status, n: sql<number>`count(*)::int` })
      .from(messages)
      // `sandbox = false` was not enough: test recipients are a LIVE-mode
      // feature (that is the point — they prove real delivery), so bounce and
      // complaint scenarios were landing in the platform-wide rate staff read
      // to judge whether anything is wrong.
      .where(and(eq(messages.sandbox, false), ...realSendsOnly()))
      .groupBy(messages.status);

    const [platformTests] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(messages)
      .where(and(eq(messages.sandbox, false), testSendsOnly()));
    const byStatus: Record<string, number> = {};
    let totalMsgs = 0;
    for (const s of statusRows) {
      byStatus[s.status] = s.n;
      totalMsgs += s.n;
    }
    const rate = (n: number) => (totalMsgs > 0 ? Math.round((n / totalMsgs) * 1000) / 10 : 0);

    // Growth — new orgs in the last 30 days vs the prior 30.
    const now = Date.now();
    const d30 = new Date(now - 30 * 86_400_000);
    const d60 = new Date(now - 60 * 86_400_000);
    // Our own org was created once, on the day we bootstrapped it. Left in, it
    // would read as a signup and put a phantom +1 in that month's growth.
    const [g] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(organizations)
      .where(and(eq(organizations.isInternal, false), gte(organizations.createdAt, d30)));
    const [gp] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(organizations)
      .where(
        and(
          eq(organizations.isInternal, false),
          gte(organizations.createdAt, d60),
          lt(organizations.createdAt, d30),
        ),
      );
    const new30 = g?.n ?? 0;
    const prev30 = gp?.n ?? 0;

    return {
      object: "admin_analytics",
      period,
      orgs: { total: totalOrgs, paid: paidOrgs, mix },
      revenue: {
        currency: "usd",
        mrr_estimate: Math.round(mrr),
        by_stream: Object.fromEntries(Object.entries(stream).map(([k, v]) => [k, Math.round(v)])),
        extra_emails: Math.round(extraEmailRevenue),
        arr: Math.round(mrr) * 12,
        arpa,
        trend: mrrTrend,
      },
      price_signals: priceSignals,
      volume: { emails_this_period: vol?.emails ?? 0, trend: trendDesc.reverse() },
      deliverability: {
        total: totalMsgs,
        by_status: byStatus,
        delivered_rate: rate(byStatus.delivered ?? 0),
        bounce_rate: rate(byStatus.bounced ?? 0),
        complaint_rate: rate(byStatus.complained ?? 0),
        /** Deliberate test sends, excluded from `total` and every rate above. */
        tests_excluded: platformTests?.n ?? 0,
      },
      ai: { credits_this_period: vol?.ai ?? 0 },
      growth: {
        new_orgs_30d: new30,
        prev_30d: prev30,
        change_pct: prev30 > 0 ? Math.round(((new30 - prev30) / prev30) * 1000) / 10 : null,
      },
    };
  });

  // --- Billing ops --------------------------------------------------------
  // An account's invoices, read from the payment provider now.
  app.get("/v1/admin/orgs/:id/billing", async (req) => {
    await requireStaff(req);
    const { id } = req.params as { id: string };
    const [org] = await db.select().from(organizations).where(eq(organizations.id, id)).limit(1);
    if (!org) throw Errors.notFound("Organization not found");
    const invoices = org.billingCustomerId ? await billingProvider().invoices(org.billingCustomerId) : [];
    return {
      object: "admin_billing" as const,
      invoices: invoices.map((i) => ({
        id: i.id, number: i.number, status: i.status, cents: i.cents, currency: i.currency, created_at: i.createdAt, url: i.url,
      })),
    };
  });

  // Raise a guard against abuse for one account, at no charge.
  app.patch("/v1/admin/orgs/:id/limits", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "commerce.manage");
    const { id } = req.params as { id: string };
    const b = parse(
      z.object({ members: z.number().int().min(1).max(10_000).optional(), workspaces: z.number().int().min(1).max(10_000).optional() }),
      req.body,
    );
    const [org] = await db.update(organizations).set({ limitOverrides: b, updatedAt: new Date() }).where(eq(organizations.id, id)).returning();
    if (!org) throw Errors.notFound("Organization not found");
    await writeStaffAudit({ staffUserId: staff.id, action: "limits.update", targetType: "organization", targetId: id, metadata: b, ip: req.ip });
    return { object: "limits" as const, limit_overrides: org.limitOverrides };
  });

  // Grant a goodwill credit, taken off the next invoice. Money action →
  // superadmin only, and audited.
  const creditBody = z.object({
    amount_cents: z.coerce.number().int().min(1).max(1_000_000),
    reason: z.string().max(500).optional(),
  });
  app.post("/v1/admin/orgs/:id/credit", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "commerce.manage"); // superadmin only (no other role passes)
    const { id } = req.params as { id: string };
    const { amount_cents, reason } = parse(creditBody, req.body);
    const [org] = await db.select().from(organizations).where(eq(organizations.id, id)).limit(1);
    if (!org) throw Errors.notFound("Organization not found");
    const stripe = stripeClient();
    if (!stripe || !org.billingCustomerId) {
      throw Errors.badRequest("This org has no Stripe customer to credit.");
    }
    // Negative balance delta = a credit applied to future invoices.
    await stripe.customers.createBalanceTransaction(org.billingCustomerId, {
      amount: -amount_cents,
      currency: "usd",
      description: reason ? `Goodwill credit: ${reason}` : "Goodwill credit (staff)",
    });
    await writeStaffAudit({
      staffUserId: staff.id,
      action: "billing.credit",
      targetType: "organization",
      targetId: id,
      metadata: { amount_cents, reason: reason ?? null },
      ip: req.ip,
    });
    return { object: "credit", amount_cents, applied: true };
  });

  // Fulfillment queue: things a customer bought that need staff to set up by
  // hand. Today that's dedicated IPs (bought → "requested" → staff assign the
  // real SES IP + flip to active). Surfaced on the admin overview so requests
  // don't sit unseen inside one org's detail page.
  app.get("/v1/admin/provisioning", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "staff.read");
    const rows = await db
      .select({ id: organizations.id, name: organizations.name, since: organizations.updatedAt })
      .from(organizations)
      .where(eq(organizations.dedicatedIpStatus, "requested"))
      .orderBy(asc(organizations.updatedAt));

    // Branded reply domains awaiting our SES receipt-rule provisioning. Staff see
    // the domain + whether the customer's DNS is verified (ready to activate).
    const replyRows = await db
      .select({
        id: organizations.id,
        name: organizations.name,
        domain: organizations.replyDomain,
        verifiedAt: organizations.replyDomainVerifiedAt,
        since: organizations.updatedAt,
      })
      .from(organizations)
      .where(eq(organizations.replyDomainStatus, "pending"))
      .orderBy(asc(organizations.updatedAt));

    return {
      object: "provisioning_queue",
      dedicated_ip: rows.map((r) => ({ org_id: r.id, org_name: r.name, since: r.since.toISOString() })),
      reply_domain: replyRows.map((r) => ({
        org_id: r.id,
        org_name: r.name,
        domain: r.domain,
        dns_verified: r.verifiedAt != null,
        since: r.since.toISOString(),
      })),
    };
  });

  // The stop-switch. The endpoint that was missing when a provider forwards a
  // phishing complaint and the honest answer was "we will run an UPDATE".
  //
  // Deliberately requires a reason: a suspension nobody can explain later is one
  // nobody can defend, or lift with confidence.
  app.post("/v1/admin/orgs/:id/sending", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "support.manage");
    const { id } = req.params as { id: string };
    const b = parse(
      z.object({ suspended: z.boolean(), reason: z.string().min(3).max(500).optional() }),
      req.body,
    );
    if (b.suspended && !b.reason?.trim()) {
      throw Errors.validation("Give a reason for the suspension — it is shown to the customer and kept on the record.");
    }

    const [org] = await db.select().from(organizations).where(eq(organizations.id, id)).limit(1);
    if (!org) throw Errors.notFound("Organization not found");

    const now = new Date();
    await db
      .update(organizations)
      .set({
        sendingSuspended: b.suspended,
        sendingSuspendedReason: b.suspended ? (b.reason ?? null) : null,
        sendingSuspendedAt: b.suspended ? now : null,
        updatedAt: now,
      })
      .where(eq(organizations.id, id));

    await writeStaffAudit({
      staffUserId: staff.id,
      action: b.suspended ? "org.sending_suspended" : "org.sending_restored",
      targetType: "organization",
      targetId: id,
      metadata: { reason: b.reason ?? null },
    });

    return { object: "organization", id, sending_suspended: b.suspended, reason: b.reason ?? null };
  });

  // A third pause in a month is ours to lift, after looking at the list with them.
  app.post("/v1/admin/workspaces/:id/resume", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "support.manage");
    const { id } = req.params as { id: string };
    const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, id)).limit(1);
    if (!ws) throw Errors.notFound("Workspace not found");
    await resumeWorkspace(ws, { actor: "staff", actorId: staff.id });
    await writeStaffAudit({
      staffUserId: staff.id,
      action: "workspace.sending_resumed",
      targetType: "workspace",
      targetId: id,
      metadata: { previous_reason: ws.reputationReason },
    });
    return { object: "workspace", id, reputation: { state: "ok" } };
  });

  // Staff-triggered dedicated-IP provisioning.
  //
  // The automation still exists — it is just no longer reachable by buying the
  // add-on. Purchase parks the org in the fulfilment queue above; a person opens
  // it, looks at what the account actually sends, and presses this. Same SES
  // calls, one human in front of them.
  app.post("/v1/admin/orgs/:id/dedicated-ip/provision", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "support.manage");
    const { id } = req.params as { id: string };

    const result = await autoProvisionDedicatedIp(id);

    await writeStaffAudit({
      staffUserId: staff.id,
      action: "dedicated_ip.provision",
      targetType: "organization",
      targetId: id,
      metadata: { ok: result.ok, detail: result.detail },
    });

    if (!result.ok) throw Errors.badRequest(result.detail ?? "Provisioning failed.");
    return { object: "dedicated_ip", org_id: id, provisioned: true, detail: result.detail };
  });

  // Dedicated-IP provisioning: staff move an org through requested → active once
  // the real SES dedicated IP exists, recording the address.
  app.patch("/v1/admin/orgs/:id/dedicated-ip", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "support.manage");
    const { id } = req.params as { id: string };
    const b = parse(
      z.object({
        status: z.enum(["none", "requested", "active"]),
        address: z.string().trim().max(64).nullable().optional(),
        // The SES configuration set bound to this org's dedicated IP pool. Only
        // when present + status active does the worker actually route through the
        // dedicated IP — so the add-on isn't "active" in billing but shared in fact.
        config_set: z.string().trim().max(128).nullable().optional(),
      }),
      req.body,
    );
    const [org] = await db
      .select({ id: organizations.id })
      .from(organizations)
      .where(eq(organizations.id, id))
      .limit(1);
    if (!org) throw Errors.notFound("Organization not found");
    const active = b.status === "active";
    const address = active ? (b.address ?? null) : null;
    const configSet = active ? (b.config_set?.trim() || null) : null;
    await db
      .update(organizations)
      .set({ dedicatedIpStatus: b.status, dedicatedIpAddress: address, dedicatedIpConfigSet: configSet, updatedAt: new Date() })
      .where(eq(organizations.id, id));
    await writeStaffAudit({
      staffUserId: staff.id,
      action: "dedicated_ip.update",
      targetType: "organization",
      targetId: id,
      metadata: { status: b.status, address, config_set: configSet },
      ip: req.ip,
    });
    return { object: "dedicated_ip", status: b.status, address, config_set: configSet };
  });

  // Reply-domain provisioning: staff flip an org to "active" once the SES receipt
  // rule for its verified reply subdomain exists (or back to pending/none). Only
  // then does reply-to start using the customer's own domain.
  app.patch("/v1/admin/orgs/:id/reply-domain", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "support.manage");
    const { id } = req.params as { id: string };
    const b = parse(z.object({ status: z.enum(["none", "pending", "active"]) }), req.body);
    const [org] = await db
      .select({ id: organizations.id, domain: organizations.replyDomain, verifiedAt: organizations.replyDomainVerifiedAt })
      .from(organizations)
      .where(eq(organizations.id, id))
      .limit(1);
    if (!org) throw Errors.notFound("Organization not found");
    if (b.status === "active" && (!org.domain || org.verifiedAt == null)) {
      throw Errors.badRequest("The reply domain must be added and DNS-verified before it can go active.");
    }
    await db
      .update(organizations)
      .set({
        replyDomainStatus: b.status,
        ...(b.status === "none" ? { replyDomain: null, replyDomainToken: null, replyDomainVerifiedAt: null } : {}),
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, id));
    await writeStaffAudit({
      staffUserId: staff.id,
      action: "reply_domain.update",
      targetType: "organization",
      targetId: id,
      metadata: { status: b.status, domain: org.domain },
      ip: req.ip,
    });
    return { object: "reply_domain", status: b.status, domain: b.status === "none" ? null : org.domain };
  });

  // --- The price list -----------------------------------------------------
  // Read only. Prices are decided on docs page 6 and written once in the code
  // (packages/core/src/pricing.ts), so no screen can quietly disagree with them.
  app.get("/v1/admin/price-list", async (req) => {
    await requireStaff(req);
    return { object: "price_list" as const, ...publicPriceList(), custom_floor_cents_per_1000: CUSTOM_FLOOR_CENTS_PER_1000 };
  });

  // --- Promotions (coupons + promo codes; Stripe-native) ------------------
  app.get("/v1/admin/promotions", async (req) => {
    await requireStaff(req);
    const stripe = stripeClient();
    if (!stripe) return { object: "list", data: [] };
    const codes = await stripe.promotionCodes.list({
      limit: 100,
      expand: ["data.promotion.coupon"],
    });
    return { object: "list", data: codes.data.map(serializePromo) };
  });

  const promoBody = z.object({
    code: z
      .string()
      .min(3)
      .max(40)
      .regex(/^[A-Za-z0-9_-]+$/, "Letters, numbers, - and _ only"),
    type: z.enum(["percent", "amount"]),
    value: z.coerce.number().positive(),
    duration: z.enum(["once", "repeating", "forever"]).default("once"),
    duration_in_months: z.coerce.number().int().positive().max(36).optional(),
    max_redemptions: z.coerce.number().int().positive().optional(),
  });
  // Create a coupon + a customer-facing promo code. Money lever → superadmin only,
  // audited. Redeemable immediately at checkout (allow_promotion_codes is on).
  app.post("/v1/admin/promotions", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "commerce.manage");
    const b = parse(promoBody, req.body);
    const stripe = stripeClient();
    if (!stripe) throw Errors.badRequest("Stripe isn't configured.");
    if (b.type === "percent" && b.value > 100) {
      throw Errors.badRequest("Percent discount can't exceed 100.");
    }

    const coupon = await stripe.coupons.create({
      name: b.code.toUpperCase(),
      duration: b.duration,
      ...(b.type === "percent"
        ? { percent_off: b.value }
        : { amount_off: Math.round(b.value * 100), currency: "usd" }),
      ...(b.duration === "repeating" && b.duration_in_months
        ? { duration_in_months: b.duration_in_months }
        : {}),
    });
    const promo = await stripe.promotionCodes.create({
      promotion: { type: "coupon", coupon: coupon.id },
      code: b.code.toUpperCase(),
      expand: ["promotion.coupon"],
      ...(b.max_redemptions ? { max_redemptions: b.max_redemptions } : {}),
    });
    await writeStaffAudit({
      staffUserId: staff.id,
      action: "promotion.create",
      targetType: "promotion",
      targetId: promo.id,
      metadata: { code: promo.code, type: b.type, value: b.value, duration: b.duration },
      ip: req.ip,
    });
    return serializePromo(promo);
  });

  app.post("/v1/admin/promotions/:id/deactivate", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "commerce.manage");
    const { id } = req.params as { id: string };
    const stripe = stripeClient();
    if (!stripe) throw Errors.badRequest("Stripe isn't configured.");
    const promo = await stripe.promotionCodes.update(id, { active: false });
    await writeStaffAudit({
      staffUserId: staff.id,
      action: "promotion.deactivate",
      targetType: "promotion",
      targetId: id,
      metadata: { code: promo.code },
      ip: req.ip,
    });
    return { object: "promotion", id, active: false };
  });

  // --- Sales CRM (enterprise "Contact sales" leads) -----------------------
  const leadQuery = z.object({
    status: z.enum(LEAD_STATUSES).optional(),
    limit: z.coerce.number().int().min(1).max(200).default(100),
  });
  app.get("/v1/admin/leads", async (req) => {
    await requireStaff(req);
    const { status, limit } = parse(leadQuery, req.query);
    const rows = await db
      .select({ lead: leads, ownerEmail: staffUsers.email })
      .from(leads)
      .leftJoin(staffUsers, eq(staffUsers.id, leads.ownerStaffId))
      .where(status ? eq(leads.status, status) : undefined)
      .orderBy(desc(leads.createdAt))
      .limit(limit);

    // Pipeline counts power the status tabs in the admin UI.
    const countRows = await db
      .select({ status: leads.status, n: sql<number>`count(*)::int` })
      .from(leads)
      .groupBy(leads.status);
    const counts: Record<string, number> = {};
    for (const s of LEAD_STATUSES) counts[s] = 0;
    for (const r of countRows) counts[r.status] = r.n;

    return {
      object: "list",
      data: rows.map((r) => serializeLead(r.lead, r.ownerEmail)),
      counts,
    };
  });

  app.get("/v1/admin/leads/:id", async (req) => {
    await requireStaff(req);
    const { id } = req.params as { id: string };
    const [row] = await db
      .select({ lead: leads, ownerEmail: staffUsers.email })
      .from(leads)
      .leftJoin(staffUsers, eq(staffUsers.id, leads.ownerStaffId))
      .where(eq(leads.id, id))
      .limit(1);
    if (!row) throw Errors.notFound("Lead not found");

    const notes = await db
      .select({ note: leadNotes, authorEmail: staffUsers.email })
      .from(leadNotes)
      .leftJoin(staffUsers, eq(staffUsers.id, leadNotes.staffUserId))
      .where(eq(leadNotes.leadId, id))
      .orderBy(desc(leadNotes.createdAt));

    let organization: { id: string; name: string; standing: string } | null = null;
    if (row.lead.organizationId) {
      const [o] = await db
        .select()
        .from(organizations)
        .where(eq(organizations.id, row.lead.organizationId))
        .limit(1);
      if (o) organization = { id: o.id, name: o.name, standing: (await entitlementsFor(o)).standing };
    }

    return {
      ...serializeLead(row.lead, row.ownerEmail),
      organization,
      notes: notes.map((n) => serializeLeadNote(n.note, n.authorEmail)),
    };
  });

  const leadPatch = z.object({
    status: z.enum(LEAD_STATUSES).optional(),
    owner_staff_id: z.string().nullable().optional(),
    organization_id: z.string().nullable().optional(),
  });
  // Work a lead's pipeline (status / owner / linked org). Not a money action, so
  // support staff (and superadmins) can; readonly cannot. Status & assignment
  // changes are auto-logged to the lead's activity timeline and the staff audit.
  app.patch("/v1/admin/leads/:id", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "support.manage");
    const { id } = req.params as { id: string };
    const body = parse(leadPatch, req.body);

    const [before] = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
    if (!before) throw Errors.notFound("Lead not found");

    if (body.owner_staff_id) {
      const [s] = await db
        .select({ id: staffUsers.id })
        .from(staffUsers)
        .where(eq(staffUsers.id, body.owner_staff_id))
        .limit(1);
      if (!s) throw Errors.badRequest("Unknown staff user for owner.");
    }
    if (body.organization_id) {
      const [o] = await db
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.id, body.organization_id))
        .limit(1);
      if (!o) throw Errors.badRequest("Unknown organization to link.");
    }

    const set: Record<string, unknown> = { updatedAt: new Date() };
    if (body.status !== undefined) set.status = body.status;
    if (body.owner_staff_id !== undefined) set.ownerStaffId = body.owner_staff_id;
    if (body.organization_id !== undefined) set.organizationId = body.organization_id;

    const [updated] = await db.update(leads).set(set).where(eq(leads.id, id)).returning();

    const systemNotes: string[] = [];
    if (body.status !== undefined && body.status !== before.status) {
      systemNotes.push(`Status: ${before.status} → ${body.status}`);
    }
    if (body.owner_staff_id !== undefined && body.owner_staff_id !== before.ownerStaffId) {
      systemNotes.push(
        body.owner_staff_id
          ? body.owner_staff_id === staff.id
            ? `Claimed by ${staff.email}`
            : "Reassigned"
          : "Unassigned",
      );
    }
    for (const body_ of systemNotes) {
      await db
        .insert(leadNotes)
        .values({ id: newId("leadNote"), leadId: id, staffUserId: staff.id, kind: "system", body: body_ });
    }

    await writeStaffAudit({
      staffUserId: staff.id,
      action: "lead.update",
      targetType: "lead",
      targetId: id,
      metadata: { ...body },
      ip: req.ip,
    });

    const ownerEmail = updated.ownerStaffId === staff.id ? staff.email : undefined;
    return serializeLead(updated, ownerEmail);
  });

  const noteBody = z.object({ body: z.string().trim().min(1).max(4000) });
  app.post("/v1/admin/leads/:id/notes", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "support.manage");
    const { id } = req.params as { id: string };
    const { body } = parse(noteBody, req.body);

    const [lead] = await db.select({ id: leads.id }).from(leads).where(eq(leads.id, id)).limit(1);
    if (!lead) throw Errors.notFound("Lead not found");

    const [note] = await db
      .insert(leadNotes)
      .values({ id: newId("leadNote"), leadId: id, staffUserId: staff.id, body, kind: "note" })
      .returning();
    await writeStaffAudit({
      staffUserId: staff.id,
      action: "lead.note",
      targetType: "lead",
      targetId: id,
      ip: req.ip,
    });
    return serializeLeadNote(note, staff.email);
  });

  // --- Custom / enterprise plans (per-org bespoke economics) ---------------
  const customPlanBody = z.object({
    name: z.string().min(1).max(80),
    price_cents: z.coerce.number().int().min(0).max(100_000_000),
    interval: z.enum(BILLING_INTERVALS).default("month"),
    monthly_quota: z.coerce.number().int().min(0),
    allow_overage: z.boolean().default(true),
    overage_per_1000_cents: z.coerce.number().int().min(0).max(100_000).default(0),
    included_sub_tenants: z.coerce.number().int().min(-1).default(-1),
    seats: z.coerce.number().int().min(-1).default(-1),
    ai_credits: z.coerce.number().int().min(-1).default(-1),
    people: z.coerce.number().int().min(-1).default(-1),
    lead_id: z.string().optional(),
  });
  // A price agreed with one customer. Limits apply as soon as it is saved; it is
  // billed when staff start the billing. -1 = no limit.
  // Central view of every org on a bespoke (custom) plan — so custom subs are
  // managed from one place instead of org-by-org.
  app.get("/v1/admin/custom-plans", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "staff.read");
    const rows = await db
      .select({
        cp: customPlans,
        orgName: organizations.name,
        pastDueSince: organizations.pastDueSince,
      })
      .from(customPlans)
      .innerJoin(organizations, eq(customPlans.organizationId, organizations.id))
      .orderBy(desc(customPlans.updatedAt));
    return {
      object: "list",
      data: rows.map((r) => ({
        ...serializeCustomPlan(r.cp),
        organization: {
          id: r.cp.organizationId,
          name: r.orgName,
          past_due_since: r.pastDueSince,
        },
      })),
    };
  });

  // Who takes the money, and whether anything can be bought.
  app.get("/v1/admin/billing-status", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "staff.read");
    const secret = env.STRIPE_SECRET_KEY ?? "";
    return {
      provider: billingProvider().id,
      live: /^(sk|rk)_live_/.test(secret),
      publishable_set: Boolean(env.STRIPE_PUBLISHABLE_KEY),
      notices_set: Boolean(env.STRIPE_WEBHOOK_SECRET),
      purchases_open: purchasesOpen(),
    };
  });

  app.post("/v1/admin/orgs/:id/custom-plan", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "commerce.manage");
    const { id } = req.params as { id: string };
    const b = parse(customPlanBody, req.body);

    const [org] = await db.select().from(organizations).where(eq(organizations.id, id)).limit(1);
    if (!org) throw Errors.notFound("Organization not found");
    // Below this an agreed plan loses money on mail we deliver ourselves.
    const perThousand = b.monthly_quota > 0 ? (b.price_cents / (b.interval === "year" ? 12 : 1) / b.monthly_quota) * 1_000 : 0;
    if (org.billingRoute === "rootmail" && b.monthly_quota > 0 && perThousand < CUSTOM_FLOOR_CENTS_PER_1000) {
      throw Errors.badRequest(
        `That's ${perThousand.toFixed(1)} cents for 1,000 emails. The lowest we go is ${CUSTOM_FLOOR_CENTS_PER_1000}, so the price needs to be at least $${((b.monthly_quota / 1_000) * CUSTOM_FLOOR_CENTS_PER_1000 * (b.interval === "year" ? 12 : 1) / 100).toFixed(0)}.`,
      );
    }
    if (b.lead_id) {
      const [lead] = await db.select({ id: leads.id }).from(leads).where(eq(leads.id, b.lead_id)).limit(1);
      if (!lead) throw Errors.badRequest("Unknown lead to link.");
    }

    const values = {
      organizationId: id,
      leadId: b.lead_id ?? null,
      name: b.name,
      priceCents: b.price_cents,
      interval: b.interval,
      monthlyQuota: b.monthly_quota,
      allowOverage: b.allow_overage,
      overagePer1000Cents: b.overage_per_1000_cents,
      includedSubTenants: b.included_sub_tenants,
      seats: b.seats,
      aiCredits: b.ai_credits,
      people: b.people,
      active: true,
      updatedAt: new Date(),
    };
    const [row] = await db
      .insert(customPlans)
      .values({ id: newId("customPlan"), ...values })
      .onConflictDoUpdate({ target: customPlans.organizationId, set: values })
      .returning();

    if (b.lead_id) {
      await db
        .update(leads)
        .set({ status: "won", organizationId: id, updatedAt: new Date() })
        .where(eq(leads.id, b.lead_id));
      await db.insert(leadNotes).values({
        id: newId("leadNote"),
        leadId: b.lead_id,
        staffUserId: staff.id,
        kind: "system",
        body: `Converted to customer — custom plan "${b.name}" created for ${org.name}.`,
      });
    }

    await writeStaffAudit({
      staffUserId: staff.id,
      action: "custom_plan.upsert",
      targetType: "organization",
      targetId: id,
      metadata: b,
      ip: req.ip,
    });
    return serializeCustomPlan(row);
  });

  // Start invoicing an agreed price, on 30-day terms.
  app.post("/v1/admin/orgs/:id/custom-plan/bill", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "commerce.manage");
    const { id } = req.params as { id: string };
    const [org] = await db.select().from(organizations).where(eq(organizations.id, id)).limit(1);
    if (!org) throw Errors.notFound("Organization not found");
    const [cp] = await db.select().from(customPlans).where(eq(customPlans.organizationId, id)).limit(1);
    if (!cp || !cp.active) throw Errors.badRequest("No active custom plan for this org.");

    if (org.billingSubscriptionId) throw Errors.badRequest("This account already has a subscription. End that one first.");
    const owner = await ownerOf(id);
    const provider = billingProvider();
    const state = await provider
      .startAgreedPlan(
        { organizationId: id, name: org.name, email: owner?.email ?? null, customerId: org.billingCustomerId },
        { id: cp.id, name: cp.name, cents: cp.priceCents, interval: cp.interval },
      )
      .catch((err: Error) => {
        req.log.error({ err }, "starting an agreed plan failed");
        throw Errors.badRequest(`Billing didn't start: ${err.message}`);
      });
    await applySubscription(state, provider.id);
    await writeStaffAudit({
      staffUserId: staff.id,
      action: "custom_plan.bill",
      targetType: "organization",
      targetId: id,
      metadata: { subscription_id: state.id },
      ip: req.ip,
    });
    return { object: "custom_plan_billing", provisioned: true, subscription_id: state.id };
  });

  // End an agreed price. The account goes back to what it bought itself, or Free,
  // and stops being invoiced.
  app.post("/v1/admin/orgs/:id/custom-plan/deactivate", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "commerce.manage");
    const { id } = req.params as { id: string };
    const [org] = await db.select().from(organizations).where(eq(organizations.id, id)).limit(1);
    if (!org) throw Errors.notFound("Organization not found");
    const [cp] = await db.select().from(customPlans).where(eq(customPlans.organizationId, id)).limit(1);
    if (!cp) throw Errors.notFound("No custom plan for this org.");

    await db.update(customPlans).set({ active: false, updatedAt: new Date() }).where(eq(customPlans.id, cp.id));

    // The limits have already changed. If the provider can't be reached, say so and
    // let staff try again, because the customer would go on being invoiced.
    let billing: "canceled" | "skipped" | "failed" = "skipped";
    if (org.billingSubscriptionId && org.transactionalBlocks === 0 && org.marketingContacts === 0) {
      try {
        const provider = billingProvider();
        const state = await provider.getSubscription(org.billingSubscriptionId);
        if (state?.order === null) {
          await provider.endNow(org.billingSubscriptionId);
          await applySubscription({ ...state, status: "ended" }, provider.id);
          billing = "canceled";
        }
      } catch (err) {
        req.log.error({ err }, "ending an agreed plan's billing failed");
        billing = "failed";
      }
    }

    await writeStaffAudit({
      staffUserId: staff.id,
      action: "custom_plan.deactivate",
      targetType: "organization",
      targetId: id,
      metadata: { billing },
      ip: req.ip,
    });
    return { object: "custom_plan", id: cp.id, active: false, billing };
  });

  // --- Announcements (broadcast to customers, dogfooded) ------------------
  // Verified account owners are the recipients (one per person, deduped by email).
  // Suppressed addresses are excluded HERE, not just at send time. The send
  // already refuses them (class "marketing"), but a count that includes people
  // we will not mail is a lie the staff member acts on — they read "412
  // customers" and it goes to 380. The number and the send must agree.
  async function announcementRecipients(): Promise<{ email: string; name: string | null }[]> {
    const workspaceId = await audienceWorkspaceId();
    return db
      .selectDistinct({ email: users.email, name: users.name })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(
        and(
          eq(memberships.role, "owner"),
          isNotNull(users.emailVerifiedAt),
          isNull(users.announcementOptOutAt),
          sql`NOT EXISTS (
            SELECT 1 FROM ${suppressions}
            WHERE ${suppressions.workspaceId} = ${workspaceId}
              AND ${suppressions.email} = lower(${users.email})
          )`,
        ),
      );
  }

  app.get("/v1/admin/announcements/recipients", async (req) => {
    await requireStaff(req);
    const rows = await announcementRecipients();
    return { object: "announcement_recipients", count: rows.length };
  });

  // The broadcast archive, newest first — what went out, when, by whom, to how many.
  app.get("/v1/admin/announcements", async (req) => {
    await requireStaff(req);
    const rows = await db
      .select({
        id: announcements.id,
        subject: announcements.subject,
        body: announcements.body,
        recipientCount: announcements.recipientCount,
        sentByEmail: staffUsers.email,
        createdAt: announcements.createdAt,
      })
      .from(announcements)
      .leftJoin(staffUsers, eq(staffUsers.id, announcements.sentByStaffId))
      .orderBy(desc(announcements.createdAt));
    return {
      object: "list",
      data: rows.map((r) => ({
        object: "announcement" as const,
        id: r.id,
        subject: r.subject,
        body: r.body,
        recipient_count: r.recipientCount,
        sent_by_email: r.sentByEmail,
        created_at: r.createdAt.toISOString(),
      })),
    };
  });

  const announcementBody = z.object({
    subject: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(10_000),
  });
  // Send a product/service announcement to every account owner via our OWN send
  // pipeline. Superadmin only (it emails the whole customer base), audited.
  app.post("/v1/admin/announcements", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "announce.send");
    const b = parse(announcementBody, req.body);

    const recipients = await announcementRecipients();
    for (const r of recipients) {
      const mail = announcementEmail({
        subject: b.subject,
        body: b.body,
        recipientName: r.name,
        unsubscribeUrl: announcementUnsubscribeUrl(r.email),
      });
      // MARKETING, not transactional. A product announcement is exactly the
      // thing an unsubscribe is supposed to stop, and calling it transactional
      // opted us out of our own suppression list — see setPlatformOptOut.
      await sendSystemEmail({ to: r.email, subject: mail.subject, html: mail.html, text: mail.text, cls: "marketing" });
    }

    // Archive the broadcast so the console can present history, not just a form.
    const [saved] = await db
      .insert(announcements)
      .values({
        id: newId("announcement"),
        subject: b.subject,
        body: b.body,
        recipientCount: recipients.length,
        sentByStaffId: staff.id,
      })
      .returning();

    await writeStaffAudit({
      staffUserId: staff.id,
      action: "announcement.send",
      targetType: "broadcast",
      targetId: saved.id,
      metadata: { subject: b.subject, recipients: recipients.length },
      ip: req.ip,
    });
    return { object: "announcement", id: saved.id, sent: recipients.length };
  });

  // Staff-only preview of a marketing-class system email (announcement or
  // win-back), sent ONLY to the signed-in staff member's own address through the
  // real system-mail path, so the received headers are exactly what customers
  // get. One send per request, counted against the sandbox daily cap.
  const previewBody = z.object({
    kind: z.enum(SYSTEM_MAIL_PREVIEW_KINDS),
    subject: z.string().trim().min(1).max(200).optional(),
    body: z.string().trim().min(1).max(10_000).optional(),
  }).strict();
  app.post("/v1/admin/system-mail/preview", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "announce.send");
    const b = parse(previewBody, req.body ?? {});
    try {
      const sent = await sendSystemMailPreview(staff, b.kind, { subject: b.subject, body: b.body });
      req.log.info({ staffId: staff.id, kind: b.kind, usedToday: sent.used_today }, "system-mail preview enqueued");
      await writeStaffAudit({
        staffUserId: staff.id,
        action: "system_mail.preview",
        targetType: "staff_user",
        targetId: staff.id,
        metadata: { kind: b.kind, subject: sent.subject },
        ip: req.ip,
      });
      return { object: "system_mail_preview", kind: b.kind, ...sent };
    } catch (err) {
      req.log.warn({ staffId: staff.id, kind: b.kind, err: err instanceof Error ? err.message : String(err) }, "system-mail preview not sent");
      throw err;
    }
  });

  // --- Beta programme ------------------------------------------------------
  //
  // Codes are minted here rather than self-served anywhere, because the whole
  // point of a closed beta is that a person decided to let each tester in. The
  // list doubles as the roster: every org that signed up carries the invite it
  // used, so "who are our testers" is a join and cannot drift out of date the
  // way a spreadsheet does.
  app.post("/v1/admin/beta/invites", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "announce.send");
    const body = parse(
      z.object({
        label: z.string().max(160).optional(),
        max_uses: z.coerce.number().int().min(1).max(500).default(1),
        expires_in_days: z.coerce.number().int().min(1).max(365).optional(),
        // Optional vanity code; otherwise one is generated.
        code: z.string().min(4).max(64).optional(),
      }),
      req.body,
    );
    // Ambiguity-free alphabet: no O/0, no I/1/l. These get typed off a screen,
    // read down a phone, or copied out of a DM — every one of which turns an
    // ambiguous glyph into a support message.
    const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    const gen = () =>
      "beta-" +
      Array.from({ length: 8 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
    const code = (body.code ?? gen()).trim();
    const [row] = await db
      .insert(betaInvites)
      .values({
        id: newId("betaInvite"),
        code,
        label: body.label ?? null,
        maxUses: body.max_uses,
        expiresAt: body.expires_in_days
          ? new Date(Date.now() + body.expires_in_days * 86_400_000)
          : null,
        createdByStaffId: staff.id,
      })
      .returning();
    return { object: "beta_invite", ...row };
  });

  app.get("/v1/admin/beta/invites", async (req) => {
    await requireStaff(req);
    const rows = await db.select().from(betaInvites).orderBy(desc(betaInvites.createdAt)).limit(200);
    // Who each code actually let in — the roster, straight from the data.
    const orgs = await db
      .select({
        id: organizations.id,
        name: organizations.name,
        inviteId: organizations.betaInviteId,
        createdAt: organizations.createdAt,
      })
      .from(organizations)
      .where(eq(organizations.isBeta, true));
    return {
      object: "list",
      data: rows.map((r) => ({
        ...r,
        redeemed_by: orgs
          .filter((o) => o.inviteId === r.id)
          .map((o) => ({ id: o.id, name: o.name, joined_at: o.createdAt })),
      })),
    };
  });

  app.post("/v1/admin/beta/invites/:id/revoke", async (req) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "announce.send");
    const { id } = req.params as { id: string };
    // Revoke rather than delete: the accounts it let in still point at it, and
    // losing that link would lose the answer to "how did this tester get here".
    await db.update(betaInvites).set({ revokedAt: new Date() }).where(eq(betaInvites.id, id));
    return { object: "beta_invite", id, revoked: true };
  });

  // --- The waitlist -------------------------------------------------------
  //
  // Everyone who asked for access, newest first, with what they told us they
  // send. Staff read this to decide who to let in NEXT — a beta whose testers
  // all send the same kind of mail only proves that one path works.

  app.get("/v1/admin/beta/waitlist", async (req) => {
    await requireStaff(req);
    const { workspaceId } = await betaWaitlistAudience();
    const rows = await db
      .select({
        id: contacts.id,
        email: contacts.email,
        name: contacts.name,
        tags: contacts.tags,
        metadata: contacts.metadata,
        createdAt: contacts.createdAt,
      })
      .from(contacts)
      .where(and(eq(contacts.workspaceId, workspaceId), isNull(contacts.subTenantId)))
      .orderBy(desc(contacts.createdAt))
      .limit(500);
    return {
      object: "list",
      data: rows
        .filter((r) => r.tags.includes(BETA_WAITLIST_TAG))
        .map((r) => ({
          id: r.id,
          email: r.email,
          name: r.name,
          invited: r.tags.includes("beta-invited"),
          // Admitted, but their invite waits on them confirming their address.
          admitted: r.tags.includes(BETA_ADMITTED_TAG),
          use_case: (r.metadata as Record<string, unknown>).beta_use_case ?? null,
          volume: (r.metadata as Record<string, unknown>).beta_volume ?? null,
          site_url: (r.metadata as Record<string, unknown>).beta_site_url ?? null,
          joined_at: r.createdAt.toISOString(),
        })),
    };
  });

  /**
   * Can the beta invite be sent right now — and has anyone already fallen
   * through? `stranded` are testers tagged ready (so the sweep will never look
   * at them again) who were never enrolled in the invite sequence: the people
   * a missing sequence silently lost. Admit them by hand to rescue them.
   */
  app.get("/v1/admin/beta/automation", async (req) => {
    await requireStaff(req);
    const { workspaceId } = await betaWaitlistAudience();
    const automation = await betaInviteAutomationStatus(workspaceId);
    const ready = await db
      .select({ id: contacts.id, email: contacts.email, tags: contacts.tags })
      .from(contacts)
      .where(and(eq(contacts.workspaceId, workspaceId), isNull(contacts.subTenantId)))
      .limit(500);
    const stranded: Array<{ id: string; email: string }> = [];
    for (const c of ready) {
      if (!c.tags.includes(BETA_READY_TAG) || c.tags.includes("beta-invited")) continue;
      if (!(await hasBetaInviteEnrollment(c.email, workspaceId))) stranded.push({ id: c.id, email: c.email });
    }
    return {
      object: "beta_invite_automation",
      ok: automation.ok,
      problems: automation.problems,
      warnings: automation.warnings,
      sequence_id: automation.sequenceId,
      template_id: automation.templateId,
      stranded,
    };
  });

  /**
   * Let someone in: mint a code that only they can use, and mail it to them
   * through our own send pipeline.
   *
   * The code is single-use and labelled with their address, so an invite that
   * shows up in someone else's hands is traceable to the person we sent it to.
   * Idempotent by tag — pressing admit twice does not mint a second code.
   *
   * While our SES account is in the sandbox we can only mail an address that
   * has confirmed with Amazon. Minting and mailing anyway used to answer
   * "emailed: true" for a message SES was about to refuse. Now an unconfirmed
   * address is admitted, asked to confirm, and handed to the sweep — which
   * mails the invite the moment they click — and staff are told exactly that.
   */
  app.post("/v1/admin/beta/waitlist/:id/admit", async (req, reply) => {
    const staff = await requireStaff(req);
    requireStaffPermission(staff, "announce.send");
    const { id } = req.params as { id: string };

    const { workspaceId } = await betaWaitlistAudience();
    const [person] = await db
      .select()
      .from(contacts)
      .where(and(eq(contacts.id, id), eq(contacts.workspaceId, workspaceId)))
      .limit(1);
    if (!person) throw Errors.notFound("No one on the waitlist with that id.");
    if (person.tags.includes(BETA_INVITED_TAG)) {
      return reply.send({ object: "beta_admission", id, status: "already_invited", already_invited: true });
    }

    if (platformRecipientsRestricted()) {
      let verified: boolean;
      try {
        verified = await isTesterVerified(person.email, { throwOnUnavailable: true });
      } catch {
        throw new AppError(
          503,
          "provider_unavailable",
          "Couldn't check with Amazon SES whether this address can receive mail. Nothing was sent — try again in a minute.",
        );
      }
      if (!verified) {
        const requested = await ensureTesterIdentity(person.email);
        if (!requested.ok) req.log.error({ email: person.email, reason: requested.reason }, "tester verification failed on admit");
        const metadata = person.metadata as Record<string, unknown>;
        // When admit is what made Amazon send the link, say so: the /beta
        // "send a new link" action measures the link's 24 hours from this
        // stamp, and without it falls back to when the contact was created —
        // which for a contact added long before admit would let a resend
        // replace a link that is still minutes old.
        const linkStartedNow = requested.ok && requested.value.created;
        await db
          .update(contacts)
          .set({
            // The waitlist tag too, so the sweep picks them up even if staff
            // admitted a contact that never came through the form.
            tags: [...new Set([...person.tags, BETA_WAITLIST_TAG, BETA_ADMITTED_TAG])],
            metadata: {
              ...metadata,
              beta_admitted_at: (metadata.beta_admitted_at as string | undefined) ?? new Date().toISOString(),
              beta_admitted_by: staff.id,
              ...(linkStartedNow ? { [CONFIRMATION_REQUESTED_AT]: new Date().toISOString() } : {}),
            },
            updatedAt: new Date(),
          })
          .where(eq(contacts.id, person.id));
        await writeStaffAudit({
          staffUserId: staff.id,
          action: "beta.waitlist.admit",
          targetType: "contact",
          targetId: person.id,
          metadata: { email: person.email, status: "pending_verification", verification_requested: requested.ok },
          ip: req.ip,
        });
        return reply.code(202).send({
          object: "beta_admission",
          id,
          status: "pending_verification",
          emailed: false,
          invite_id: null,
          code: null,
          verification: requested.ok ? "requested" : "request_failed",
          message: requested.ok
            ? "Admitted — nothing has been sent yet. Their address hasn't confirmed with Amazon SES, and while we're in the SES sandbox we can't email it. Amazon has been asked to send them a confirmation link (it isn't re-sent if one is already pending); their invite goes out automatically within a couple of minutes of them clicking it."
            : "Admitted — nothing has been sent. Asking Amazon SES to send them a confirmation link failed (see the API log). Their invite goes out automatically once their address is confirmed; retry admit later.",
        });
      }
    }

    const invite = await mintStaffInvite(person.email, staff.id);
    const { code } = invite;

    const mail = betaInviteEmail({
      code,
      name: person.name,
      signupUrl: `${(env.DASHBOARD_URL ?? "").replace(/\/$/, "")}/signup`,
    });
    // TRANSACTIONAL: this is the thing they asked us for, addressed to them
    // alone. It is not the announcement case that broke before — nobody signs
    // up for a waitlist and means "but don't send me the invite".
    await sendSystemEmail({
      to: person.email,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      cls: "transactional",
      // No explicit Reply-To: "just reply" goes to the capture address, so the
      // invitee's reply threads into Replies (pre-#26 behaviour).
    });

    await db
      .update(contacts)
      .set({
        tags: [...person.tags, BETA_INVITED_TAG],
        // They stop being a name on a list and become someone we are waiting on.
        stage: "lead",
        metadata: {
          ...(person.metadata as Record<string, unknown>),
          beta_invited_at: new Date().toISOString(),
          beta_invite_code: code,
        },
      })
      .where(eq(contacts.id, person.id));

    await writeStaffAudit({
      staffUserId: staff.id,
      action: "beta.waitlist.admit",
      targetType: "contact",
      targetId: person.id,
      metadata: { email: person.email, invite_id: invite.id },
      ip: req.ip,
    });

    return reply.send({ object: "beta_admission", id, status: "emailed", invite_id: invite.id, code, emailed: true });
  });

}
