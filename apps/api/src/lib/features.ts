import { and, eq } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import { Errors, type ExtraId } from "@rootmail/core";
import { db, entitlementsFor, memberships, type Organization, organizations } from "@rootmail/db";
import { extraNeeded } from "./limits";

/** Load the org behind the authenticated request's workspace. */
export async function loadOrg(req: FastifyRequest): Promise<Organization> {
  const [org] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, req.auth.workspace.organizationId))
    .limit(1);
  if (!org) throw Errors.notFound("Organization not found");
  return org;
}

/**
 * Only an org owner/admin may perform the action. API keys act on behalf of the
 * account (the key holder is the account), so they pass; a session user must
 * hold an owner/admin membership.
 */
export async function assertOrgAdmin(req: FastifyRequest, org: Organization): Promise<void> {
  if (req.auth.apiKey) return;
  if (req.auth.user) {
    const [m] = await db
      .select()
      .from(memberships)
      .where(and(eq(memberships.userId, req.auth.user.id), eq(memberships.organizationId, org.id)))
      .limit(1);
    if (m && (m.role === "owner" || m.role === "admin")) return;
    throw Errors.forbidden("Only an organization owner or admin can do this.");
  }
  throw Errors.forbidden("Not allowed.");
}

/**
 * Gate a route on something bought as an extra. Everything else is on every
 * plan, so this is the only gate there is. Testers and our own account have all
 * of them.
 */
export async function requireExtra(req: FastifyRequest, id: ExtraId): Promise<Organization> {
  const org = await loadOrg(req);
  if (await hasExtra(org, id)) return org;
  throw extraNeeded(id);
}

export async function hasExtra(org: Organization, id: ExtraId): Promise<boolean> {
  if (org.isInternal || org.isBeta) return true;
  const e = await entitlementsFor(org);
  // An agreed price covers company sign-in and the compliance pack.
  if (e.standing === "custom" && (id === "sso_scim" || id === "compliance")) return true;
  return (e.extras[id] ?? 0) > 0;
}
