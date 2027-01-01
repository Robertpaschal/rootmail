"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { BookOpen, X } from "lucide-react";
import { DOCS } from "@rootmail/docs";
import { DocsSidebar } from "./docs-sidebar";

/**
 * On a phone the docs map is a glass pill at the bottom of the screen, where a
 * thumb reaches, naming the page you are on. A tap raises the whole map as a
 * sheet. It replaces the "All docs" accordion that sat above every article and
 * pushed the title down. Escape, the backdrop and choosing a page all close it.
 */
export function DocsPhoneNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const slug = pathname.split("/")[2];
  const page = DOCS.flatMap((s) => s.pages.map((p) => ({ ...p, section: s.label }))).find((p) => p.slug === slug);

  // The pill steps away once the footer arrives, so it never sits over the
  // footer's links or the wordmark.
  const [atFooter, setAtFooter] = useState(false);
  useEffect(() => {
    const foot = document.querySelector("footer");
    if (!foot) return;
    const io = new IntersectionObserver(([e]) => setAtFooter(e.isIntersecting), { rootMargin: "0px 0px -15% 0px" });
    io.observe(foot);
    return () => io.disconnect();
  }, [pathname]);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.documentElement.style.overflow = "hidden";
    sheet.current?.querySelector<HTMLElement>("[aria-current=page], a")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-controls="docs-sheet"
        data-away={atFooter ? "" : undefined}
        tabIndex={atFooter ? -1 : undefined}
        className="docs-pill"
      >
        <BookOpen aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 truncate">
          {page ? (
            <>
              <span className="text-ink-muted">{page.section} · </span>
              {page.title}
            </>
          ) : (
            "All docs"
          )}
        </span>
      </button>
      {open ? (
        <>
          <div className="docs-sheet-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />
          <div id="docs-sheet" ref={sheet} role="dialog" aria-modal="true" aria-label="All docs" className="docs-sheet">
            <div className="flex items-center justify-between px-5 pb-2 pt-4">
              <p className="text-base font-semibold tracking-heading">All docs</p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="grid size-11 place-items-center rounded-full bg-muted"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="overflow-y-auto px-3 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
              <DocsSidebar />
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
