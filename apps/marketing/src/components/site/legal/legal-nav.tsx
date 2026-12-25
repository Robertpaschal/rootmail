"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const DOCS = [
  { href: "/legal/terms", label: "Terms" },
  { href: "/legal/privacy", label: "Privacy" },
  { href: "/legal/security", label: "Security" },
  { href: "/legal/acceptable-use", label: "Acceptable use" },
  { href: "/legal/dpa", label: "DPA" },
];

/** The five legal documents as one segmented pill control of real links. */
export function LegalSwitch() {
  const path = usePathname();
  return (
    <nav aria-label="Legal documents" className="mx-auto flex w-fit max-w-full flex-wrap justify-center gap-1 rounded-[1.6rem] bg-card/70 p-1 shadow-e1">
      {DOCS.map((d) => (
        <Link
          key={d.href}
          href={d.href}
          aria-current={path === d.href ? "page" : undefined}
          className={cn(
            "inline-flex h-10 shrink-0 items-center rounded-full px-3 text-[13.5px] font-medium transition-colors duration-interaction sm:px-4 sm:text-[14px]",
            path === d.href ? "bg-foreground text-background shadow-e1" : "text-ink-muted hover:text-foreground",
          )}
        >
          {d.label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * "On this page": built from the document's own section headings once it has
 * rendered, so the five pages need no changes. Each heading gets an id from
 * its text; the list sticks beside the document on wide screens and the
 * section you are reading is marked.
 */
export function LegalContents({ target }: { target: string }) {
  const [items, setItems] = useState<{ id: string; text: string }[]>([]);
  const [active, setActive] = useState("");
  useEffect(() => {
    const root = document.getElementById(target);
    if (!root) return;
    const hs = Array.from(root.querySelectorAll("h2"));
    const list = hs.map((h) => {
      const text = h.textContent?.trim() ?? "";
      if (!h.id) h.id = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      h.style.scrollMarginTop = "6rem";
      return { id: h.id, text: text.replace(/^\d+\.\s*/, "") };
    });
    setItems(list);
    const io = new IntersectionObserver(
      (entries) => {
        const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (seen[0]) setActive(seen[0].target.id);
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    hs.forEach((h) => io.observe(h));
    return () => io.disconnect();
  }, [target]);
  if (items.length < 3) return null;
  return (
    <nav aria-label="On this page" className="rounded-[1.5rem] bg-card/60 p-5">
      <p className="text-[13px] font-semibold text-ink-muted">On this page</p>
      <ol className="mt-3 space-y-1">
        {items.map((it) => (
          <li key={it.id}>
            <a
              href={`#${it.id}`}
              aria-current={active === it.id ? "location" : undefined}
              className={cn(
                "block rounded-lg px-2.5 py-1.5 text-[14px] leading-snug transition-colors duration-interaction",
                active === it.id ? "bg-foreground/[0.06] font-medium text-foreground" : "text-ink-muted hover:text-foreground",
              )}
            >
              {it.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
