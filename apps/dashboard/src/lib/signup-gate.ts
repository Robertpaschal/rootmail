import { API_URL } from "./rootmail";

/**
 * Does creating an account need an invite code right now?
 *
 * The API decides this (`/v1/beta/status`: `closed` and `open_try`), and the
 * signup page must say the same thing the API will enforce. Before this, the
 * form always printed "rootmail is in closed beta" over a code field, so the
 * day open try-out was switched on a stranger would still have been told they
 * need a code they cannot get.
 *
 * When the answer cannot be read, keep the closed-beta copy: telling someone a
 * code is optional when the API will refuse them is the worse mistake.
 */
export type SignupGate = { inviteRequired: boolean };

export function signupGateFrom(status: { closed?: unknown; open_try?: unknown } | null): SignupGate {
  if (!status) return { inviteRequired: true };
  const closed = status.closed !== false; // missing or odd value -> treat as closed
  const openTry = status.open_try === true;
  return { inviteRequired: closed && !openTry };
}

export async function signupGate(): Promise<SignupGate> {
  try {
    const res = await fetch(`${API_URL}/v1/beta/status`, { cache: "no-store" });
    if (!res.ok) return signupGateFrom(null);
    return signupGateFrom((await res.json()) as { closed?: unknown; open_try?: unknown });
  } catch {
    return signupGateFrom(null);
  }
}
