"use client";

import { useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { dashboardUrl } from "@/lib/links";
import { useBetaStatus } from "@/lib/use-beta-status";

/**
 * The strip that stops a stranger wasting their time.
 *
 * Without it the site offers a Sign up button that cannot work: the door needs
 * an invite code, and the visitor only finds out after filling in a form. That
 * is the kind of small dishonesty people remember, and it costs us the exact
 * person who was interested enough to try.
 *
 * ── Why this is a client component ──────────────────────────────────────────
 *
 * It lives in the root layout, and the marketing site is statically generated,
 * so anything fetched on the server here is fixed at BUILD time — in CI, where
 * the API is unreachable. Two earlier attempts died on that. First the count
 * froze at whatever the build produced. Then a Suspense boundary hid the
 * problem rather than solving it: Next prerenders the fallback into the HTML
 * but does not register the client components inside it, so the fetching
 * component shipped as dead code and never ran on a single page.
 *
 * Hence no server fetch and no boundary. The strip renders its honest sentence
 * immediately — which alone tells a visitor what they need — and the seat count
 * appears when it arrives. A failed request leaves the sentence standing rather
 * than an error or, worse, a wrong number.
 */
export function BetaNotice() {
  const status = useBetaStatus();
  // Until the API answers, the build's own flag decides, so the first paint
  // already has (or lacks) the strip and nothing moves when the answer lands.
  const closed = status ? status.closed !== false : process.env.NEXT_PUBLIC_BETA_CLOSED !== "false";
  // Open try-out: the beta is still on, but nobody needs a code to get in.
  // The strip then says so and points straight at signup, so it never tells a
  // visitor to ask for something they don't need.
  const openTry = closed && status?.open_try === true;
  const seats =
    status && typeof status.seats_left === "number"
      ? { left: status.seats_left, total: status.seats_total ?? 0 }
      : null;
  const strip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!closed || !strip.current) return;
    const update = () => document.documentElement.style.setProperty("--beta-notice-h", `${strip.current?.getBoundingClientRect().height ?? 0}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(strip.current);
    return () => { observer.disconnect(); document.documentElement.style.removeProperty("--beta-notice-h"); };
  }, [closed]);

  // The day the beta opens, this disappears on its own.
  if (!closed) return null;

  const full = !openTry && seats !== null && seats.total > 0 && seats.left < 1;

  return (
    <div ref={strip} className="beta-strip sticky top-0 z-[60] backdrop-blur">
      {/* The nav sticks BELOW this strip rather than under it. Declaring the
          height here means an open beta — where nothing renders — leaves the
          nav flush at the top, with no constant to remember to remove. */}
      <style>{":root{--beta-notice-h:52px}"}</style>
      <div className="container flex flex-nowrap items-center justify-center gap-x-3 py-1 text-center text-sm sm:flex-wrap">
        {/* `text-brass-text`, not `text-primary`. The brass FILL is 2.05:1 on
            this ground at 12px/600 — measured — and `--brass-text` is the
            darker cut that exists for exactly this: 4.80:1. The fill value is
            for things you press, not for words you read. */}
        <span className="rounded bg-secondary px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-brass-text">
          {openTry ? "Beta" : full ? "Beta full" : "Closed beta"}
        </span>

        {/* On phones the sentence is left out so the strip is always one row:
            its height then cannot change when the live status arrives, which
            was the only layout shift on the site. Badge and link say enough. */}
        {openTry ? (
          <span className="hidden text-muted-foreground sm:inline">No invite code needed to try it.</span>
        ) : full ? (
          <span className="hidden text-muted-foreground sm:inline">
            This round is full. Join the list for the next opening.
          </span>
        ) : (
          <span className="hidden text-muted-foreground sm:inline">
            Invite-only access.{" "}
            {seats && seats.total > 0 ? (
              <span className="text-foreground">
                {seats.left} {seats.left === 1 ? "place" : "places"} left in this round.
              </span>
            ) : null}
          </span>
        )}

        <Link
          href={openTry ? `${dashboardUrl}/signup` : "/beta"}
          className="inline-flex min-h-11 items-center gap-1 font-medium text-foreground underline underline-offset-4"
        >
          {openTry ? "Start free" : full ? "Get on the list" : "Ask for an invite"}
          <ArrowRight className="size-3.5" />
        </Link>
      </div>
    </div>
  );
}
