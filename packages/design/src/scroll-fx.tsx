"use client";

import { createElement, useEffect, useRef, type CSSProperties, type ElementType, type ReactNode } from "react";

/**
 * Scroll-linked motion, shared by every Rootmail site.
 *
 * Each `<ScrollFx>` element gets one CSS variable, `--p`, that runs from 0 to
 * 1 as the reader scrolls past it, and CSS does the rest (translate, scale,
 * opacity, clip). That keeps the work on the compositor: one passive scroll
 * listener for the whole page, one read of each visible element per frame,
 * and no React renders while scrolling.
 *
 * Two ways of measuring:
 *   pass  0 when the element's top meets the bottom of the screen, 1 when its
 *         bottom leaves the top. For depth and parallax as a section goes by.
 *   pin   0 when a tall section's top reaches the top of the screen, 1 when
 *         its bottom reaches the bottom. Its child is `position: sticky`, so
 *         the scene holds still while the reader's scrolling plays it.
 *   enter 0 when the top meets the bottom of the screen, 1 when the top
 *         reaches the middle. For things that settle into place on arrival.
 *   exit  0 while the top is still at or below the top of the screen, 1 when
 *         the bottom has scrolled past it. For the first screen, which starts
 *         in view and should move as the reader leaves it.
 *
 * Motion is opt-in at runtime: the element gets `data-live` only once the
 * script runs and the reader allows motion. Every rule that hides or moves
 * something is written under `[data-live]`, so before hydration, without
 * JavaScript, and with reduced motion, every scene shows its finished state
 * and pinned sections keep their normal height.
 */
type Mode = "pass" | "pin" | "enter" | "exit";

type Entry = { el: HTMLElement; mode: Mode; last: number };

const active = new Set<Entry>();
let ticking = false;
let listening = false;
let io: IntersectionObserver | null = null;
const byEl = new WeakMap<Element, Entry>();

function measure() {
  ticking = false;
  const vh = window.innerHeight;
  for (const e of active) {
    const r = e.el.getBoundingClientRect();
    let p: number;
    if (e.mode === "pin") {
      const travel = r.height - vh;
      p = travel > 0 ? -r.top / travel : r.top < 0 ? 1 : 0;
    } else if (e.mode === "exit") {
      p = -r.top / Math.max(1, r.height);
    } else if (e.mode === "enter") {
      p = (vh - r.top) / (vh * 0.5);
    } else {
      p = (vh - r.top) / (vh + r.height);
    }
    p = p < 0 ? 0 : p > 1 ? 1 : p;
    // Skip sub-pixel changes: no style write, no recalc.
    if (Math.abs(p - e.last) > 0.001) {
      e.last = p;
      e.el.style.setProperty("--p", p.toFixed(4));
    }
  }
}

function schedule() {
  if (!ticking) {
    ticking = true;
    window.requestAnimationFrame(measure);
  }
}

function ensureListening() {
  if (listening) return;
  listening = true;
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  io = new IntersectionObserver(
    (entries) => {
      for (const it of entries) {
        const e = byEl.get(it.target);
        if (!e) continue;
        if (it.isIntersecting) active.add(e);
        else {
          // Leave it at whichever end it left from, so a scene isn't caught
          // half-played if the reader jumps.
          active.delete(e);
          const above = it.boundingClientRect.top < 0;
          const end = above ? 1 : 0;
          if (e.last !== end) {
            e.last = end;
            e.el.style.setProperty("--p", String(end));
          }
        }
      }
      schedule();
    },
    { rootMargin: "10% 0px 10% 0px" },
  );
}

export function useScrollProgress<T extends HTMLElement>(mode: Mode = "pass") {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    ensureListening();
    const entry: Entry = { el, mode, last: -1 };
    byEl.set(el, entry);
    // Measure before switching on, so the first live frame is already right.
    active.add(entry);
    measure();
    el.setAttribute("data-live", "");
    io?.observe(el);
    return () => {
      io?.unobserve(el);
      active.delete(entry);
      el.removeAttribute("data-live");
    };
  }, [mode]);
  return ref;
}

export function ScrollFx({
  as = "div",
  mode = "pass",
  className,
  style,
  children,
  ...rest
}: {
  as?: ElementType;
  mode?: Mode;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  id?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}) {
  const ref = useScrollProgress<HTMLElement>(mode);
  return createElement(
    as,
    { ref, className, style, "data-sfx": mode, ...rest },
    children,
  );
}
