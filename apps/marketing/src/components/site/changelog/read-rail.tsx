"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * The changelog's timeline, with the rail filled as far as you have read: the
 * part of the record above the middle of the screen is drawn solid brass, the
 * rest stays a dim dashed line. One passive scroll listener on rAF writes
 * `--read` (0 to 1); without JavaScript or under reduced motion the rail is
 * simply drawn whole.
 */
export function ReadRail({ children, className = "" }: { children: ReactNode; className?: string }) {
  const el = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    node.dataset.live = "";
    let frame = 0;
    const measure = () => {
      frame = 0;
      const r = node.getBoundingClientRect();
      const read = (window.innerHeight * 0.55 - r.top) / Math.max(1, r.height);
      node.style.setProperty("--read", Math.min(1, Math.max(0, read)).toFixed(4));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);
  return (
    <ol ref={el} className={`cl-rail ${className}`}>
      {children}
    </ol>
  );
}
