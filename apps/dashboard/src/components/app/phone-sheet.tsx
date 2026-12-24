"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Phone sheets that move like iOS sheets: grab anywhere near the top, or
 * anywhere once the list inside is scrolled to its top, and pull down. The
 * sheet follows the finger one to one, the dimmed page brightens as it goes,
 * and letting go either throws it away (far enough, or flicked) or springs it
 * back. Pulling up stretches a little and gives, the way a sheet at its full
 * height does.
 *
 * Touch only, phones only (under 768px): a mouse still clicks, Escape still
 * closes, and the menus keep their desktop behaviour. With reduced motion the
 * sheet still follows the finger, but lets go without the spring.
 */
export function useSheetDrag<T extends HTMLElement = HTMLDivElement>({
  open,
  onClose,
  backdrop,
}: {
  open: boolean;
  onClose: () => void;
  /** The dimmed layer behind the sheet, faded as the sheet is pulled. */
  backdrop?: React.RefObject<HTMLElement | null>;
}) {
  const sheetRef = useRef<T | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // A sheet in a portal (the More sheet) can mount a frame or two after
  // `open` flips, so wait for the element before wiring it up.
  const [mounted, setMounted] = useState<T | null>(null);
  useEffect(() => {
    if (!open) {
      setMounted(null);
      return;
    }
    let tries = 0;
    let raf = 0;
    const look = () => {
      if (sheetRef.current) setMounted(sheetRef.current);
      else if (tries++ < 30) raf = requestAnimationFrame(look);
    };
    look();
    return () => cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    const sheet = mounted;
    if (!open || !sheet) return;
    if (!window.matchMedia("(max-width: 767px)").matches) return;
    // The tab bar steps aside while a sheet is up, as it does under iOS sheets.
    document.documentElement.setAttribute("data-sheet-open", "");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let startY = 0;
    let tracking = false;
    let dragging = false;
    let offset = 0;
    let samples: { y: number; t: number }[] = [];

    const scrollerFor = (el: EventTarget | null): HTMLElement | null => {
      let n = el instanceof HTMLElement ? el : null;
      while (n && n !== sheet) {
        const s = getComputedStyle(n);
        if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) return n;
        n = n.parentElement;
      }
      const s = getComputedStyle(sheet);
      return /(auto|scroll)/.test(s.overflowY) && sheet.scrollHeight > sheet.clientHeight + 1 ? sheet : null;
    };

    const set = (y: number, animate: boolean) => {
      sheet.style.transition = animate && !reduce ? "transform 420ms cubic-bezier(.32,.72,0,1)" : "none";
      sheet.style.transform = y ? `translate3d(0, ${y}px, 0)` : "";
      const b = backdrop?.current;
      if (b) {
        const h = sheet.offsetHeight || 1;
        b.style.transition = sheet.style.transition.replace("transform", "opacity");
        b.style.opacity = String(Math.max(0, 1 - Math.max(0, y) / h));
      }
    };

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const rect = sheet.getBoundingClientRect();
      const scroller = scrollerFor(e.target);
      // From the grabber zone, or from anywhere once the list is at its top.
      const nearTop = t.clientY - rect.top < 56;
      if (!nearTop && scroller && scroller.scrollTop > 0) return;
      startY = t.clientY;
      tracking = true;
      dragging = false;
      offset = 0;
      samples = [{ y: t.clientY, t: e.timeStamp }];
    };

    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      const t = e.touches[0];
      const dy = t.clientY - startY;
      if (!dragging) {
        if (Math.abs(dy) < 6) return;
        if (dy < 0) {
          tracking = false; // an upward swipe scrolls the list instead
          return;
        }
        dragging = true;
        sheet.setAttribute("data-dragging", "");
      }
      e.preventDefault();
      // One to one going down; a soft, shrinking stretch going up.
      offset = dy >= 0 ? dy : -Math.sqrt(-dy) * 2.2;
      set(offset, false);
      samples.push({ y: t.clientY, t: e.timeStamp });
      if (samples.length > 6) samples.shift();
    };

    const onEnd = (e: TouchEvent) => {
      if (!tracking) return;
      tracking = false;
      if (!dragging) return;
      dragging = false;
      sheet.removeAttribute("data-dragging");
      const first = samples[0];
      const last = samples[samples.length - 1];
      const velocity = last && first && last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0;
      const h = sheet.offsetHeight;
      if (offset > h * 0.28 || velocity > 0.55) {
        sheet.style.transition = reduce ? "none" : "transform 260ms cubic-bezier(.3,.0,.8,.15)";
        sheet.style.transform = `translate3d(0, ${h + 40}px, 0)`;
        const b = backdrop?.current;
        if (b) {
          b.style.transition = reduce ? "none" : "opacity 260ms ease";
          b.style.opacity = "0";
        }
        window.setTimeout(() => closeRef.current(), reduce ? 0 : 240);
        // Stop the tap that ends the drag from landing on what's under it.
        e.preventDefault();
      } else {
        set(0, true);
      }
    };

    sheet.addEventListener("touchstart", onStart, { passive: true });
    sheet.addEventListener("touchmove", onMove, { passive: false });
    sheet.addEventListener("touchend", onEnd);
    sheet.addEventListener("touchcancel", onEnd);
    return () => {
      document.documentElement.removeAttribute("data-sheet-open");
      sheet.removeEventListener("touchstart", onStart);
      sheet.removeEventListener("touchmove", onMove);
      sheet.removeEventListener("touchend", onEnd);
      sheet.removeEventListener("touchcancel", onEnd);
      sheet.style.transform = "";
      sheet.style.transition = "";
    };
  }, [open, mounted, backdrop]);

  return sheetRef;
}

/**
 * The dimmed page behind a phone sheet. It is a real layer, so a tap outside
 * the sheet closes it instead of pressing whatever sits underneath. Phones
 * only; on wider screens menus close on a click away as before.
 */
export function SheetBackdrop({
  onClose,
  backdropRef,
}: {
  onClose: () => void;
  backdropRef?: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      ref={backdropRef}
      aria-hidden="true"
      className="sheet-backdrop fixed inset-0 z-[59] md:hidden"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      onTouchMove={(e) => e.preventDefault()}
    />
  );
}
