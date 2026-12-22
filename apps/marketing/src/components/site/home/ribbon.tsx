"use client";

import { useEffect, useRef, useState } from "react";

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
 */
const RAW =
  "250 2.0.0 OK queued as 7f3a1c · DSN 5.1.1 user unknown · feedback-id 0100018c3e · complaint-type abuse · 421 4.7.0 try again later · in-reply-to <a9f2@mail> · ";
const CLEAR =
  "Accepted by Ana's mail provider · Bob's address doesn't exist, so it's on your do-not-send list · Cara replied, and it's in your inbox · Dan marked it as spam, so he won't get your newsletter again · ";

export function Ribbon() {
  const svg = useRef<SVGSVGElement>(null);
  // The drawing is mounted after the page has loaded (on a phone, once the
  // browser is idle), so it never competes with the first paint or with
  // hydration. Its box is reserved up front (aspect-ratio), so nothing moves
  // when it appears.
  const [show, setShow] = useState<"phone" | "wide" | null>(null);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const apply = () => setShow(mq.matches ? "wide" : "phone");
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1200));
    const cancelIdle = window.cancelIdleCallback ?? window.clearTimeout;
    const handle = mq.matches ? (apply(), 0) : idle(apply);
    mq.addEventListener("change", apply);
    return () => {
      if (handle) cancelIdle(handle);
      mq.removeEventListener("change", apply);
    };
  }, []);
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.pauseAnimations();
      return;
    }
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) el.unpauseAnimations();
      else el.pauseAnimations();
    });
    io.observe(el);
    return () => io.disconnect();
  }, [show]);

  return (
    <>
      <div aria-hidden="true" className="relative mx-auto -mb-4 mt-8 aspect-[390/250] w-full md:hidden">
        {show === "phone" ? (
          <svg ref={svg} viewBox="0 0 390 250" className="h-auto w-full overflow-visible">
            <defs>
              <path id="rm-in-p" d="M -40 34 C 110 0, 70 132, 160 124" />
              <path id="rm-out-p" d="M 232 124 C 320 120, 300 236, 440 214" />
            </defs>
            <text className="fill-muted-foreground" style={{ fontSize: 12.5, fontFamily: "var(--font-mono)" }}>
              <textPath href="#rm-in-p" startOffset="0">
                {RAW.repeat(3)}
                <animate attributeName="startOffset" from="-1300" to="0" dur="34s" repeatCount="indefinite" />
              </textPath>
            </text>
            <use href="#rm-out-p" stroke="hsl(var(--plum))" strokeWidth="36" strokeLinecap="round" fill="none" />
            <text style={{ fontSize: 14.5, fontWeight: 600, fill: "hsl(40 33% 96%)" }} dy="5">
              <textPath href="#rm-out-p" startOffset="0">
                {CLEAR.repeat(3)}
                <animate attributeName="startOffset" from="0" to="-1640" dur="40s" repeatCount="indefinite" />
              </textPath>
            </text>
            <g transform="translate(196 124) scale(0.82)">
              <rect x="-66" y="-28" width="132" height="56" rx="28" className="fill-card" stroke="hsl(var(--ink))" strokeWidth="2.5" />
              <rect x="-52" y="-14" width="28" height="28" rx="8" fill="hsl(var(--brass))" />
              <path d="M -45 -5 L -38 1 L -31 -5 M -45 -5 V 6 H -31 V -5" stroke="hsl(var(--brass-ink))" strokeWidth="2" fill="none" strokeLinejoin="round" />
              <text x="-16" y="6" style={{ fontSize: 17, fontWeight: 600 }} className="fill-foreground">
                rootmail
              </text>
            </g>
          </svg>
        ) : null}
      </div>
    <div aria-hidden="true" className="relative mx-auto -mb-6 mt-10 hidden aspect-[1440/220] max-w-[90rem] md:block">
      {show === "wide" ? (
      <svg ref={svg} viewBox="0 0 1440 220" className="h-auto w-full overflow-visible">        <defs>
          <path id="rm-in" d="M -40 170 C 220 40, 420 210, 690 118" />
          <path id="rm-out" d="M 750 118 C 980 30, 1160 210, 1480 70" />
        </defs>
        <text className="fill-muted-foreground" style={{ fontSize: 17, fontFamily: "var(--font-mono)" }}>
          <textPath href="#rm-in" startOffset="0">
            {RAW.repeat(4)}
            <animate attributeName="startOffset" from="-1400" to="0" dur="38s" repeatCount="indefinite" />
          </textPath>
        </text>
        <use href="#rm-out" stroke="hsl(var(--plum))" strokeWidth="46" strokeLinecap="round" fill="none" />
        <text style={{ fontSize: 19, fontWeight: 600, fill: "hsl(40 33% 96%)" }} dy="6.5">
          <textPath href="#rm-out" startOffset="0">
            {CLEAR.repeat(4)}
            <animate attributeName="startOffset" from="0" to="-1640" dur="42s" repeatCount="indefinite" />
          </textPath>
        </text>
        <g transform="translate(720 118)">
          <rect x="-66" y="-28" width="132" height="56" rx="28" className="fill-card" stroke="hsl(var(--ink))" strokeWidth="2.5" />
          <rect x="-52" y="-14" width="28" height="28" rx="8" fill="hsl(var(--brass))" />
          <path d="M -45 -5 L -38 1 L -31 -5 M -45 -5 V 6 H -31 V -5" stroke="hsl(var(--brass-ink))" strokeWidth="2" fill="none" strokeLinejoin="round" />
          <text x="-16" y="6" style={{ fontSize: 17, fontWeight: 600 }} className="fill-foreground">
            rootmail
          </text>
        </g>
      </svg>
      ) : null}
    </div>
    </>
  );
}
