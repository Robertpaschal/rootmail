"use client";

import { useEffect, useRef } from "react";
import { AtSign, CornerDownLeft, KeyRound, Megaphone, ReceiptText, ShieldCheck } from "lucide-react";

/**
 * Tilted icon tiles drifting around the hero headline, each one a kind of mail
 * Rootmail sends. They lean towards the pointer a little (desktop only) and
 * drift on a slow float; under reduced motion they sit still. Pure
 * decoration, hidden from assistive tech, and only the transform changes, so
 * this costs no layout.
 */
const TILES = [
  { Icon: ReceiptText, label: "Receipt", className: "left-[4%] top-[8%] -rotate-12 bg-brass text-brass-ink", depth: 18, wide: true },
  { Icon: Megaphone, label: "Newsletter", className: "left-[10%] top-[58%] rotate-6 bg-card text-foreground", depth: 30 },
  { Icon: KeyRound, label: "Reset", className: "left-[5%] top-[40%] rotate-3 bg-foreground text-background", depth: 12, small: true },
  { Icon: CornerDownLeft, label: "Reply", className: "right-[6%] top-[10%] rotate-12 bg-foreground text-background", depth: 24, wide: true },
  { Icon: AtSign, label: "Your address", className: "right-[12%] top-[56%] -rotate-6 bg-card text-foreground", depth: 16 },
  { Icon: ShieldCheck, label: "Signed", className: "right-[4%] top-[40%] -rotate-3 bg-[hsl(262_88%_88%)] text-[hsl(262_40%_24%)]", depth: 34, small: true },
];

export function FloatingTiles() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia("(hover: hover) and (min-width: 1024px)").matches) return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const x = e.clientX / window.innerWidth - 0.5;
        const y = e.clientY / window.innerHeight - 0.5;
        el.style.setProperty("--px", x.toFixed(3));
        el.style.setProperty("--py", y.toFixed(3));
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <div ref={root} aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 hidden lg:block">
      {TILES.map(({ Icon, label, className, depth, small, wide }, i) => (
        <div
          key={label}
          data-hero-tile
          // The two top tiles sit level with the headline's first line, which
          // runs nearly edge to edge until the screen is about 1,400px wide;
          // below that they would cover its last word, so they wait for room.
          className={`absolute ${wide ? "hidden min-[1400px]:block " : ""}${className.split(" ").filter((c) => c.startsWith("left") || c.startsWith("right") || c.startsWith("top")).join(" ")}`}
          style={{ transform: `translate(calc(var(--px, 0) * ${depth}px), calc(var(--py, 0) * ${depth}px + var(--p, 0) * ${-depth * 9}px))`, transition: "transform 0.6s var(--ease-narrative)" }}
        >
          <div className="animate-float" style={{ animationDelay: `${i * -1.1}s` }}>
            <div
              className={`grid place-items-center rounded-[1.6rem] shadow-e3 ring-1 ring-ink/5 ${
                small ? "size-16" : "size-24"
              } ${className.split(" ").filter((c) => !(c.startsWith("left") || c.startsWith("right") || c.startsWith("top"))).join(" ")}`}
            >
              <Icon className={small ? "size-7" : "size-10"} strokeWidth={1.6} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
