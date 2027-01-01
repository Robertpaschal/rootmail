import type { Member } from "./types";

/** What each built-in role is called on screen. */
export const ROLE_NAME: Record<string, string> = { owner: "Owner", admin: "Admin", member: "Member" };

/**
 * Whose role you may change, and who you may take off the team. Never your own
 * row (nobody locks themselves out by accident), and an owner only by an owner.
 */
export function canManage(me: string | undefined, member: Pick<Member, "user_id" | "role">, team: Pick<Member, "user_id" | "role">[]): boolean {
  if (!me || member.user_id === me) return false;
  if (member.role !== "owner") return true;
  return team.some((m) => m.user_id === me && m.role === "owner");
}

/** A role picker's value: a built-in role, or `custom:<id>`. */
export function readRole(value: string): { role: "admin" | "member"; custom_role_id: string | null } | null {
  if (value === "admin" || value === "member") return { role: value, custom_role_id: null };
  if (value.startsWith("custom:") && value.length > 7) return { role: "member", custom_role_id: value.slice(7) };
  return null;
}

/** What a custom role can allow, in the order the API lists them. */
export const PERMISSION_NAME: Record<string, string> = {
  read: "See everything",
  "messages.send": "Send email",
  "content.manage": "Campaigns, sequences, templates and people",
  "domains.manage": "Clients and domains",
  "webhooks.manage": "Webhooks",
  "members.manage": "Team and roles",
  "billing.manage": "Plan and billing",
  "apikeys.manage": "API keys",
  "proof.read": "Download proof",
};
