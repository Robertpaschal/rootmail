const API_URL = process.env.ROOTMAIL_API_URL ?? "http://localhost:4000";

/**
 * What an account can send today, served from the same settings the API enforces.
 * The prices themselves are in plan-model.ts.
 */
export type BetaLimits = { active: boolean; daily_send_cap: number; open_try?: boolean; open_try_daily_send_cap?: number };

/** If the API can't be reached we would rather promise too little than too much. */
const CAREFUL: BetaLimits = { active: true, daily_send_cap: 12, open_try: true, open_try_daily_send_cap: 3 };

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
