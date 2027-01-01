"use client";

import { useState } from "react";
import { Check, CornerDownLeft, Pause, Play, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * "Built around how you send": four small things to press, each one a real
 * behaviour of the product (thresholds and rules match the API). Wispr Flow's
 * feature grid, where every tile is a working toy rather than a paragraph.
 */

function Tile({
  title,
  body,
  children,
  className,
  tone,
}: {
  title: string;
  body: string;
  children: React.ReactNode;
  className?: string;
  /** The tile's own colour, an HSL triple. */
  tone: string;
}) {
  // One coloured surface per tile, its controls sitting straight on it in
  // white: no box inside a box. The tile restates its own light tokens
  // (`.tile-tone`), so it is equally bright on a light or a dark page.
  return (
    <article style={{ "--tile": tone } as React.CSSProperties} className={cn("tile-tone lift flex min-w-0 flex-col rounded-[1.75rem] p-5 sm:p-7", className)}>
      <div className="flex-1">{children}</div>
      <h3 className="mt-6 text-lg font-semibold tracking-heading">{title}</h3>
      <p className="mt-1.5 text-[15px] leading-relaxed text-ink-muted">{body}</p>
    </article>
  );
}

/* 1. Each customer's own domain: type one, see the from-line change. */
function TheirAddress() {
  const [domain, setDomain] = useState("sunsetvillas.com");
  const clean = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[^a-z0-9.-]/g, "") || "sunsetvillas.com";
  return (
    <div className="space-y-3">
      <label className="block text-xs font-medium text-ink-muted" htmlFor="try-domain">Your customer&apos;s web address</label>
      <input
        id="try-domain"
        value={domain}
        onChange={(e) => setDomain(e.target.value.slice(0, 40))}
        className="h-11 w-full rounded-xl border border-ink/15 bg-card px-3.5 text-[15px] font-medium outline-none transition-shadow focus:border-brass-text/60 focus:ring-4 focus:ring-brass-text/15"
      />
      <div className="rounded-xl bg-card p-3 text-sm shadow-e1">
        <p className="text-ink-muted">From</p>
        <p className="truncate font-semibold">bookings@{clean}</p>
        <p className="mt-2 text-xs text-ink-muted">Your product sends it. The person reading it only ever sees {clean}.</p>
      </div>
    </div>
  );
}

