"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/app/action-form";
import { CLIENT_SCOPE_COOKIE } from "@/lib/client-scope";
import { SIGNED_IN_HOME } from "@/lib/home";
import { ApiError, ConnectionError, api } from "@/lib/rootmail";
import { INVITE_COOKIE } from "@/lib/session";

/** Join the team and go straight to its workspace. */
export async function acceptInvite(_prev: ActionState | null, formData: FormData): Promise<ActionState> {
  const token = String(formData.get("token") ?? "");
  try {
    const { workspace_id } = await api.acceptInvitation(token);
    if (workspace_id) await api.setActiveWorkspace(workspace_id);
  } catch (err) {
    if (err instanceof ApiError || err instanceof ConnectionError) return { error: err.message };
    return { error: "Couldn't join just now. Try again in a moment." };
  }
  const jar = await cookies();
  jar.delete(INVITE_COOKIE);
  jar.delete(CLIENT_SCOPE_COOKIE);
  redirect(SIGNED_IN_HOME);
}

const DOORS = { login: "/login", signup: "/signup", switch: "/login?add=1" } as const;

/** Go and sign in, and come back to this invitation afterwards (see middleware). */
export async function signInFirst(formData: FormData): Promise<void> {
  const door = DOORS[String(formData.get("door")) as keyof typeof DOORS] ?? DOORS.login;
  (await cookies()).set(INVITE_COOKIE, String(formData.get("token") ?? "").slice(0, 200), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60,
  });
  redirect(door);
}
