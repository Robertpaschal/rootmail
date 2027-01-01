"use server";

import { redirect } from "next/navigation";
import { ADD_REFUSAL_MESSAGE, adoptToken, refuseAdd } from "@/lib/accounts";
import { afterSignIn } from "@/lib/pending-invite";
import { ApiError, ConnectionError, api } from "@/lib/rootmail";
import { writeRoster } from "@/lib/session";

export interface AuthState {
  error?: string;
  /** Set when login needs a second factor; carries the short-lived challenge. */
  mfaRequired?: boolean;
  mfaToken?: string;
  /** Set by forgot-password so the form can show a "check your inbox" message. */
  sent?: boolean;
  /** What was typed, so an error never clears it. */
  email?: string;
  name?: string;
  organizationName?: string;
  inviteCode?: string;
  /** Our provider may ask this inbox to confirm itself before it gets our mail. */
  confirmFirst?: boolean;
  /** The reset link is dead: offer a new one. */
  expired?: boolean;
}

/** True when this sign-in was started from "Add another account" inside the app. */
function isAddFlow(formData: FormData): boolean {
  return String(formData.get("add") ?? "") === "1";
}

/**
 * Ask permission to add an account BEFORE any credential is checked, so we
 * never mint a session we're about to throw away — an unused session still
 * lives for thirty days, and the cheapest way not to leak one is not to create
 * it. `adoptSession` asks again after the fact; this is the courteous check,
 * that one is the enforcing check.
 */
async function addBlocked(): Promise<string | null> {
  const refusal = await refuseAdd();
  return refusal ? ADD_REFUSAL_MESSAGE[refusal] : null;
}

/** Persist a freshly-minted session, keeping the other accounts when adding. */
async function adoptSession(token: string, add: boolean): Promise<string | null> {
  const next = await adoptToken(token, add);
  if (!next.ok) {
    // Refused after the session was minted — the cap filled from another tab, or
    // a support session started. Don't strand it.
    await api.logout(token).catch(() => undefined);
    return ADD_REFUSAL_MESSAGE[next.reason];
  }
  await writeRoster(next.tokens, next.activeIndex);
  return null;
}

export async function login(_prev: AuthState | null, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const add = isAddFlow(formData);
  if (!email || !password) return { error: "Enter your email and password.", email };
  if (add) {
    const blocked = await addBlocked();
    if (blocked) return { error: blocked, email };
  }

  let result;
  try {
    result = await api.login({ email, password });
  } catch (err) {
    if (err instanceof ConnectionError) return { error: err.message, email };
    if (err instanceof ApiError) {
      if (err.status === 429) return { error: "Too many attempts. Try again in a few minutes.", email };
      return { error: err.status === 401 ? "That email and password don't match." : err.message, email };
    }
    return { error: "Something went wrong signing in.", email };
  }

  // MFA enabled → hand the challenge to the client; no session yet.
  if ("mfa_required" in result) {
    return { mfaRequired: true, mfaToken: result.mfa_token };
  }

  const failed = await adoptSession(result.session_token, add);
  if (failed) return { error: failed };
  redirect(await afterSignIn());
}

export async function verifyMfa(_prev: AuthState | null, formData: FormData): Promise<AuthState> {
  const mfaToken = String(formData.get("mfa_token") ?? "");
  const code = String(formData.get("code") ?? "").trim();
  const recoveryCode = String(formData.get("recovery_code") ?? "").trim();
  const add = isAddFlow(formData);
  if (!mfaToken) return { error: "Your sign-in expired. Please start over." };
  if (!code && !recoveryCode) {
    return { error: "Enter your authenticator code.", mfaRequired: true, mfaToken };
  }

  let session;
  try {
    session = await api.mfaVerify({
      mfa_token: mfaToken,
      code: code || undefined,
      recovery_code: recoveryCode || undefined,
    });
  } catch (err) {
    if (err instanceof ConnectionError) return { error: err.message, mfaRequired: true, mfaToken };
    if (err instanceof ApiError && err.status === 429) {
      return { error: "Too many attempts. Try again in a few minutes.", mfaRequired: true, mfaToken };
    }
    return { error: "That code didn't match. Try again.", mfaRequired: true, mfaToken };
  }

  const failed = await adoptSession(session.session_token, add);
  if (failed) return { error: failed, mfaRequired: true, mfaToken };
  redirect(await afterSignIn());
}

export async function signup(_prev: AuthState | null, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const organizationName = String(formData.get("organization_name") ?? "").trim();
  const inviteCode = String(formData.get("invite_code") ?? "").trim();
  const add = isAddFlow(formData);

  // Sent back with every refusal, so an error never clears the form.
  const typed = { email, name, organizationName, inviteCode };

  if (!email) return { ...typed, error: "Email is required." };
  if (password.length < 8) return { ...typed, error: "Password must be at least 8 characters." };
  if (add) {
    const blocked = await addBlocked();
    if (blocked) return { ...typed, error: blocked };
  }

  let token: string;
  try {
    token = (
      await api.signup({
        email,
        password,
        name: name || undefined,
        organization_name: organizationName || undefined,
        invite_code: inviteCode || undefined,
      })
    ).session_token;
  } catch (err) {
    if (err instanceof ConnectionError) return { ...typed, error: err.message };
    if (err instanceof ApiError) {
      if (err.status === 409) return { ...typed, error: "An account with that email already exists." };
      // 403 is the closed-beta gate; the API already words it for a person.
      return { ...typed, error: err.message };
    }
    return { ...typed, error: "Something went wrong creating your account." };
  }

  const failed = await adoptSession(token, add);
  if (failed) return { ...typed, error: failed };
  // Signed-in home is Mail. API keys live under Developers.
  redirect(await afterSignIn());
}

export async function forgotPassword(_prev: AuthState | null, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!email) return { error: "Enter your email." };
  try {
    const { confirm_first } = await api.forgotPassword(email);
    return { sent: true, email, confirmFirst: confirm_first };
  } catch (err) {
    if (err instanceof ApiError && err.status === 429) return { error: "Too many attempts. Try again in a few minutes.", email };
    if (err instanceof ConnectionError || err instanceof ApiError) return { error: err.message, email };
    return { error: "Something went wrong. Try again.", email };
  }
}

export async function resetPassword(_prev: AuthState | null, formData: FormData): Promise<AuthState> {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("password") ?? "");
  if (!token) return { error: "This reset link is invalid." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };

  try {
    await api.resetPassword({ token, password });
  } catch (err) {
    if (err instanceof ConnectionError) return { error: err.message };
    if (err instanceof ApiError) {
      return err.status === 400 ? { error: "This link has been used or has expired.", expired: true } : { error: err.message };
    }
    return { error: "Something went wrong resetting your password." };
  }

  redirect("/login?reset=1");
}

/** Resend the verification email to the signed-in user (used by the banner). */
export async function resendVerification(): Promise<{ sent?: boolean; error?: string }> {
  try {
    await api.resendVerification();
    return { sent: true };
  } catch (err) {
    // 409: we can't email this address yet — the API's message says why and
    // what to do, in product words. Anything else stays generic.
    if (err instanceof ApiError && err.status === 409) return { error: err.message };
    return { error: "Couldn't resend right now. Try again in a moment." };
  }
}
