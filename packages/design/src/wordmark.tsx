"use client";

import { useEffect, useRef } from "react";

/**
 * The sign-off every Rootmail site ends on: `rootmail` as a giant solid silhouette, cropped by
 * the bottom of the page. The letters are a window onto warm light: a brass
 * glow rises from below, and on a desktop a second light follows the pointer
 * through the letterforms. A brass envelope sticker sits on the last letter.
 *
 * It is a picture of the name, so it is `aria-hidden`; the footer carries the
 * name as text. Under reduced motion, on touch screens or before this script
 * runs, the light rests at the centre and nothing moves.
 */
export function Wordmark() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia("(hover: hover)").matches) return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
        el.style.setProperty("--my", `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
      });
    };
    el.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <div
      ref={root}
      aria-hidden="true"
      className="footer-mark relative -mb-[0.2em] select-none overflow-hidden px-2 pt-6 text-center"
    >
      <span className="footer-mark-word relative inline-block font-sans text-[clamp(5rem,23vw,22rem)] font-bold leading-[0.78] tracking-[-0.065em]">
        rootmail
        <span className="absolute right-[0.02em] top-[-0.02em] grid size-[0.24em] rotate-12 place-items-center rounded-[0.06em] bg-brass text-brass-ink shadow-e3 motion-safe:animate-float">
          <svg viewBox="0 0 24 24" className="size-[55%]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
            <path d="m3.5 6.5 8.5 6 8.5-6" />
          </svg>
        </span>
      </span>
    </div>
  );
}
