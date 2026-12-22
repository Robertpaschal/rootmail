"use client";

import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";

/**
 * The FAQ on a wide screen: questions in a column, the chosen answer beside
 * them, so reading one never pushes the rest out of view. Phones keep the
 * accordion rendered by `faq.tsx`.
 */
export function FaqSplit({ faqs }: { faqs: { q: string; a: string }[] }) {
  const [open, setOpen] = useState(0);
  // Built only on wide screens, after load: phones keep the server-rendered
  // accordion and never pay for a second copy of every answer.
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const apply = () => setWide(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  const current = faqs[open];
  if (!wide) return null;
  return (
    <div className="hidden gap-6 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div role="tablist" aria-orientation="vertical" aria-label="Questions" className="flex flex-col gap-1">
        {faqs.map((f, i) => {
          const active = i === open;
          return (
            <button
              key={f.q}
              type="button"
              role="tab"
              id={`faq-tab-${i}`}
              aria-selected={active}
              aria-controls="faq-panel"
              onClick={() => setOpen(i)}
              className={`press group flex min-h-12 items-center justify-between gap-4 rounded-2xl px-4 py-3 text-left text-[0.9375rem] font-medium transition-colors duration-interaction ${
                active ? "bg-foreground text-background shadow-e2" : "text-ink-muted hover:bg-card hover:text-foreground"
              }`}
            >
              {f.q}
              <ArrowRight
                className={`size-4 shrink-0 transition-transform duration-interaction ${active ? "translate-x-0" : "-translate-x-1 opacity-0 group-hover:translate-x-0 group-hover:opacity-100"}`}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>
      <div
        id="faq-panel"
        role="tabpanel"
        aria-labelledby={`faq-tab-${open}`}
        className="sticky top-28 self-start rounded-3xl bg-card p-8 shadow-e2"
      >
        <p className="text-sm font-medium text-brass-text">Answer</p>
        <h3 key={current.q} className="animate-fade-rise mt-3 text-2xl font-semibold leading-tight tracking-heading">
          {current.q}
        </h3>
        <p key={current.a} className="animate-fade-rise mt-4 text-[1.0625rem] leading-relaxed text-ink-muted">
          {current.a}
        </p>
      </div>
    </div>
  );
}
