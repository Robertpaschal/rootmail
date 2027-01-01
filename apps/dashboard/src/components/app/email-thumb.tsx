"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** The email as it looks, small: real HTML at 600 wide, scaled to the card it sits in. */
export function EmailThumb({ html, className }: { html: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scale = Math.min(0.6, width / 600);
  return (
    <div ref={box} aria-hidden="true" className={cn("relative overflow-hidden bg-[#f7f5f0]", className)}>
      {width > 0 ? (
        // sandbox="" runs nothing, and the picture can't be pressed or tabbed into.
        <iframe
          title=""
          tabIndex={-1}
          sandbox=""
          loading="lazy"
          srcDoc={`<!doctype html><meta name="color-scheme" content="light"><style>html{background:#fff;overflow:hidden}body{margin:0}</style>${html}`}
          scrolling="no"
          className="pointer-events-none absolute left-1/2 top-0 origin-top border-0"
          style={{ width: 600, height: 900, transform: `translateX(-50%) scale(${scale})` }}
        />
      ) : null}
    </div>
  );
}
