"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

/**
 * The tab bar's lens: the drop of glass that sits behind the current tab, as
 * on iOS 26. Touch the bar and it swells and brightens under your finger;
 * slide along the bar and it follows, stretching in the direction you move
 * and leaning into the tab beneath it; let go and it settles on that tab with
 * a small spring, and the tab opens. A plain tap still just opens the tab.
 *
 * Everything moves through transform and opacity on one element, written once
 * per frame, so dragging never re-lays out the page. With reduced motion the
 * lens still follows the finger but doesn't stretch, swell or spring.
 */
export function useTabLens({
  activeKey,
  disabled,
  onPick,
}: {
  activeKey: string;
  disabled: boolean;
  onPick: (key: string) => void;
}) {
  const barRef = useRef<HTMLUListElement | null>(null);
  const lensRef = useRef<HTMLLIElement | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const activeRef = useRef(activeKey);
  activeRef.current = activeKey;

  const items = () =>
    [...(barRef.current?.querySelectorAll<HTMLElement>("[data-lens-key]") ?? [])].filter(
      (el) => !el.hasAttribute("data-hidden"),
    );

  /** Put the lens over one tab: x and width relative to the bar. */
  const place = useCallback((key: string, animate: boolean) => {
    const bar = barRef.current;
    const lens = lensRef.current;
    if (!bar || !lens) return;
    const el = bar.querySelector<HTMLElement>(`[data-lens-key="${CSS.escape(key)}"]`);
    if (!el || el.hasAttribute("data-hidden") || key === "/messages/new") {
      lens.style.opacity = "0";
      return;
    }
    const tab = el.firstElementChild as HTMLElement | null;
    const r = (tab ?? el).getBoundingClientRect();
    const b = bar.getBoundingClientRect();
    lens.toggleAttribute("data-settle", animate);
    lens.style.width = `${r.width}px`;
    lens.style.height = `${r.height}px`;
    lens.style.transform = `translate3d(${r.left - b.left}px, ${r.top - b.top}px, 0)`;
    lens.style.opacity = "1";
  }, []);

  // Follow the current tab, and the bar as it folds and unfolds.
  useLayoutEffect(() => {
    place(activeKey, true);
    const t = window.setTimeout(() => place(activeRef.current, true), 440);
    return () => window.clearTimeout(t);
  }, [activeKey, disabled, place]);

  useEffect(() => {
    const onResize = () => place(activeRef.current, false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [place]);

  useEffect(() => {
    const bar = barRef.current;
    const lens = lensRef.current;
    if (!bar || !lens || disabled) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let pointerId: number | null = null;
    let startX = 0;
    let dragging = false;
    let lastX = 0;
    let lastT = 0;
    let velocity = 0;
    let frame = 0;
    let under: string | null = null;
    let width = 0;
    let top = 0;

    const keyAt = (x: number) => {
      let best: { key: string; d: number } | null = null;
      for (const el of items()) {
        const r = el.getBoundingClientRect();
        const d = Math.abs(r.left + r.width / 2 - x);
        if (!best || d < best.d) best = { key: el.dataset.lensKey!, d };
      }
      return best?.key ?? null;
    };

    const mark = (key: string | null) => {
      if (key === under) return;
      under = key;
      for (const el of items()) el.toggleAttribute("data-lens-over", el.dataset.lensKey === key);
    };

    const follow = (x: number) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const b = bar.getBoundingClientRect();
        const left = Math.min(Math.max(x - b.left - width / 2, 4), b.width - width - 4);
        // Stretch along the motion and thin a little across it, like a drop.
        const stretch = reduce ? 1 : 1 + Math.min(Math.abs(velocity) * 0.18, 0.32);
        const squash = reduce ? 1 : 1 / Math.sqrt(stretch);
        const swell = reduce ? 1 : 1.12;
        lens.style.transform = `translate3d(${left}px, ${top}px, 0) scale(${swell * stretch}, ${swell * squash})`;
        mark(keyAt(x));
      });
    };

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" || pointerId !== null) return;
      const item = (e.target as HTMLElement).closest<HTMLElement>("[data-lens-key]");
      if (!item) return;
      pointerId = e.pointerId;
      startX = lastX = e.clientX;
      lastT = e.timeStamp;
      velocity = 0;
      dragging = false;
      const r = lens.getBoundingClientRect();
      width = r.width || item.getBoundingClientRect().width;
      top = item.getBoundingClientRect().top - bar.getBoundingClientRect().top;
      bar.setAttribute("data-lens-pressed", "");
      lens.removeAttribute("data-settle");
      lens.style.opacity = "1";
      // The press: the drop jumps to the finger and swells.
      lens.setAttribute("data-press", "");
      width = (item.firstElementChild as HTMLElement | null)?.getBoundingClientRect().width ?? width;
      lens.style.width = `${width}px`;
      follow(e.clientX);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const dt = Math.max(1, e.timeStamp - lastT);
      velocity = velocity * 0.6 + ((e.clientX - lastX) / dt) * 0.4;
      lastX = e.clientX;
      lastT = e.timeStamp;
      if (!dragging && Math.abs(e.clientX - startX) > 8) {
        dragging = true;
        bar.setAttribute("data-lens-dragging", "");
        try { bar.setPointerCapture(e.pointerId); } catch {}
      }
      follow(e.clientX);
    };

    const finish = (e: PointerEvent, cancelled: boolean) => {
      if (e.pointerId !== pointerId) return;
      pointerId = null;
      cancelAnimationFrame(frame);
      bar.removeAttribute("data-lens-pressed");
      bar.removeAttribute("data-lens-dragging");
      lens.removeAttribute("data-press");
      const picked = keyAt(e.clientX);
      mark(null);
      if (dragging && !cancelled && picked) {
        // Settle on the tab under the finger, then open it. The click that
        // ends a drag is swallowed so the tab where it started doesn't open.
        place(picked, true);
        pickRef.current(picked);
        const swallow = (ev: Event) => { ev.preventDefault(); ev.stopPropagation(); };
        bar.addEventListener("click", swallow, { capture: true, once: true });
        window.setTimeout(() => bar.removeEventListener("click", swallow, { capture: true }), 400);
      } else {
        place(activeRef.current, true);
      }
      dragging = false;
    };
    const onUp = (e: PointerEvent) => finish(e, false);
    const onCancel = (e: PointerEvent) => finish(e, true);

    bar.addEventListener("pointerdown", onDown);
    bar.addEventListener("pointermove", onMove);
    bar.addEventListener("pointerup", onUp);
    bar.addEventListener("pointercancel", onCancel);
    return () => {
      cancelAnimationFrame(frame);
      bar.removeEventListener("pointerdown", onDown);
      bar.removeEventListener("pointermove", onMove);
      bar.removeEventListener("pointerup", onUp);
      bar.removeEventListener("pointercancel", onCancel);
    };
  }, [disabled, place]);

  return { barRef, lensRef };
}
