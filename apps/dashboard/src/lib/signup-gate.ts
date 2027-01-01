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
/**
 * `amazonEmail` says what the "expect an email from Amazon" note should say:
 *  - "required": none of our mail, the verification email included, reaches
 *    the account until it clicks Amazon's confirmation (our own mail is on our
 *    sandboxed SES account);
 *  - "optional": our mail arrives normally, and Amazon's confirmation only
 *    unlocks real test sends to their own inbox (customer route sandboxed);
 *  - null: no Amazon email is coming.
 * Unreadable or older API: "required", the copy that was always shown.
 */
export type SignupGate = { inviteRequired: boolean; amazonEmail: "required" | "optional" | null };

type BetaStatus = {
  closed?: unknown;
  open_try?: unknown;
  platform_mail_sandboxed?: unknown;
  own_route_sandboxed?: unknown;
};

export function signupGateFrom(status: BetaStatus | null): SignupGate {
  if (!status) return { inviteRequired: true, amazonEmail: "required" };
  const closed = status.closed !== false; // missing or odd value -> treat as closed
  const openTry = status.open_try === true;
  const amazonEmail =
    status.platform_mail_sandboxed === false
      ? status.own_route_sandboxed === false
        ? null
        : "optional"
      : "required";
  return { inviteRequired: closed && !openTry, amazonEmail };
}

export async function signupGate(): Promise<SignupGate> {
  try {
    const res = await fetch(`${API_URL}/v1/beta/status`, { cache: "no-store" });
    if (!res.ok) return signupGateFrom(null);
    return signupGateFrom((await res.json()) as BetaStatus);
  } catch {
    return signupGateFrom(null);
  }
}
