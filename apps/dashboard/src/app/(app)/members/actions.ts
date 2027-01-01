"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/app/action-form";
import { ApiError, ConnectionError, api } from "@/lib/rootmail";
import { readRole } from "@/lib/team";

export interface InviteState {
  error?: string;
  /** The invitation just made, with the link to pass on. Shown once: only its hash is kept. */
  invited?: { email: string; link: string; emailed: boolean };
}

export async function inviteMember(
  _prev: InviteState | null,
  formData: FormData,
): Promise<InviteState> {
  const email = String(formData.get("email") ?? "").trim();
  const roleValue = String(formData.get("role") ?? "member");
  if (!email) return { error: "Enter an email address." };
  // A custom role (Scale) arrives as "custom:<roleId>"; system roles are member/admin.
  const isCustom = roleValue.startsWith("custom:");
  const role = isCustom ? "member" : roleValue;
  const customRoleId = isCustom ? roleValue.slice("custom:".length) : undefined;
  let invited: InviteState["invited"];
  try {
    // An invitation holds a place on the plan, so one for somebody already here wastes it.
    const { members } = await api.getMembers();
    if (members.some((m) => m.email.toLowerCase() === email.toLowerCase())) return { error: `${email} is already on the team.` };
    const made = await api.invite(email, role, customRoleId);
    invited = { email: made.email, link: made.accept_url, emailed: made.emailed };
  } catch (err) {
    if (err instanceof ApiError || err instanceof ConnectionError) return { error: err.message };
    return { error: "Failed to send the invitation." };
  }
  // The list is refreshed when they close the link, not now: the invitation can
  // fill the last place, and a refresh would take the form away with the link in it.
  return { invited };
}

/** A fresh link for someone still invited. The one before it stops working. */
export async function newInviteLink(_prev: InviteState | null, formData: FormData): Promise<InviteState> {
  const id = String(formData.get("id") ?? "");
  try {
    const made = await api.newInviteLink(id);
    return { invited: { email: made.email, link: made.accept_url, emailed: false } };
  } catch (err) {
    if (err instanceof ApiError || err instanceof ConnectionError) return { error: err.message };
    return { error: "Couldn't make a link just now." };
  }
}

export async function revokeInvite(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Missing id." };
  try {
    await api.revokeInvite(id);
  } catch (err) {
    return { error: err instanceof ApiError || err instanceof ConnectionError ? err.message : "That didn't work. Try again." };
  }
  revalidatePath("/members");
  return {};
}

/** Give a teammate another role: a built-in one, or one of your own. */
export async function changeRole(id: string, value: string): Promise<ActionState> {
  const role = readRole(value);
  if (!role) return { error: "Pick a role." };
  try {
    await api.updateMember(id, role);
  } catch (err) {
    return { error: err instanceof ApiError || err instanceof ConnectionError ? err.message : "That didn't work. Try again." };
  }
  revalidatePath("/members");
  return {};
}

export async function removeMember(id: string): Promise<ActionState> {
  try {
    await api.removeMember(id);
  } catch (err) {
    return { error: err instanceof ApiError || err instanceof ConnectionError ? err.message : "That didn't work. Try again." };
  }
  revalidatePath("/members");
  return {};
}
