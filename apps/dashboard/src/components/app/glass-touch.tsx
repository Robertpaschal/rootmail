"use client";

import { useEffect } from "react";

/**
 * Glass answers the finger. While a glass control is pressed, a soft light
 * sits under the fingertip and follows it, and the control swells a little,
 * the way iOS 26 controls brighten and grow under a touch. One delegated
 * listener for the whole app; it writes two CSS variables and one attribute,
 * and the drawing is in globals.css (.glass-press).
 *
 * Touch and pen only. Nothing happens for a mouse, and nothing swells with
 * reduced motion (the light still shows where you pressed).
 */
const SELECTOR = ".glass-search, .ui-help-trigger, .topbar-control, .glass-sheet-btn, .phone-sheet [role=menuitem], .glass-sheet a, .glass-sheet button";

export function GlassTouch() {
  useEffect(() => {
    let current: HTMLElement | null = null;

    const at = (el: HTMLElement, e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--gx", `${e.clientX - r.left}px`);
      el.style.setProperty("--gy", `${e.clientY - r.top}px`);
    };
    const release = () => {
      if (!current) return;
      current.removeAttribute("data-glass-press");
      current = null;
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      const el = (e.target as HTMLElement).closest<HTMLElement>(SELECTOR);
      if (!el) return;
      release();
      current = el;
      el.classList.add("glass-press");
      at(el, e);
      el.setAttribute("data-glass-press", "");
    };
    const onMove = (e: PointerEvent) => {
      if (current && e.pointerType !== "mouse") at(current, e);
    };

    document.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerup", release, { passive: true });
    document.addEventListener("pointercancel", release, { passive: true });
    window.addEventListener("scroll", release, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", release);
      document.removeEventListener("pointercancel", release);
      window.removeEventListener("scroll", release);
    };
  }, []);
  return null;
}
