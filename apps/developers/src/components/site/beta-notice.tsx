"use client";

import { useEffect, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "https://api.rootmail.io";

/**
 * The beta, said where the brand is: a small tag in the nav beside the logo,
 * part of the bar rather than a strip above it (owner, 23 Dec). It reads the
 * same public beta flag the strip used to, and disappears on its own the day
 * the beta ends.
 */
export function BetaTag() {
  const [closed, setClosed] = useState(true);
  useEffect(() => {
    let cancelled = false;
    fetch(`${API_URL}/v1/pricing`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.beta) setClosed(d.beta.active !== false);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  if (!closed) return null;
  return (
    <span className="inline-flex h-6 items-center rounded-full bg-brass/20 px-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-brass-text ring-1 ring-inset ring-brass/30">
      Beta
    </span>
  );
}
