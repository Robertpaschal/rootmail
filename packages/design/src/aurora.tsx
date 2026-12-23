"use client";

import { useEffect, useRef, type CSSProperties } from "react";

/**
 * Light that moves by itself: soft blobs of colour drifting behind a section
 * on slow, unequal clocks (`.aurora` in tokens.css). Each colour is an HSL
 * triple or a token, e.g. `"var(--brass)"` or `"150 50% 50%"`. The blobs move
 * only while the section is on screen, so a long page never keeps a dozen
 * animated layers alive at once (a phone browser can run out of memory and
 * drop the page). Decoration, so it is hidden from assistive tech. The parent
 * needs `position: relative` and `isolation: isolate`.
 */
export function Aurora({
  colors,
  alpha = 0.5,
  size = "60%",
  className = "",
}: {
  colors: [string, string, string];
  alpha?: number;
  size?: string;
  className?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) el.dataset.on = "";
      else delete el.dataset.on;
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={root} aria-hidden="true" className={`aurora ${className}`}>
      {colors.map((c, i) => (
        <i key={i} style={{ "--c": c, "--a": alpha, "--w": size } as CSSProperties} />
      ))}
    </div>
  );
}
