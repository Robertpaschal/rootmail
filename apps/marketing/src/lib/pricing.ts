import { OUR_SETUP_TODAY } from "@rootmail/core/pricing";

const API_URL = process.env.ROOTMAIL_API_URL ?? "http://localhost:4000";

/**
 * What an account can send today, served from the same settings the API enforces.
 * The prices themselves are in plan-model.ts.
 */
export type BetaLimits = { active: boolean; daily_send_cap: number };

/** If the API can't be reached: still held, at the number it starts from. */
const CAREFUL: BetaLimits = { active: true, daily_send_cap: OUR_SETUP_TODAY.perAccount };

/** Cached for a minute. Undefined once the beta is over. */
export async function getBetaLimits(): Promise<BetaLimits | undefined> {
  try {
    const res = await fetch(new URL("/v1/pricing", API_URL), { next: { revalidate: 60 } });
    if (!res.ok) return CAREFUL;
    return ((await res.json()) as { beta?: BetaLimits }).beta;
  } catch {
    return CAREFUL;
  }
}
