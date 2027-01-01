"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** The email as it looks, small: real HTML at 640 wide, scaled to the card it sits in. */
export function EmailThumb({ html, className }: { html: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    // Only the ones near the screen are drawn: a library can hold hundreds.
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e!.isIntersecting) return;
        setNear(true);
        io.disconnect();
      },
      { rootMargin: "400px" },
    );
    ro.observe(el);
    io.observe(el);
    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  // The ground the email asks for carries on below it, so a short one isn't cut off by white.
  const ground = /<body[^>]*background(?:-color)?:\s*(#[0-9a-f]{3,8})/i.exec(html)?.[1] ?? "#ffffff";
  const scale = Math.min(0.6, width / 640);
  return (
    <div ref={box} aria-hidden="true" className={cn("relative overflow-hidden bg-[#f7f5f0]", className)}>
      {near && width > 0 ? (
        // sandbox="" runs nothing, and the picture can't be pressed or tabbed into.
        <iframe
          title=""
          tabIndex={-1}
          sandbox=""
          srcDoc={`<!doctype html><meta name="color-scheme" content="light"><style>html,body{background:${ground}!important}html{overflow:hidden}body{margin:0}*{animation:none!important}</style>${html}`}
          scrolling="no"
          className="pointer-events-none absolute left-1/2 top-0 origin-top border-0"
          style={{ width: 640, height: 900, transform: `translateX(-50%) scale(${scale})` }}
        />
      ) : null}
    </div>
  );
}
