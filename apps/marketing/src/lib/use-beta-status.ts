"use client";

import { useEffect, useState } from "react";
import { signupHrefFor, type BetaStatusLike } from "./signup-door";
import { dashboardUrl, signupUrl } from "./links";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "https://api.rootmail.io";

export type BetaStatus = {
  closed?: boolean;
  open_try?: boolean;
  seats_total?: number;
  seats_left?: number;
  accepting?: boolean;
};

// One request per page view, shared by the strip, the nav and every CTA.
let pending: Promise<BetaStatus | null> | null = null;
function loadBetaStatus(): Promise<BetaStatus | null> {
  pending ??= fetch(`${API_URL}/v1/beta/status`)
    .then((r) => (r.ok ? (r.json() as Promise<BetaStatus>) : null))
    .catch(() => null);
  return pending;
}

/** The API's beta status, or null until (and unless) it arrives. */
export function useBetaStatus(): BetaStatus | null {
  const [status, setStatus] = useState<BetaStatus | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadBetaStatus().then((s) => {
      if (!cancelled) setStatus(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return status;
}

/** Where "Start free" goes: the build's choice first, then the API's. */
export function useSignupHref(): string {
  const status = useBetaStatus();
  return signupHrefFor(status as BetaStatusLike, signupUrl, `${dashboardUrl}/signup`);
}
