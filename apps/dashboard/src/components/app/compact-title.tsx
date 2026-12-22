"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * Phones: the page's large title sits in the page, like an iOS large title.
 * Once it scrolls up under the header, its name takes over the middle of the
 * glass header (the workspace switcher steps aside), so you always know where
 * you are. Sets data-condensed on the header; CSS does the rest.
 */
export function CompactTitle() {
  const pathname = usePathname();
  const ref = useRef<HTMLSpanElement>(null);
  const [title, setTitle] = useState("");

  useEffect(() => {
    const header = ref.current?.closest("header");
    if (!header) return;
    header.removeAttribute("data-condensed");
    const h1 = document.querySelector<HTMLElement>("#main-content h1");
    if (!h1) {
      setTitle("");
      return;
    }
    setTitle(pathname.startsWith("/overview") ? "Home" : (h1.textContent ?? "").trim());
    const top = header.getBoundingClientRect().height;
    const io = new IntersectionObserver(
      ([entry]) => {
        const gone = !entry.isIntersecting && entry.boundingClientRect.top < top;
        if (gone) header.setAttribute("data-condensed", "");
        else header.removeAttribute("data-condensed");
      },
      { rootMargin: `-${Math.round(top)}px 0px 0px 0px` },
    );
    io.observe(h1);
    return () => io.disconnect();
  }, [pathname]);

  return (
    <span ref={ref} aria-hidden="true" className="topbar-title">
      {title}
    </span>
  );
}
