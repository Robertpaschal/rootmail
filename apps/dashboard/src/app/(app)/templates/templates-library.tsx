"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { EmailThumb } from "@/components/app/email-thumb";
import { RelativeTime } from "@/components/app/local-time";
import { SegmentedControl } from "@/components/app/segmented-control";
import { fillTemplate, placeholderPerson, suggestedVariables, usedVariables } from "@/lib/sample-vars";

export interface TemplateRow {
  id: string;
  name: string;
  slug: string;
  type: "transactional" | "marketing" | "sales" | "any";
  html: string;
  updated_at: string;
}

type Shelf = "all" | "transactional" | "marketing";

const SHELVES: { value: Shelf; label: string }[] = [
  { value: "all", label: "All" },
  { value: "transactional", label: "Transactional" },
  { value: "marketing", label: "Marketing" },
];

const TYPE_LABEL: Record<TemplateRow["type"], string> = {
  transactional: "Transactional",
  marketing: "Marketing",
  sales: "Sales",
  any: "Any kind",
};

/** One made for anything sits on both shelves. */
function onShelf(t: TemplateRow, shelf: Shelf): boolean {
  if (shelf === "all" || t.type === "any") return true;
  if (shelf === "marketing") return t.type === "marketing" || t.type === "sales";
  return t.type === "transactional";
}

/** With a likely name and links where the placeholders are. */
function inWords(html: string): string {
  return fillTemplate(html, suggestedVariables({ product: null, person: placeholderPerson() }, usedVariables(html)));
}

/** Every template as the email it is, so one is found by its look and not only its name. */
export function TemplatesLibrary({ templates }: { templates: TemplateRow[] }) {
  const [shelf, setShelf] = useState<Shelf>("all");

  // Open on the shelf matching the kind of email they work with.
  useEffect(() => {
    const wing = document.cookie.split("; ").find((x) => x.startsWith("rm_wing="))?.split("=")[1];
    if (wing === "marketing" || wing === "transactional") setShelf(wing);
  }, []);

  const shown = useMemo(() => templates.filter((t) => onShelf(t, shelf)), [templates, shelf]);

  return (
    <div className="space-y-5">
      <SegmentedControl label="Kind of template" options={SHELVES} value={shelf} onChange={setShelf} className="sm:max-w-md" />
      {shown.length === 0 ? (
        <p className="rounded-2xl bg-ink/[0.035] p-5 text-sm text-muted-foreground">
          No {shelf} templates. Yours are under All.
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((t) => (
            <li key={t.id}>
              <Link
                href={`/templates/${t.id}`}
                className="block overflow-hidden rounded-2xl border bg-card shadow-e1 transition-shadow hover:shadow-e2"
              >
                <EmailThumb html={inWords(t.html)} className="h-52" />
                <div className="p-4">
                  <p className="truncate font-medium">{t.name}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {TYPE_LABEL[t.type]}, changed <RelativeTime iso={t.updated_at} />
                  </p>
                  <p className="mt-2 truncate font-mono text-xs text-muted-foreground">{t.slug}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
