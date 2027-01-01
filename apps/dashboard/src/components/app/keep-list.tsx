"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export interface Choice {
  id: string;
  name: string;
  detail: string;
  owner?: boolean;
}

const FEW = 5;

/** Picks who keeps a place when a plan has room for fewer. */
export function KeepList({ title, note, choices, kept, max, onChange, className = "mt-7" }: { title: string; note: string; choices: Choice[]; kept: string[]; max: number; onChange: (ids: string[]) => void; className?: string }) {
  // A long list opens with the ones already chosen and a few more, never a box that scrolls inside the page.
  const [first] = useState(() => [...choices].sort((a, b) => Number(kept.includes(b.id)) - Number(kept.includes(a.id))));
  const [all, setAll] = useState(choices.length <= FEW + 2);
  const shown = all ? choices : first.slice(0, FEW);
  return (
    <fieldset className={cn("min-w-0", className)}>
      <legend className="text-sm font-semibold">{title}</legend>
      <p className="mt-1 text-sm text-muted-foreground">{note}</p>
      <ul className="mt-3 space-y-1">
        {shown.map((c) => {
          const on = kept.includes(c.id);
          return (
            <li key={c.id}>
              <label className={cn("flex min-h-12 items-center gap-3 rounded-xl px-3 py-2 text-sm", on ? "bg-brass-tint" : "bg-ink/[0.035]", !on && kept.length >= max && "opacity-55")}>
                <input
                  type="checkbox"
                  className="size-5 accent-[hsl(var(--brass))]"
                  checked={on}
                  disabled={c.owner || (!on && kept.length >= max)}
                  onChange={() => onChange(on ? kept.filter((id) => id !== c.id) : [...kept, c.id])}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{c.name}</span>
                  <span className="block truncate text-muted-foreground">{c.detail}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {all ? null : (
        <button type="button" onClick={() => setAll(true)} className="mt-1 min-h-11 w-full rounded-xl text-sm font-medium hover:bg-ink/[0.035]">
          Show all {choices.length}
        </button>
      )}
    </fieldset>
  );
}
