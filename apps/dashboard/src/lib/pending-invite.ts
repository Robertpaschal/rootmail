import { cookies } from "next/headers";
import { SIGNED_IN_HOME } from "@/lib/home";
import { api } from "@/lib/rootmail";
import { INVITE_COOKIE } from "@/lib/session";
import type { InvitationPreview } from "@/lib/types";

/** The invitation this browser left to sign in for, if it is still good. */
export async function pendingInvite(): Promise<InvitationPreview | null> {
  const token = (await cookies()).get(INVITE_COOKIE)?.value;
  if (!token) return null;
  return api.previewInvitation(token).catch(() => null);
}

/**
 * Where a password, code or sign-up lands: back at the invitation they left to
 * sign in for, otherwise home. Google, GitHub and SSO come back through a real
 * redirect, which the middleware turns the same way.
 */
export async function afterSignIn(): Promise<string> {
  const jar = await cookies();
  const token = jar.get(INVITE_COOKIE)?.value;
  if (!token) return SIGNED_IN_HOME;
  jar.delete(INVITE_COOKIE);
  return `/accept-invite?token=${encodeURIComponent(token)}`;
}
