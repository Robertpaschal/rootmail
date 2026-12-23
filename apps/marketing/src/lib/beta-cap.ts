import type { PublicPricing } from "./pricing";

/**
 * The daily send cap the pricing copy should quote, and whether signup is open.
 *
 * While signup is open and our own route is still in Amazon's sandbox, a new
 * account without an invite gets the open-try cap, which is smaller than the
 * invited-beta one. Quoting the beta cap to everyone would promise a stranger
 * more than they can send, so the open-try cap wins whenever the API serves it.
 * Returns null when no cap applies and the line should not show.
 */
export function betaSendCap(beta: PublicPricing["beta"]): { cap: number; open: boolean } | null {
  if (!beta?.active) return null;
  const openCap = beta.open_try_daily_send_cap;
  if (typeof openCap === "number") return { cap: openCap, open: true };
  return { cap: beta.daily_send_cap, open: false };
}