/* 3. Unsubscribe only stops what they asked to stop. */
function Unsubscribe() {
  const [out, setOut] = useState(false);
  const rows = [
    { name: "Spring newsletter", kind: "Newsletter", stops: true },
    { name: "Order #4821 receipt", kind: "Receipt", stops: false },
    { name: "Reset your password", kind: "Account", stops: false },
  ];
  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {rows.map((r) => {
          const stopped = out && r.stops;
          return (
            <li key={r.name} className="flex items-center gap-3 rounded-xl bg-card px-3 py-2.5 text-sm shadow-e1">
              <span className={cn("min-w-0 flex-1 truncate font-medium transition-opacity", stopped && "line-through opacity-50")}>{r.name}</span>
              <span
                className={cn(
                  "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold transition-colors",
                  stopped ? "bg-stopped-tint text-stopped" : "bg-foreground/[0.07] text-foreground",
                )}
              >
                {stopped ? "Stopped" : "Arrives"}
              </span>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        aria-pressed={out}
        onClick={() => setOut((v) => !v)}
        className="press min-h-10 w-full rounded-full border border-ink/15 bg-card text-sm font-semibold hover:border-ink/30"
      >
        {out ? "Undo the unsubscribe" : "Press “unsubscribe” in the newsletter"}
      </button>
    </div>
  );
}

/* 2. Pause one customer by hand: their email waits for you, the others' goes on. */
const CUSTOMERS = ["sunsetvillas.com", "northlakegym.com", "harbourclinic.com"];
function PauseOne() {
  const [paused, setPaused] = useState<string | null>(null);
  return (
    <ul className="space-y-2 text-sm">
      {CUSTOMERS.map((c) => {
        const off = paused === c;
        return (
          <li key={c} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5 shadow-e1 transition-colors duration-interaction", off ? "bg-stopped-tint" : "bg-card")}>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{c}</span>
              <span aria-live="polite" className={cn("block text-xs", off ? "font-medium text-[hsl(8_68%_36%)]" : "text-ink-muted")}>{off ? "Paused by you" : "Sending"}</span>
            </span>
            <button
              type="button"
              aria-pressed={off}
              aria-label={off ? `Resume ${c}` : `Pause ${c}`}
              onClick={() => setPaused(off ? null : c)}
              className="press grid size-10 shrink-0 place-items-center rounded-full border border-ink/15 bg-card hover:border-ink/30"
            >
              {off ? <Play className="size-4" aria-hidden="true" /> : <Pause className="size-4" aria-hidden="true" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/* 4. Replies land in one shared inbox, with your email underneath. */
function Replies() {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="press flex w-full items-center gap-3 rounded-xl bg-card px-3 py-2.5 text-left text-sm shadow-e1"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brass-tint text-xs font-bold text-brass-text">AO</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">Ana Okafor</span>
          <span className="block truncate text-xs text-ink-muted">Could we get a late checkout on the 17th?</span>
        </span>
        <span className="size-2 rounded-full bg-brass" aria-label="unread" />
      </button>
      {open ? (
        <div className="animate-fade-rise space-y-2 rounded-xl bg-card p-3 text-sm shadow-e1">
          <p className="rounded-lg bg-well px-3 py-2 text-xs text-ink-muted">
            <span className="font-semibold text-foreground">Sunset Villas, 09:14</span> · Your booking is confirmed
          </p>
          <p className="leading-relaxed">Lovely, thank you! Could we get a late checkout on the 17th?</p>
          <p className="flex items-center gap-1.5 text-xs text-brass-text">
            <Sparkles className="size-3" aria-hidden="true" /> Her follow-up reminder was cancelled
          </p>
          <div className="flex gap-2 pt-1">
            <span className="inline-flex items-center gap-1 rounded-full bg-foreground px-3 py-1.5 text-xs font-semibold text-background">
              <CornerDownLeft className="size-3" aria-hidden="true" /> Reply
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-ink/15 px-3 py-1.5 text-xs font-semibold">
              <Check className="size-3" aria-hidden="true" /> Done
            </span>
          </div>
        </div>
      ) : (
        null
      )}
    </div>
  );
}

export function HandsOn() {
  return (
    <section className="cv-auto slab ground-linen ground-blush relative isolate mt-3 rounded-[2.5rem] md:rounded-[3.5rem]">
      <div className="container py-16 md:py-24">
      <div className="mx-auto max-w-2xl text-center">
        <h2 className="display-l text-balance">
          Built around <em>each of your customers.</em>
        </h2>
      </div>
      <div className="mx-auto mt-12 grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-6">
        <Tile
          className="md:col-span-4"
          tone="44 96% 70%"
          title="Every customer, their own domain"
          body="Add a customer by their web address. You get the records to paste, we check them, and tell you if one goes missing."
        >
          <TheirAddress />
        </Tile>
        <Tile
          className="md:col-span-2"
          tone="192 70% 82%"
          title="Pause one, leave the rest"
          body="A bill unpaid, a login leaked. Stop that customer's email with one press, and start it again with another."
        >
          <PauseOne />
        </Tile>
        <Tile
          className="md:col-span-2"
          tone="262 88% 87%"
          title="Unsubscribe means the newsletter"
          body="Marketing stops. Receipts and resets keep arriving."
        >
          <Unsubscribe />
        </Tile>
        <Tile
          className="md:col-span-4"
          tone="16 95% 83%"
          title="Replies come back to people"
          body="No more no-reply. Answers land in one inbox, filed under the customer they were for, with the original underneath."
        >
          <Replies />
        </Tile>
      </div>
      </div>
    </section>
  );
}
