import { and, asc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { Errors, newId } from "@rootmail/core";
import { db, entitlementsFor, organizations, workspaces } from "@rootmail/db";
import { loadOrg } from "../lib/features";
import { workspacesFull } from "../lib/limits";
import { requirePermission } from "../lib/permissions";
import { serializeWorkspace } from "../lib/serialize";
import { parse } from "../lib/validate";
import { resumeWorkspace } from "../lib/workspace-resume";

const createBody = z.object({ name: z.string().min(1).max(120) });

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/**
 * A slug unique within the org — appends -2, -3, … on collision. Reads through
 * the passed executor (the open txn) so it sees the locked, consistent state;
 * the DB's per-org unique index is the final backstop.
 */
async function uniqueSlug(
  exec: Pick<typeof db, "select">,
  organizationId: string,
  base: string,
): Promise<string> {
  const root = base || "workspace";
  const taken = new Set(
    (
      await exec
        .select({ slug: workspaces.slug })
        .from(workspaces)
        .where(eq(workspaces.organizationId, organizationId))
    ).map((w) => w.slug),
  );
  if (!taken.has(root)) return root;
  for (let i = 2; ; i++) {
    const candidate = `${root}-${i}`.slice(0, 40);
    if (!taken.has(candidate)) return candidate;
  }
}

export async function workspaceRoutes(app: FastifyInstance): Promise<void> {
  // --- List the caller's org workspaces -----------------------------------
  app.get("/v1/workspaces", async (req) => {
    const org = await loadOrg(req);
    const rows = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.organizationId, org.id))
      .orderBy(asc(workspaces.createdAt));
    const { workspaces: allowed } = await entitlementsFor(org);
    const used = rows.filter((w) => w.environment === "live").length;
    return {
      object: "list",
      data: rows.map(serializeWorkspace),
      // -1 = no limit. The Sandbox never counts.
      workspaces_limit: {
        used,
        capacity: allowed ?? -1,
        remaining: allowed === null ? -1 : Math.max(0, allowed - used),
        can_create: allowed === null || used < allowed,
      },
    };
  });

  // --- Create a new LIVE workspace (capacity-gated, race-safe) ------------
  app.post("/v1/workspaces", async (req, reply) => {
    const org = await loadOrg(req);
    await requirePermission(req, "billing.manage");
    const body = parse(createBody, req.body);

    const entitlements = await entitlementsFor(org);
    const workspace = await db.transaction(async (tx) => {
      // Lock the org row so concurrent creates can't both slip past capacity.
      await tx
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.id, org.id))
        .for("update");

      // Counted under the lock. The Sandbox never counts.
      const live = await tx
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(and(eq(workspaces.organizationId, org.id), eq(workspaces.environment, "live")));
      if (entitlements.workspaces !== null && live.length >= entitlements.workspaces) {
        throw workspacesFull(entitlements, live.length);
      }

      const slug = await uniqueSlug(tx, org.id, slugify(body.name));
      const [row] = await tx
        .insert(workspaces)
        .values({
          id: newId("workspace"),
          organizationId: org.id,
          name: body.name,
          slug,
          environment: "live",
        })
        .returning();
      return row;
    });

    return reply.status(201).send(serializeWorkspace(workspace));
  });

  // --- Rename a workspace (display name only; slug + environment immutable) ----
  app.patch("/v1/workspaces/:id", async (req, reply) => {
    const org = await loadOrg(req);
    await requirePermission(req, "billing.manage");
    const { id } = req.params as { id: string };
    const { name } = parse(z.object({ name: z.string().min(1).max(120) }), req.body);

    const [ws] = await db
      .select()
      .from(workspaces)
      .where(and(eq(workspaces.id, id), eq(workspaces.organizationId, org.id)))
      .limit(1);
    if (!ws) throw Errors.notFound("Workspace not found");

    const [updated] = await db
      .update(workspaces)
      .set({ name })
      .where(eq(workspaces.id, id))
      .returning();
    return reply.send(serializeWorkspace(updated));
  });

  // --- Start sending again after a pause -----------------------------------
  app.post("/v1/workspaces/:id/resume", async (req) => {
    const org = await loadOrg(req);
    await requirePermission(req, "domains.manage");
    const { id } = req.params as { id: string };
    const [ws] = await db
      .select()
      .from(workspaces)
      .where(and(eq(workspaces.id, id), eq(workspaces.organizationId, org.id)))
      .limit(1);
    if (!ws) throw Errors.notFound("Workspace not found");
    const updated = await resumeWorkspace(ws, {
      actor: req.auth.user ? "user" : "api_key",
      actorId: req.auth.user?.id ?? req.auth.apiKey?.id ?? null,
    });
    return serializeWorkspace(updated);
  });

  // --- Delete a workspace (cascades its data) — guarded ----------------------
  // FK cascades remove the workspace's messages/contacts/templates/keys/etc.; sessions
  // whose active workspace was this one are set null and fall back to the default.
  app.delete("/v1/workspaces/:id", async (req, reply) => {
    const org = await loadOrg(req);
    await requirePermission(req, "billing.manage");
    const { id } = req.params as { id: string };

    await db.transaction(async (tx) => {
      // Lock the org so a concurrent delete can't race past the "keep one live" guard.
      await tx
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.id, org.id))
        .for("update");

      const [ws] = await tx
        .select()
        .from(workspaces)
        .where(and(eq(workspaces.id, id), eq(workspaces.organizationId, org.id)))
        .limit(1);
      if (!ws) throw Errors.notFound("Workspace not found");
      if (ws.environment === "test") {
        throw Errors.badRequest("The sandbox workspace can't be deleted — it's your test environment.");
      }

      const live = await tx
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(and(eq(workspaces.organizationId, org.id), eq(workspaces.environment, "live")));
      if (live.length <= 1) {
        throw Errors.badRequest("You can't delete your only workspace — create another first.");
      }

      await tx.delete(workspaces).where(eq(workspaces.id, id));
    });

    return reply.status(204).send();
  });
}
