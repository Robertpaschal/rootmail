"use client";

import { useId, useState } from "react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The phone FAQ: one question open at a time. Opening one closes the one
 * before it, and both move together: the panel's height runs on a grid-row
 * transition (0fr to 1fr, which Safari animates, unlike `<details>`), the
 * answer fades and rises in, the card lifts, and the plus turns into a cross.
 */
export function FaqAccordion({ faqs }: { faqs: { q: string; a: string }[] }) {
  const [open, setOpen] = useState<number | null>(0);
  const base = useId();
  return (
    <ul className="flex flex-col gap-2.5">
      {faqs.map((f, i) => {
        const on = open === i;
        return (
          <li
            key={f.q}
            className={cn(
              "rounded-[1.5rem] transition-[background-color,box-shadow,transform] duration-narrative ease-narrative",
              on ? "bg-card shadow-e2" : "bg-foreground/[0.04]",
            )}
          >
            <h3>
              <button
                type="button"
                id={`${base}-q${i}`}
                aria-expanded={on}
                aria-controls={`${base}-a${i}`}
                onClick={() => setOpen(on ? null : i)}
                className="flex min-h-14 w-full items-center gap-4 px-5 py-4 text-left text-[1rem] font-semibold"
              >
                <span className={cn("font-mono text-xs transition-colors duration-narrative", on ? "text-brass-text" : "text-ink-muted")}>
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="flex-1">{f.q}</span>
                <span
                  className={cn(
                    "grid size-8 shrink-0 place-items-center rounded-full transition-[transform,background-color,color] duration-narrative ease-narrative",
                    on ? "rotate-45 bg-foreground text-background" : "bg-foreground/[0.06] text-foreground",
                  )}
                >
                  <Plus className="size-4" aria-hidden="true" />
                </span>
              </button>
            </h3>
            <div
              id={`${base}-a${i}`}
              role="region"
              aria-labelledby={`${base}-q${i}`}
              className="grid transition-[grid-template-rows] duration-narrative ease-narrative"
              style={{ gridTemplateRows: on ? "1fr" : "0fr" }}
            >
              <div className="overflow-hidden">
                <p
                  className={cn(
                    "px-5 pb-5 pl-[3.25rem] text-[0.9375rem] leading-relaxed text-ink-muted transition-[opacity,transform] duration-narrative ease-narrative",
                    on ? "translate-y-0 opacity-100" : "-translate-y-2 opacity-0",
                  )}
                >
                  {f.a}
                </p>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
