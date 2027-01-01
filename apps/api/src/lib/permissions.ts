import { and, eq } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import { Errors, type MembershipRole, type Permission, SYSTEM_ROLE_PERMISSIONS } from "@rootmail/core";
import { db, memberships, roles } from "@rootmail/db";

/**
 * Resolve the actor's permissions. API keys are account-level secrets → full
 * access. Session users get their custom-role permissions if assigned, else
 * their system role's. Enforced on every tier; custom roles are Scale-only.
 */
export async function actorPermissions(req: FastifyRequest): Promise<Set<string> | "all"> {
  if (req.auth.apiKey) return "all";
  if (!req.auth.user) return new Set();

  const [m] = await db
    .select()
    .from(memberships)
    .where(
      and(
        eq(memberships.userId, req.auth.user.id),
        eq(memberships.organizationId, req.auth.workspace.organizationId),
      ),
    )
    .limit(1);
  if (!m) return new Set();

  if (m.customRoleId) {
    const [r] = await db.select().from(roles).where(eq(roles.id, m.customRoleId)).limit(1);
    if (r) return new Set(r.permissions);
  }
  return new Set(SYSTEM_ROLE_PERMISSIONS[m.role]);
}

/** Gate an action on a permission; 403 if the actor's role doesn't grant it. */
export async function requirePermission(req: FastifyRequest, perm: Permission): Promise<void> {
  const perms = await actorPermissions(req);
  if (perms === "all" || perms.has(perm)) return;
  throw Errors.forbidden(`Your role doesn't allow "${perm}".`);
}

/** You can't grant a permission you don't hold yourself (privilege escalation). */
export async function assertCanGrant(req: FastifyRequest, perms: string[]): Promise<void> {
  const actor = await actorPermissions(req);
  if (actor === "all") return;
  const missing = perms.filter((p) => !actor.has(p));
  if (missing.length) {
    throw Errors.forbidden(`You can't grant permissions you don't hold: ${missing.join(", ")}`);
  }
}

/**
 * Who may hand out a place on the team, and to whom.
 *
 * Owners are made, changed and removed only by an owner, signed in as
 * themselves: otherwise anyone who can invite could make themselves one. Any
 * other role can't carry more than the person giving it has.
 */
export async function assertCanAssign(
  req: FastifyRequest,
  to: { role?: MembershipRole; customRoleId?: string | null },
  current?: { role: MembershipRole },
): Promise<void> {
  if (to.role === "owner" || current?.role === "owner") {
    const [me] = req.auth.user
      ? await db
          .select({ role: memberships.role })
          .from(memberships)
          .where(and(eq(memberships.userId, req.auth.user.id), eq(memberships.organizationId, req.auth.workspace.organizationId)))
          .limit(1)
      : [];
    if (me?.role !== "owner") throw Errors.forbidden("Only an owner can add, change or remove an owner.");
    return;
  }
  if (to.customRoleId) {
    const [role] = await db.select({ permissions: roles.permissions }).from(roles).where(eq(roles.id, to.customRoleId)).limit(1);
    if (role) await assertCanGrant(req, role.permissions);
  } else if (to.role) {
    await assertCanGrant(req, [...SYSTEM_ROLE_PERMISSIONS[to.role]]);
  }
}
