"use client";

import { useEffect, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "https://api.rootmail.io";

type Beta = { active?: boolean; daily_send_cap?: number; open_try?: boolean; open_try_daily_send_cap?: number };

/** What the API says about the beta. Null until it answers, or if it can't. */
function useBeta(): Beta | null {
  const [beta, setBeta] = useState<Beta | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(`${API_URL}/v1/pricing`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d) setBeta(d.beta ?? { active: false });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return beta;
}

/** The two ways to send today, beside the monthly number. The daily limit is our setup's, never the account's. */
export function BetaDailyLine({ className }: { className?: string }) {
  const beta = useBeta();
  if (beta && !beta.active) return null;
  const n = beta?.open_try ? beta.open_try_daily_send_cap : beta?.daily_send_cap;
  return <span className={className}>Through your own provider you can send from day one, up to your limit there. Our setup takes {n ?? "a few"} a day for now, to inboxes you&apos;ve confirmed.</span>;
}

/**
 * The beta, said where the brand is: a small tag in the nav beside the logo,
 * part of the bar rather than a strip above it (owner, 23 Dec). It reads the
 * same public beta flag the strip used to, and disappears on its own the day
 * the beta ends.
 */
export function BetaTag() {
  const beta = useBeta();
  if (beta && !beta.active) return null;
  return (
    <span className="inline-flex h-6 items-center rounded-full bg-foreground/[0.07] px-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
      Beta
    </span>
  );
}
