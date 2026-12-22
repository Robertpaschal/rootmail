"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * A card that leans towards the pointer in 3D, with a soft glare that follows
 * it. Children marked `data-depth="40"` float that many pixels off the card,
 * so layered parts (a postmark, a badge) separate as it turns.
 *
 * Desktop pointers only: on touch, under reduced motion, or before this runs,
 * the card sits flat. Only `transform` changes, once per frame at most.
 */
export function Tilt({ children, className, max = 8 }: { children: ReactNode; className?: string; max?: number }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let frame = 0;
    const set = (rx: number, ry: number, gx: number, gy: number) => {
      el.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
      el.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
      el.style.setProperty("--gx", `${gx.toFixed(1)}%`);
      el.style.setProperty("--gy", `${gy.toFixed(1)}%`);
    };
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        set((0.5 - y) * max * 2, (x - 0.5) * max * 2, x * 100, y * 100);
        el.dataset.active = "true";
      });
    };
    const onLeave = () => {
      cancelAnimationFrame(frame);
      set(0, 0, 50, 0);
      delete el.dataset.active;
    };
    el.addEventListener("pointermove", onMove, { passive: true });
    el.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, [max]);

  return (
    <div ref={root} className={`rm-tilt ${className ?? ""}`}>
      <div className="rm-tilt-inner">
        {children}
        <span aria-hidden="true" className="rm-tilt-glare" />
      </div>
    </div>
  );
}
