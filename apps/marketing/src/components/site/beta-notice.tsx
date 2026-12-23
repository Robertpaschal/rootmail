"use client";

import Link from "next/link";
import { useBetaStatus } from "@/lib/use-beta-status";

/**
 * The beta, said where the brand is: a small tag beside the logo in the nav,
 * part of the bar rather than a strip above it (owner, 23 Dec: the separate
 * strip "feels off from the whole app"). While signup needs an invite, the tag
 * is a link to the invite page; once anyone can try it, it is just the word.
 * The day the beta opens, it disappears on its own.
 */
export function BetaTag() {
  const status = useBetaStatus();
  const closed = status ? status.closed !== false : process.env.NEXT_PUBLIC_BETA_CLOSED !== "false";
  if (!closed) return null;
  const openTry = status?.open_try === true;
  const cls =
    "inline-flex h-6 items-center rounded-full bg-brass/20 px-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-brass-text ring-1 ring-inset ring-brass/30";
  return openTry ? (
    <span className={cls}>Beta</span>
  ) : (
    <Link href="/beta" className={cls}>
      Invite only
    </Link>
  );
}
