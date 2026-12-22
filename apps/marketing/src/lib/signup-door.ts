/**
 * Which door "Start free" opens: the dashboard's signup form, or the /beta
 * waitlist.
 *
 * The API decides whether a stranger can create an account (`/v1/beta/status`:
 * `closed`, and `open_try` for codeless signup while the beta is still closed).
 * This site used to decide separately, from NEXT_PUBLIC_BETA_CLOSED baked in at
 * build time, so opening signup meant flipping the API AND rebuilding this
 * site, and the two could disagree for as long as nobody did the second half.
 * Now the build value is only the first paint; the API's answer replaces it as
 * soon as it arrives, so the site follows the API on its own.
 */
export type BetaStatusLike = { closed?: unknown; open_try?: unknown } | null;

/** True when the API will create an account without an invite code. */
export function signupIsOpen(status: BetaStatusLike): boolean | null {
  if (!status) return null; // unknown: keep whatever the build said
  if (status.closed === false) return true;
  if (status.closed === true) return status.open_try === true;
  return null;
}

export function signupHrefFor(status: BetaStatusLike, fallback: string, dashboardSignup: string): string {
  const open = signupIsOpen(status);
  if (open === null) return fallback;
  return open ? dashboardSignup : "/beta";
}
