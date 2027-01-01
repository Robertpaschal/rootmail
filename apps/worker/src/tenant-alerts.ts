import { and, eq } from "drizzle-orm";
import { env, houseButton, houseEsc, houseMail, sendSystemEmail } from "@rootmail/core";
import { db, memberships, organizations, users, workspaces } from "@rootmail/db";

/**
 * Telling an operator something happened to one of their clients.
 *
 * Two sweeps need this — the reputation loop (their client's NUMBERS went wrong)
 * and the DNS drift check (their client's RECORDS went missing) — and they must
 * agree on who to reach and how, or the same customer gets two different-looking
 * mails about the same tenant on the same afternoon.
 */

export function dashUrl(): string {
  return (env.DASHBOARD_URL ?? "http://localhost:3001").replace(/\/$/, "");
}

/** Escape for interpolation into the HTML bodies below. */
export function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
}

/**
 * The one person to tell. Null when the workspace has no owner or the owner has
 * never verified their address — we do not send operational mail to an address
 * nobody has proved they control.
 */
export async function ownerForWorkspace(
  workspaceId: string,
): Promise<{ email: string; name: string | null } | null> {
  const [row] = await db
    .select({ email: users.email, name: users.name, verifiedAt: users.emailVerifiedAt })
    .from(workspaces)
    .innerJoin(organizations, eq(organizations.id, workspaces.organizationId))
    .innerJoin(memberships, eq(memberships.organizationId, organizations.id))
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(workspaces.id, workspaceId), eq(memberships.role, "owner")))
    .limit(1);
  if (!row || !row.verifiedAt) return null;
  return { email: row.email, name: row.name };
}

export interface TenantAlert {
  workspaceId: string;
  /** The client this is about. Its page is where the email's button goes. */
  tenantId?: string;
  /** Where the button goes when this is about the workspace itself. */
  path?: string;
  tenantName: string;
  /** The one-line headline. Also the subject. */
  headline: string;
  /** Why, in the operator's language. */
  reason: string;
  /** What happens next, or what they should do. */
  next: string;
  /** Optional extra block rendered above the button — e.g. the exact DNS record. */
  detail?: string;
}

/**
 * Transactional, and genuinely so: this is account operations about someone
 * else's mail being stopped. It must never be silenceable by a marketing opt-out.
 */
export async function sendTenantAlert(alert: TenantAlert): Promise<void> {
  const owner = await ownerForWorkspace(alert.workspaceId);
  if (!owner) return;

  const link = `${dashUrl()}${alert.path ?? `/sub-tenants/${alert.tenantId}`}`;
  const greeting = owner.name ? `Hi ${owner.name},` : "Hi,";

  await sendSystemEmail({
    to: owner.email,
    cls: "transactional",
    subject: alert.headline,
    text:
      `${greeting}\n\n${alert.headline}.\n\n${alert.reason}\n\n` +
      (alert.detail ? `${alert.detail}\n\n` : "") +
      `${alert.next}\n\n${link}`,
    html: houseMail(
      `<p style="margin:0 0 14px">${owner.name ? `Hi ${houseEsc(owner.name)},` : "Hi,"}</p>` +
        `<p style="margin:0 0 14px">${houseEsc(alert.reason)}</p>` +
        (alert.detail
          ? `<pre style="margin:0 0 14px;background:#f7f5f0;border-radius:14px;padding:14px 16px;font-size:12px;line-height:1.5;white-space:pre-wrap;word-break:break-all">${houseEsc(alert.detail)}</pre>`
          : "") +
        `<p style="margin:0 0 22px">${houseEsc(alert.next)}</p>` +
        houseButton(link, `Open ${houseEsc(alert.tenantName)}`),
      { title: `${houseEsc(alert.headline)}.` },
    ),
  });
}
