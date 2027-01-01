"use client";

import { useEffect, useRef } from "react";
import { HeroPlanes } from "./hero-planes";

/**
 * Messy in, clear out. Raw provider replies drift in from the left as grey
 * text, pass through the Rootmail pill, and leave on the right as plain
 * sentences on a dark ribbon. It is the whole product in one picture: we read
 * the jargon so you don't have to.
 *
 * Every sentence on the right is something Rootmail does today (a reply lands
 * in your inbox, a bad address goes on your do-not-send list). It is
 * decoration, so it is hidden from assistive tech and from phones, where the
 * text would be too small to read. The animation is SVG text sliding along a
 * path; it pauses off screen and never starts under reduced motion.
 *
 * Each drawing has a compositor layer of its own, so moving the words repaints
 * the words and not the light and dots behind them. Two copies of a sentence
 * are enough to loop: one pass is longer than the path it runs along.
 */
export const RAW =
  "250 2.0.0 OK queued as 7f3a1c · DSN 5.1.1 user unknown · feedback-id 0100018c3e · complaint-type abuse · 421 4.7.0 try again later · in-reply-to <a9f2@mail> · ";
export const CLEAR =
  "Accepted by Ana's mail provider · Bob's address doesn't exist, so it's on your do-not-send list · Cara replied, and it's in your inbox · Dan marked it as spam, so he won't get your newsletter again · ";

export function Ribbon() {
  // Both drawings are in the page's own HTML and CSS shows the one that fits,
  // so the ribbon is there at the first paint. Mounted after load it was the
  // last large thing to appear, which is what a slow phone was waiting for.
  // The hidden one costs no layout.
  const box = useRef<HTMLDivElement>(null);
  // The words travel along the ribbon on a slow drift AND with your scroll:
  // scrolling down pushes the raw codes into the pill faster and pulls the
  // plain sentences out the other side, so the strip answers your thumb. It
  // runs only while on screen, and never under reduced motion.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Only the drawing that is showing moves. Each is asked for by name: the
    // planes in the same box are drawings too.
    const words = (width: "phone" | "wide") => Array.from(el.querySelectorAll<SVGTextPathElement>(`[data-ribbon="${width}"] textPath`));
    const phone = words("phone");
    const wide = words("wide");
    const mq = window.matchMedia("(min-width: 768px)");
    let frame = 0;
    let visible = false;
    let last = 0;
    // Counted from the first move, so the words set off from where they were
    // drawn instead of jumping.
    let from: { now: number; y: number } | null = null;
    const tick = (now: number) => {
      if (now - last < 32) {
        frame = visible ? requestAnimationFrame(tick) : 0;
        return;
      }
      last = now;
      from ??= { now, y: window.scrollY };
      const t = (now - from.now) / 1000;
      const y = window.scrollY - from.y;
      for (const tp of mq.matches ? wide : phone) {
        const range = Number(tp.dataset.range);
        const moved = t * Number(tp.dataset.rate) + y * Number(tp.dataset.scroll) + (tp.dataset.dir === "in" ? range / 2 : 0);
        const m = ((moved % range) + range) % range;
        tp.setAttribute("startOffset", (tp.dataset.dir === "in" ? m - range : -m).toFixed(1));
      }
      frame = visible ? requestAnimationFrame(tick) : 0;
    };
    // The loop starts once the page has settled (the first touch, scroll or
    // key, or a moment after load), so it never competes with the
    // first paint and hydration on a slow phone. Until then the words rest
    // where they were drawn.
    let ready = false;
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (ready && visible && !frame) frame = requestAnimationFrame(tick);
    });
    io.observe(el);
    const start = () => {
      if (ready) return;
      ready = true;
      if (visible && !frame) frame = requestAnimationFrame(tick);
    };
    const events = ["pointerdown", "scroll", "keydown", "wheel", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, start, { once: true, passive: true }));
    const idle = window.setTimeout(start, 1200);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
      window.clearTimeout(idle);
      events.forEach((e) => window.removeEventListener(e, start));
    };
  }, []);

  return (
    <div ref={box} aria-hidden="true" className="relative">
      <HeroPlanes />
      <div className="relative mx-auto -mb-4 mt-8 aspect-[390/250] w-full md:hidden">
        <svg data-ribbon="phone" viewBox="0 0 390 250" className="h-auto w-full overflow-visible will-change-transform">
          <defs>
            <path id="rm-in-p" d="M -60 92 C 30 70, 90 132, 160 124" />
            <path id="rm-out-p" d="M 232 124 C 300 116, 330 184, 450 176" />
          </defs>
          <text className="fill-muted-foreground" style={{ fontSize: 12.5, fontFamily: "var(--font-mono)" }}>
            <textPath href="#rm-in-p" startOffset="-650" data-dir="in" data-range="1300" data-rate="38" data-scroll="0.9">
              {RAW.repeat(2)}
            </textPath>
          </text>
          <use href="#rm-out-p" stroke="hsl(var(--plum))" strokeWidth="36" strokeLinecap="round" fill="none" />
          <text style={{ fontSize: 14.5, fontWeight: 600, fill: "hsl(40 33% 96%)" }} dy="5">
            <textPath href="#rm-out-p" startOffset="0" data-dir="out" data-range="1640" data-rate="41" data-scroll="1.1">
              {CLEAR.repeat(2)}
            </textPath>
          </text>
          <g transform="translate(196 124) scale(0.82)">
            <RibbonPill />
          </g>
        </svg>
      </div>
      <div className="relative mx-auto -mb-6 mt-10 hidden aspect-[1440/220] max-w-[90rem] md:block">
        <svg data-ribbon="wide" viewBox="0 0 1440 220" className="h-auto w-full overflow-visible will-change-transform">
          <defs>
            <path id="rm-in" d="M -40 170 C 220 40, 420 210, 690 118" />
            <path id="rm-out" d="M 750 118 C 980 30, 1160 210, 1480 70" />
          </defs>
          <text className="fill-muted-foreground" style={{ fontSize: 17, fontFamily: "var(--font-mono)" }}>
            <textPath href="#rm-in" startOffset="-700" data-dir="in" data-range="1400" data-rate="37" data-scroll="0.8">
              {RAW.repeat(2)}
            </textPath>
          </text>
          <use href="#rm-out" stroke="hsl(var(--plum))" strokeWidth="46" strokeLinecap="round" fill="none" />
          <text style={{ fontSize: 19, fontWeight: 600, fill: "hsl(40 33% 96%)" }} dy="6.5">
            <textPath href="#rm-out" startOffset="0" data-dir="out" data-range="1640" data-rate="39" data-scroll="1">
              {CLEAR.repeat(2)}
            </textPath>
          </text>
          <g transform="translate(720 118)">
            <RibbonPill />
          </g>
        </svg>
      </div>
    </div>
  );
}

/** The Rootmail pill the words pass through, drawn around (0, 0). Shared with
 *  the share card (app/share/home), so the card is the same drawing. */
export function RibbonPill() {
  return (
    <>
      <rect x="-66" y="-28" width="132" height="56" rx="28" className="fill-card" stroke="hsl(var(--ink))" strokeWidth="2.5" />
      <rect x="-52" y="-14" width="28" height="28" rx="8" fill="hsl(var(--brass))" />
      <path d="M -45 -5 L -38 1 L -31 -5 M -45 -5 V 6 H -31 V -5" stroke="hsl(var(--brass-ink))" strokeWidth="2" fill="none" strokeLinejoin="round" />
      <text x="-16" y="6" style={{ fontSize: 17, fontWeight: 600 }} className="fill-foreground">
        rootmail
      </text>
    </>
  );
}
