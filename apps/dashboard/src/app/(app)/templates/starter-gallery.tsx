"use client";

import { useMemo, useState } from "react";
import { Code2, FilePlus2, Sparkles } from "lucide-react";
import { BASIC_LAYOUTS, STARTERS, inYourName, startersForWing, type BasicLayout, type Starter, type StarterWing } from "./starters";
import { EmailThumb } from "@/components/app/email-thumb";
import { fillTemplate, placeholderPerson, suggestedVariables, usedVariables } from "@/lib/sample-vars";
import { docToHtml } from "@/lib/email-doc";
import { cn } from "@/lib/utils";

const WINGS: { id: StarterWing; label: string; hint: string }[] = [
  { id: "transactional", label: "Transactional", hint: "Receipts, resets, alerts." },
  { id: "marketing", label: "Marketing", hint: "Newsletters, promos, news." },
];

/** The design in their name, with likely words where a placeholder would be. */
function picture(starter: Starter | BasicLayout, company: string | null): string {
  const html = docToHtml(inYourName(starter, company).doc);
  return fillTemplate(html, suggestedVariables({ product: company, person: placeholderPerson() }, usedVariables(html)));
}

export function StarterGallery({
  company,
  defaultWing,
  onPick,
  onBlank,
  onBasic,
  onHtml,
}: {
  company: string | null;
  defaultWing: StarterWing;
  onPick: (s: Starter) => void;
  onBlank: (wing: StarterWing) => void;
  onBasic: (layout: BasicLayout, wing: StarterWing) => void;
  onHtml: (wing: StarterWing) => void;
}) {
  const [wing, setWing] = useState<StarterWing>(defaultWing);

  // Pre-render every design once so switching wings is instant.
  const starterHtml = useMemo(() => Object.fromEntries(STARTERS.map((s) => [s.id, picture(s, company)])), [company]);
  const basicHtml = useMemo(() => Object.fromEntries(BASIC_LAYOUTS.map((b) => [b.id, picture(b, company)])), [company]);

  const starters = startersForWing(wing);
  const active = WINGS.find((w) => w.id === wing);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold">How do you want to start?</h2>
          <p className="text-sm text-muted-foreground">{active?.hint} You can change anything after.</p>
        </div>
        <div className="inline-flex rounded-lg border p-0.5 text-sm">
          {WINGS.map((w) => (
            <button key={w.id} type="button" onClick={() => setWing(w.id)}
              className={cn("rounded-md px-3 py-1.5 font-medium transition-colors", wing === w.id ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {w.label}
            </button>
          ))}
        </div>
      </div>

      {/* Start fresh: blank canvas or raw HTML */}
      <div className="grid gap-4 sm:grid-cols-2">
        <button type="button" onClick={() => onBlank(wing)}
          className="group flex items-center gap-4 rounded-2xl border bg-card p-5 text-left shadow-e1 transition-shadow hover:shadow-e2">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brass-tint text-brass-text"><FilePlus2 className="size-5" /></span>
          <span>
            <span className="block font-medium group-hover:text-brass-text">Start from scratch</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">An empty email. Add blocks as you go.</span>
          </span>
        </button>
        <button type="button" onClick={() => onHtml(wing)}
          className="group flex items-center gap-4 rounded-2xl border bg-card p-5 text-left shadow-e1 transition-shadow hover:shadow-e2">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground group-hover:text-foreground"><Code2 className="size-5" /></span>
          <span>
            <span className="block font-medium group-hover:text-brass-text">Paste your own HTML</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">Sent exactly as you wrote it.</span>
          </span>
        </button>
      </div>

      {/* Basic layouts — structural skeletons */}
      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Basic layouts</h3>
          <p className="text-xs text-muted-foreground">A shape to fill in.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {BASIC_LAYOUTS.map((b) => (
            <button key={b.id} type="button" onClick={() => onBasic(b, wing)}
              className="group flex flex-col overflow-hidden rounded-2xl border bg-card text-left shadow-e1 transition-shadow hover:shadow-e2">
              <EmailThumb html={basicHtml[b.id]!} className="h-36" />
              <div className="p-3">
                <p className="text-sm font-medium group-hover:text-brass-text">{b.title}</p>
                <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">{b.blurb}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Designed templates — finished, on-message */}
      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Designed templates</h3>
          <p className="text-xs text-muted-foreground">Ready-made {active?.label.toLowerCase()} emails. Pick one, then make it yours.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {starters.map((s) => (
            <button key={s.id} type="button" onClick={() => onPick(s)}
              className="group flex flex-col overflow-hidden rounded-2xl border bg-card text-left shadow-e1 transition-shadow hover:shadow-e2">
              <EmailThumb html={starterHtml[s.id]!} className="h-52" />
              <div className="p-4">
                <p className="font-medium group-hover:text-brass-text">{s.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{s.blurb}</p>
              </div>
            </button>
          ))}
        </div>
      </section>

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Sparkles className="size-3.5 text-brass-text" /> Prefer to describe it? Start blank, then use <span className="font-medium text-foreground">Ask AI</span> to draft the whole email.
      </p>
    </div>
  );
}
