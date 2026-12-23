"use client";

import type { CSSProperties } from "react";
import { useEffect, useRef } from "react";

const LETTERS = "rootmail".split("");

/**
 * The sign-off every Rootmail site ends on: `rootmail` as a giant silhouette
 * cropped by the bottom of the page, its letters a window onto warm light.
 *
 * It is alive in three ways. The light wanders through the letters by itself
 * (on a desktop it follows the pointer instead). As the footer arrives, the
 * letters rise out of the page one after another, each on its own spring
 * (the parent's `--p`, written by the scroll engine). And on a desktop a
 * letter lifts when the pointer crosses it.
 *
 * It is a picture of the name, so it is `aria-hidden`; the footer carries the
 * name as text. Under reduced motion the letters sit in place and the light
 * rests at the centre.
 */
export function Wordmark() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let visible = false;
    const measure = () => {
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const p = Math.min(1, Math.max(0, (vh - r.top) / (r.height * 1.4)));
      el.style.setProperty("--p", p.toFixed(3));
    };
    const onScroll = () => {
      if (!visible) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) measure();
    });
    io.observe(el);
    measure();
    el.dataset.live = "";
    window.addEventListener("scroll", onScroll, { passive: true });

    const hover = window.matchMedia("(hover: hover)").matches;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      el.dataset.pointer = "";
      el.style.setProperty("--mx", `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
      el.style.setProperty("--my", `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
    };
    const onLeave = () => delete el.dataset.pointer;
    if (hover) {
      el.addEventListener("pointermove", onMove, { passive: true });
      el.addEventListener("pointerleave", onLeave);
    }
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div ref={root} aria-hidden="true" className="footer-mark relative -mb-[0.2em] select-none overflow-hidden px-2 pt-10 text-center">
      <span className="relative inline-flex font-sans text-[clamp(5rem,24vw,22rem)] font-bold leading-[0.78] tracking-[-0.065em]">
        {LETTERS.map((ch, i) => (
          <span key={i} className="footer-mark-letter" style={{ "--i": i, "--n": LETTERS.length } as CSSProperties}>
            {ch}
          </span>
        ))}
        <span className="footer-mark-stamp absolute right-[0.02em] top-[-0.04em] grid size-[0.24em] rotate-12 place-items-center rounded-[0.06em] bg-brass text-brass-ink shadow-e3 motion-safe:animate-float">
          <svg viewBox="0 0 24 24" className="size-[55%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
            <path d="m3.5 6.5 8.5 6 8.5-6" />
          </svg>
        </span>
      </span>
    </div>
  );
}
