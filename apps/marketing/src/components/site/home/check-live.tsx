"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Minus } from "lucide-react";

const DOMAIN = "yourbusiness.com";
const RECORDS = [
  { name: "SPF", what: "Who may send as you", state: "found", value: "v=spf1 include:amazonses.com ~all" },
  { name: "DKIM", what: "Your signature", state: "found", value: "rm._domainkey · 2048-bit" },
  { name: "DMARC", what: "What to do with fakes", state: "weak", value: "p=none · watching only" },
  { name: "BIMI", what: "Your logo in the inbox", state: "missing", value: "not published" },
] as const;

/**
 * The check, playing by itself: a domain types into a bar, then the four
 * records it publishes resolve one after another, drawn the way /check draws
 * them: a solid line where a record was found, dotted where it is weak or
 * missing. It plays while on screen and loops; under reduced motion it shows
 * the finished check.
 */
export function CheckLive() {
  const root = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState<number>(DOMAIN.length);
  const [shown, setShown] = useState<number>(RECORDS.length);
  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer = 0;
    let step = 0;
    const total = DOMAIN.length + RECORDS.length * 6 + 26;
    const tick = () => {
      step = (step + 1) % total;
      setTyped(Math.min(step, DOMAIN.length));
      setShown(Math.max(0, Math.min(RECORDS.length, Math.floor((step - DOMAIN.length - 3) / 6) + 1)));
      timer = window.setTimeout(tick, step < DOMAIN.length ? 70 : 110);
    };
    const io = new IntersectionObserver(([e]) => {
      window.clearTimeout(timer);
      if (e.isIntersecting) {
        step = 0;
        setTyped(0);
        setShown(0);
        timer = window.setTimeout(tick, 400);
      }
    });
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
    };
  }, []);
  const done = shown === RECORDS.length;
  const found = RECORDS.filter((r) => r.state === "found").length;

  return (
    <div ref={root} aria-hidden="true" className="relative w-full rounded-[2rem] bg-card p-4 shadow-e3 sm:p-5">
      <div className="flex items-center gap-3 rounded-full bg-well px-4 py-3 font-mono text-[15px]">
        <span className="size-2.5 shrink-0 rounded-full bg-brass motion-safe:animate-pulse" />
        <span className="min-w-0 truncate">
          {DOMAIN.slice(0, typed)}
          <span className="ml-px inline-block h-[1.1em] w-[2px] translate-y-[0.15em] bg-foreground motion-safe:animate-blink" />
        </span>
      </div>
      <ul className="mt-3 space-y-2">
        {RECORDS.map((r, i) => {
          const on = i < shown;
          return (
            <li
              key={r.name}
              className="grid grid-cols-[3.75rem_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl px-3 py-2.5 transition-[opacity,transform,background-color] duration-narrative"
              style={{ opacity: on ? 1 : 0.35, backgroundColor: on ? "hsl(var(--well) / 0.6)" : "transparent" }}
            >
              <span className="font-mono text-sm font-semibold">{r.name}</span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{r.what}</span>
                <span className="relative mt-1.5 block h-0.5 overflow-hidden">
                  <span
                    className={`absolute inset-y-0 left-0 transition-[width] duration-narrative ease-narrative ${r.state === "found" ? "bg-foreground" : "border-t-2 border-dotted border-foreground/50"}`}
                    style={{ width: on ? "100%" : "0%" }}
                  />
                </span>
                <span className="mt-1 block truncate font-mono text-[11px] text-ink-muted">{on ? r.value : "looking…"}</span>
              </span>
              <span
                className={`grid size-8 place-items-center rounded-full transition-transform duration-narrative ${r.state === "found" ? "bg-foreground text-background" : r.state === "weak" ? "bg-brass/30 text-brass-text" : "bg-muted text-ink-muted"}`}
                style={{ transform: on ? "scale(1)" : "scale(0)" }}
              >
                {r.state === "found" ? <Check className="size-4" /> : <Minus className="size-4" />}
              </span>
            </li>
          );
        })}
      </ul>
      <div
        // Always there, so the card is never half empty while it works.
        className={`mt-3 flex items-center justify-between rounded-2xl px-4 py-3 text-sm font-semibold transition-colors duration-narrative ${done ? "bg-foreground text-background" : "bg-well text-ink-muted"}`}
      >
        <span>{done ? `${found} of 4 in place` : `${shown} of 4 checked`}</span>
        <span className={`font-mono text-xs transition-opacity duration-narrative ${done ? "opacity-80" : "opacity-0"}`}>DMARC next</span>
      </div>
    </div>
  );
}
