import { and, eq } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { Errors, hashApiKey } from "@rootmail/core";
import { apiKeys, db, subTenants, type Workspace, workspaces } from "@rootmail/db";
import type { AuthContext } from "../context";
import { defaultWorkspaceForUser, noWorkspaceReason, resolveSession, workspaceForUser } from "../lib/auth";

// Paths that don't require an API key (auth endpoints carry their own session).
// /v1/admin is exempt from the CUSTOMER auth hook so the admin routes can run
// their OWN staff auth — a customer key/session must never reach admin data.
// NOTE /v1/live/image.png is listed EXACTLY, not as a /v1/live prefix: the image
// is fetched by mail clients that have no credentials, but its sibling
// /v1/live/sign mints signed URLs and must stay authenticated.
const PUBLIC_PREFIXES = ["/health", "/v1/webhooks", "/v1/auth", "/v1/unsubscribe", "/v1/subscribe", "/v1/beta", "/v1/announcements/unsubscribe", "/assets", "/v1/proof", "/v1/live/image.png", "/v1/view", "/v1/admin", "/v1/leads", "/v1/pricing", "/v1/blog", "/v1/changelog", "/v1/invitations/preview", "/scim"];

function isPublic(url: string): boolean {
  const path = url.split("?")[0] ?? url;
  if (path === "/") return true;
  return PUBLIC_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}

function extractBearer(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const [scheme, token] = header.split(" ");
  if (!token || scheme?.toLowerCase() !== "bearer") return undefined;
  return token.trim();
}

async function loadSubTenant(id: string, workspaceId: string) {
  const [st] = await db
    .select()
    .from(subTenants)
    .where(and(eq(subTenants.id, id), eq(subTenants.workspaceId, workspaceId)))
    .limit(1);
  if (!st) throw Errors.notFound(`Sub-tenant ${id} not found in this workspace`);
  return st;
}

/**
 * Resolve the effective client scope for this request.
 *
 * Two sources, and the precedence between them is the whole security property:
 *
 * - A key **pinned** to a client (`api_keys.sub_tenant_id`) carries its scope in
 *   the credential. The header cannot widen it, cannot change it, and is rejected
 *   outright on a mismatch rather than quietly ignored — a caller who thinks they
 *   are reading client B should be told they are not, not handed client A's data
 *   under B's name.
 * - An **unpinned** key (or a dashboard session) is workspace-wide and may act as
 *   any client in that workspace via the header. That is correct when the platform
 *   itself holds the credential.
 *
 * `pinned` is passed in rather than read from `req.auth` because this runs while
 * `req.auth` is still being built.
 */
async function resolveSubTenant(
  req: FastifyRequest,
  workspaceId: string,
  pinned: string | null = null,
) {
  const rawHeader = req.headers["x-rootmail-subtenant"];
  const headerId = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

  if (pinned) {
    if (headerId && headerId !== pinned) {
      throw Errors.forbidden(
        "This API key is scoped to one client and can't act as another. Drop the X-Rootmail-Subtenant header, or use a workspace key.",
      );
    }
    return loadSubTenant(pinned, workspaceId);
  }

  if (!headerId) return null;
  return loadSubTenant(headerId, workspaceId);
}

async function authenticateApiKey(req: FastifyRequest, token: string): Promise<void> {
  const [key] = await db
    .select()
    .from(apiKeys)
    .where(eq(apiKeys.keyHash, hashApiKey(token)))
    .limit(1);
  if (!key || key.revokedAt) throw Errors.unauthorized();

  const [workspace] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, key.workspaceId))
    .limit(1);
  if (!workspace) throw Errors.unauthorized();

  const subTenant = await resolveSubTenant(req, workspace.id, key.subTenantId);
  req.auth = { apiKey: key, user: null, workspace, subTenant, mode: key.mode };

  // Best-effort last-used tracking; never block the request on it.
  void db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, key.id));
}

async function authenticateSession(req: FastifyRequest, token: string): Promise<void> {
  const resolved = await resolveSession(token);
  if (!resolved) throw Errors.unauthorized("Invalid or expired session");
  const { user, session } = resolved;

  // Workspace: explicit header → session's active → the account's default.
  const rawWs = req.headers["x-rootmail-workspace"];
  const headerWs = Array.isArray(rawWs) ? rawWs[0] : rawWs;

  let workspace: Workspace | null = null;
  if (headerWs) workspace = await workspaceForUser(user.id, headerWs);
  if (!workspace && session.activeWorkspaceId) {
    workspace = await workspaceForUser(user.id, session.activeWorkspaceId);
  }
  if (!workspace) workspace = await defaultWorkspaceForUser(user.id);
  if (!workspace) throw Errors.unauthorized((await noWorkspaceReason(user.id)) ?? "No workspace available for this account");

  const subTenant = await resolveSubTenant(req, workspace.id);
  req.auth = { apiKey: null, user, workspace, subTenant, mode: workspace.environment };
}

export function registerAuth(app: FastifyInstance): void {
  // Reserve the property; the hook populates it per request.
  app.decorateRequest("auth", null as unknown as AuthContext);

  app.addHook("onRequest", async (req) => {
    if (isPublic(req.url)) return;

    const token = extractBearer(req.headers.authorization);
    if (!token) throw Errors.unauthorized();

    // Session tokens (rms_…) come from the dashboard; everything else is an API key.
    if (token.startsWith("rms_")) {
      await authenticateSession(req, token);
    } else {
      await authenticateApiKey(req, token);
    }
  });
}
