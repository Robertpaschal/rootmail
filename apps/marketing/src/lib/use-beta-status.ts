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

/**
 * What the build knew, for the first paint and for readers that run no
 * script (link previews, crawlers). It must say the same thing the API says
 * today, so set the repo variables NEXT_PUBLIC_BETA_CLOSED and
 * NEXT_PUBLIC_OPEN_TRY whenever the API's OPEN_TRY changes.
 */
const BUILD_STATUS: BetaStatus = {
  closed: (process.env.NEXT_PUBLIC_BETA_CLOSED ?? "true") !== "false",
  open_try: process.env.NEXT_PUBLIC_OPEN_TRY === "true",
};

/** The API's beta status; the build's answer until the API's arrives. */
export function useBetaStatus(): BetaStatus | null {
  const [status, setStatus] = useState<BetaStatus | null>(BUILD_STATUS);
  useEffect(() => {
    let cancelled = false;
    loadBetaStatus().then((s) => {
      // No answer from the API: keep what the build knew, never fall back to "invite only".
      if (!cancelled && s) setStatus(s);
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
