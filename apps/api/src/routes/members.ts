import { and, asc, eq, gt, isNull } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  env,
  Errors,
  MEMBERSHIP_ROLES,
  newId,
  randomToken,
  sendSystemEmail,
  sha256Hex,
} from "@rootmail/core";
import { activeMemberCount, db, entitlementsFor, invitations, memberships, organizations, roles, users, workspaces } from "@rootmail/db";
import { invitationEmail } from "../lib/emails";
import { loadOrg } from "../lib/features";
import { membersFull } from "../lib/limits";
import { assertCanAssign, requirePermission } from "../lib/permissions";
import { platformRecipientsRestricted } from "../lib/platform-recipients";
import { isTesterVerified } from "../lib/ses-provisioning";
import { parse } from "../lib/validate";

const inviteBody = z.object({
  email: z.string().email(),
  role: z.enum(MEMBERSHIP_ROLES).default("member"),
  custom_role_id: z.string().optional(),
});

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const acceptUrlFor = (token: string) => `${env.DASHBOARD_URL.replace(/\/$/, "")}/accept-invite?token=${token}`;

export async function memberRoutes(app: FastifyInstance): Promise<void> {
  // --- List members + pending invites + seat usage ------------------------
  app.get("/v1/members", async (req) => {
    const org = await loadOrg(req);
    const members = await db
      .select({
        id: memberships.id,
        role: memberships.role,
        userId: users.id,
        email: users.email,
        name: users.name,
        createdAt: memberships.createdAt,
        planPausedAt: memberships.planPausedAt,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.organizationId, org.id));
    const invites = await db
      .select()
      .from(invitations)
      .where(
        and(
          eq(invitations.organizationId, org.id),
          isNull(invitations.acceptedAt),
          gt(invitations.expiresAt, new Date()),
        ),
      );
    const { members: allowed } = await entitlementsFor(org);
    // An open invitation holds a place, so nobody is invited to a full team.
    const used = (await activeMemberCount(org.id)) + invites.length;
    return {
      object: "members",
      // -1 = no limit.
      seats: {
        used,
        capacity: allowed ?? -1,
        remaining: allowed === null ? -1 : Math.max(0, allowed - used),
      },
      members: members.map((m) => ({
        id: m.id,
        user_id: m.userId,
        email: m.email,
        name: m.name,
        role: m.role,
        // False: they stay on the team list but can't sign in to this account.
        active_on_plan: m.planPausedAt === null,
        created_at: m.createdAt.toISOString(),
      })),
      invitations: invites.map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role,
        expires_at: i.expiresAt.toISOString(),
      })),
    };
  });

  // --- Invite (seat-capacity gated, race-safe) ----------------------------
  app.post("/v1/invitations", async (req, reply) => {
    const body = parse(inviteBody, req.body);
    const org = await loadOrg(req);
    await requirePermission(req, "members.manage");
    const email = body.email.toLowerCase();
    const token = randomToken(24);

    let customRoleId: string | null = null;
    if (body.custom_role_id) {
      const [r] = await db
        .select({ id: roles.id })
        .from(roles)
        .where(and(eq(roles.id, body.custom_role_id), eq(roles.organizationId, org.id)))
        .limit(1);
      if (!r) throw Errors.notFound(`Role ${body.custom_role_id} not found`);
      customRoleId = r.id;
    }

    await assertCanAssign(req, { role: body.role, customRoleId });
    const [already] = await db
      .select({ id: memberships.id })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.organizationId, org.id), eq(users.email, email), isNull(memberships.planPausedAt)))
      .limit(1);
    if (already) throw Errors.conflict("They're already on the team.");

    const entitlements = await entitlementsFor(org);
    const invitation = await db.transaction(async (tx) => {
      // Lock the org row so concurrent invites can't both slip past capacity.
      await tx
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.id, org.id))
        .for("update");

      const members = await tx
        .select({ id: memberships.id })
        .from(memberships)
        .where(
          and(eq(memberships.organizationId, org.id), eq(memberships.active, true), isNull(memberships.planPausedAt)),
        );
      const pending = await tx
        .select({ id: invitations.id, email: invitations.email })
        .from(invitations)
        .where(
          and(
            eq(invitations.organizationId, org.id),
            isNull(invitations.acceptedAt),
            gt(invitations.expiresAt, new Date()),
          ),
        );
      if (pending.some((p) => p.email.toLowerCase() === email)) {
        throw Errors.conflict("That email already has a pending invitation.");
      }

      const used = members.length + pending.length;
      if (entitlements.members !== null && used >= entitlements.members) throw membersFull(entitlements, used);

      const [inv] = await tx
        .insert(invitations)
        .values({
          id: newId("invitation"),
          organizationId: org.id,
          email,
          role: body.role,
          customRoleId,
          tokenHash: sha256Hex(token),
          invitedBy: req.auth.user?.id ?? null,
          expiresAt: new Date(Date.now() + INVITE_TTL_MS),
        })
        .returning();
      return inv;
    });

    const acceptUrl = acceptUrlFor(token);

    // Dogfood: deliver the invitation to the invitee through our own pipeline
    // (best-effort — never fail the invite on a mail hiccup). While our provider
    // only delivers to addresses that have confirmed with it, a stranger's
    // invitation would be refused, so the inviter is told to pass the link on
    // instead of being told it was sent.
    let emailed = !platformRecipientsRestricted() || (await isTesterVerified(email));
    if (emailed) try {
      const mail = invitationEmail({
        orgName: org.name,
        inviterName: req.auth.user?.name ?? null,
        acceptUrl,
        role: body.role,
      });
      await sendSystemEmail({
        to: invitation.email,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        // security: an invitation grants access to an account. Suppressing it
        // would silently strand the invitee, and it must not be unsubscribable.
        cls: "security",
      });
    } catch (err) {
      emailed = false;
      req.log.warn({ err }, "invitation email enqueue failed");
    }

    return reply.status(201).send({
      object: "invitation",
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      // Token shown once — the invitee accepts with it (also emailed to them).
      token,
      accept_url: acceptUrl,
      emailed,
      expires_at: invitation.expiresAt.toISOString(),
    });
  });

  // --- A fresh link for a pending invite ----------------------------------
  // Only the hash is kept, so the first link can't be shown again. A new one
  // replaces it and starts the seven days over.
  app.post("/v1/invitations/:id/link", async (req) => {
    const { id } = req.params as { id: string };
    const org = await loadOrg(req);
    await requirePermission(req, "members.manage");
    const token = randomToken(24);
    const [inv] = await db
      .update(invitations)
      .set({ tokenHash: sha256Hex(token), expiresAt: new Date(Date.now() + INVITE_TTL_MS) })
      .where(
        and(
          eq(invitations.id, id),
          eq(invitations.organizationId, org.id),
          isNull(invitations.acceptedAt),
          gt(invitations.expiresAt, new Date()),
        ),
      )
      .returning();
    if (!inv) throw Errors.notFound(`Invitation ${id} not found`);
    return {
      object: "invitation",
      id: inv.id,
      email: inv.email,
      role: inv.role,
      token,
      accept_url: acceptUrlFor(token),
      expires_at: inv.expiresAt.toISOString(),
    };
  });

  // --- What an invite link is for (signed out) -----------------------------
  // Someone opening the link has to know who invited them and which email to
  // sign in with. Only the link's holder can ask, and a used, revoked or expired
  // link says nothing at all.
  app.post("/v1/invitations/preview", async (req) => {
    const { token } = parse(z.object({ token: z.string().min(1).max(200) }), req.body);
    const [row] = await db
      .select({ inv: invitations, orgName: organizations.name, inviter: users.name })
      .from(invitations)
      .innerJoin(organizations, eq(organizations.id, invitations.organizationId))
      .leftJoin(users, eq(users.id, invitations.invitedBy))
      .where(eq(invitations.tokenHash, sha256Hex(token)))
      .limit(1);
    if (!row || row.inv.acceptedAt || row.inv.expiresAt.getTime() <= Date.now()) {
      throw Errors.notFound("This invitation has been used, withdrawn or has expired.");
    }
    return {
      object: "invitation_preview",
      organization_name: row.orgName,
      inviter_name: row.inviter,
      email: row.inv.email,
      role: row.inv.role,
      expires_at: row.inv.expiresAt.toISOString(),
    };
  });

  // --- Change a teammate's role -------------------------------------------
  // Neither this nor removing someone may leave the organization ownerless — demoting
  // or removing the last owner would lock everyone out of billing and roles with
  // no way back, so it's refused rather than "confirmed".
  const assertNotLastOwner = async (orgId: string, membershipId: string): Promise<void> => {
    const owners = await db
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.organizationId, orgId), eq(memberships.role, "owner")));
    if (owners.length <= 1 && owners.some((o) => o.id === membershipId)) {
      throw Errors.badRequest(
        "This is the only owner. Make someone else an owner first, then you can change or remove this one.",
      );
    }
  };

  const scopedMembership = async (orgId: string, id: string) => {
    const [m] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.id, id), eq(memberships.organizationId, orgId)))
      .limit(1);
    if (!m) throw Errors.notFound(`Member ${id} not found`);
    return m;
  };

  app.patch("/v1/members/:id", async (req) => {
    const { id } = req.params as { id: string };
    const org = await loadOrg(req);
    await requirePermission(req, "members.manage");
    const body = parse(
      z.object({
        role: z.enum(MEMBERSHIP_ROLES).optional(),
        custom_role_id: z.string().nullable().optional(),
        active_on_plan: z.boolean().optional(),
      }),
      req.body,
    );
    const m = await scopedMembership(org.id, id);
    if (body.custom_role_id) {
      const [mine] = await db
        .select({ id: roles.id })
        .from(roles)
        .where(and(eq(roles.id, body.custom_role_id), eq(roles.organizationId, org.id)))
        .limit(1);
      if (!mine) throw Errors.notFound(`Role ${body.custom_role_id} not found`);
    }
    if (body.role !== undefined || body.custom_role_id !== undefined) {
      await assertCanAssign(req, { role: body.role ?? m.role, customRoleId: body.custom_role_id ?? null }, m);
    }

    // Who fills the plan's places is the owner's choice. Bringing someone back
    // needs a free place; an owner always has one.
    if (body.active_on_plan === false && m.role === "owner") {
      throw Errors.badRequest("An owner always keeps their place. Change their role first.");
    }
    if (body.active_on_plan && m.planPausedAt) {
      const e = await entitlementsFor(org);
      const used = await activeMemberCount(org.id);
      if (e.members !== null && used >= e.members) throw membersFull(e, used);
    }

    // Demoting the last owner is the same hazard as deleting them.
    if (body.role && body.role !== "owner" && m.role === "owner") {
      await assertNotLastOwner(org.id, m.id);
    }

    const [updated] = await db
      .update(memberships)
      .set({
        ...(body.role !== undefined ? { role: body.role } : {}),
        ...(body.custom_role_id !== undefined ? { customRoleId: body.custom_role_id } : {}),
        ...(body.active_on_plan === undefined || body.active_on_plan === (m.planPausedAt === null)
          ? {}
          : { planPausedAt: body.active_on_plan ? null : new Date() }),
      })
      .where(eq(memberships.id, m.id))
      .returning();

    return { object: "membership", id: updated.id, role: updated.role, custom_role_id: updated.customRoleId, active_on_plan: updated.planPausedAt === null };
  });

  // --- Remove a teammate ---------------------------------------------------
  app.delete("/v1/members/:id", async (req) => {
    const { id } = req.params as { id: string };
    const org = await loadOrg(req);
    await requirePermission(req, "members.manage");
    const m = await scopedMembership(org.id, id);
    await assertCanAssign(req, {}, m);
    await assertNotLastOwner(org.id, m.id);
    await db.delete(memberships).where(eq(memberships.id, m.id));
    // The user row stays — they may belong to other organizations, and their
    // authored content keeps its attribution. Only the membership goes, which is
    // what frees the seat.
    return { object: "membership", id: m.id, deleted: true };
  });

  // --- Revoke a pending invite --------------------------------------------
  app.delete("/v1/invitations/:id", async (req) => {
    const { id } = req.params as { id: string };
    const org = await loadOrg(req);
    await requirePermission(req, "members.manage");
    const [inv] = await db
      .select()
      .from(invitations)
      .where(and(eq(invitations.id, id), eq(invitations.organizationId, org.id)))
      .limit(1);
    if (!inv) throw Errors.notFound(`Invitation ${id} not found`);
    await db.delete(invitations).where(eq(invitations.id, inv.id));
    return { object: "invitation", id: inv.id, deleted: true };
  });

  // --- Accept an invite (the invitee, signed in with the invited email) ----
  app.post("/v1/invitations/accept", async (req) => {
    const { token } = parse(z.object({ token: z.string().min(1) }), req.body);
    if (!req.auth.user) throw Errors.forbidden("Sign in to accept an invitation.");
    const user = req.auth.user;

    const [inv] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.tokenHash, sha256Hex(token)))
      .limit(1);
    if (!inv || inv.acceptedAt || inv.expiresAt.getTime() <= Date.now()) {
      throw Errors.badRequest("Invalid or expired invitation.");
    }
    if (inv.email.toLowerCase() !== user.email.toLowerCase()) {
      throw Errors.forbidden("This invitation was sent to a different email.");
    }

    const [existing] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.userId, user.id), eq(memberships.organizationId, inv.organizationId)))
      .limit(1);
    if (!existing) {
      await db.insert(memberships).values({
        id: newId("membership"),
        userId: user.id,
        organizationId: inv.organizationId,
        role: inv.role,
        customRoleId: inv.customRoleId ?? null,
      });
    } else if (existing.planPausedAt) {
      // The invitation held a place for them, so it brings them back.
      await db.update(memberships).set({ planPausedAt: null }).where(eq(memberships.id, existing.id));
    }
    await db.update(invitations).set({ acceptedAt: new Date() }).where(eq(invitations.id, inv.id));
    const [home] = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(and(eq(workspaces.organizationId, inv.organizationId), eq(workspaces.environment, "live")))
      .orderBy(asc(workspaces.createdAt))
      .limit(1);
    return {
      object: "invitation",
      id: inv.id,
      accepted: true,
      organization_id: inv.organizationId,
      // Where to take them: the team's first live workspace.
      workspace_id: home?.id ?? null,
    };
  });
}
