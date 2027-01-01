import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DOCS } from "@rootmail/docs";
import { groundFor, pageFacts, SECTION_META } from "@/lib/doc-sections";

export const metadata: Metadata = {
  title: "Documentation",
  description:
    "The rootmail API reference, in the order an email lives: a key and one send, messages and templates, audiences, campaigns and sequences, then webhooks, client domains and proof.",
  alternates: { canonical: "/docs" },
  openGraph: { title: "rootmail documentation", url: "/docs", type: "website" },
};

const anchor = (label: string) => label.toLowerCase().replace(/\s+/g, "-");

/**
 * THE DOCS HOME IS A ROUTE MAP. The home page tells one email's story; the
 * reference follows the same email. Five stops on one line (start, send, who
 * it goes to, many at once, what happened), each in its section's colour and
 * alternating sides of the line on wide screens, so the page reads as a
 * journey rather than a grid of identical cards. The rules every request
 * follows (Core concepts) and the extras (Tooling) sit beside the route as a
 * quieter shelf.
 */
const ROUTE: { label: string; stop: string; verb: string }[] = [
  { label: "Getting started", stop: "Start", verb: "A key and your first send." },
  { label: "Sending", stop: "Send", verb: "One email, inline or from a template." },
  { label: "Audience", stop: "Who", verb: "The people you email, and how they arrive." },
  { label: "Marketing", stop: "Many", verb: "Campaigns, sequences, and the replies back." },
  { label: "Platform", stop: "After", verb: "Webhooks, client domains, reputation and proof." },
];

export default function DocsHome() {
  const bySection = new Map(DOCS.map((s) => [s.label, s]));
  const pages = DOCS.reduce((n, s) => n + s.pages.length, 0);
  const endpoints = DOCS.flatMap((s) => s.pages).reduce((n, p) => n + pageFacts(p).endpoints, 0);
  const shelf = DOCS.filter((s) => !ROUTE.some((r) => r.label === s.label));

  return (
    <div className="space-y-12">
      <header data-ground="brass" className="head-sheet">
        <p className="text-[13px] font-medium text-ink-muted">Documentation</p>
        <h1 className="display-l mt-4 max-w-2xl text-balance">
          Follow one email <em>through the API.</em>
        </h1>
        <p className="lead mt-4 max-w-xl text-ink-muted">
          {pages} pages and {endpoints} endpoints, in the order an email lives. Start at the top, or jump to the stop you
          need.
        </p>
      </header>

      <ol className="route" aria-label="The reference, in order">
        {ROUTE.map((r, i) => {
          const section = bySection.get(r.label);
          if (!section) return null;
          return (
            <li key={r.label} className="route-stop" data-side={i % 2 ? "right" : "left"}>
              <span className="route-node" aria-hidden="true">
                {i + 1}
              </span>
              <section
                id={anchor(r.label)}
                aria-labelledby={`${anchor(r.label)}-title`}
                data-ground={groundFor(r.label)}
                className="head-sheet route-card scroll-mt-28"
              >
                <p className="font-mono text-[12.5px] uppercase tracking-wider text-ink-muted">{r.stop}</p>
                <h2 id={`${anchor(r.label)}-title`} className="display-s mt-1.5">
                  {r.label}
                </h2>
                <p className="mt-1.5 text-sm text-ink-muted">{r.verb}</p>
                <ul className="mt-5 flex flex-wrap gap-2">
                  {section.pages.map((page, j) => (
                    <li key={page.slug}>
                      <Link
                        href={`/docs/${page.slug}`}
                        className={
                          j === 0
                            ? "group inline-flex min-h-11 items-center gap-2 rounded-full bg-foreground px-4 text-sm font-medium text-background transition-transform duration-interaction hover:-translate-y-0.5"
                            : "group inline-flex min-h-11 items-center gap-2 rounded-full bg-card px-4 text-sm font-medium shadow-e1 transition-transform duration-interaction hover:-translate-y-0.5"
                        }
                      >
                        {page.title}
                        {j === 0 ? (
                          <ArrowRight aria-hidden="true" className="size-3.5 transition-transform duration-interaction group-hover:translate-x-0.5" />
                        ) : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            </li>
          );
        })}
      </ol>

      <div className="grid gap-4 md:grid-cols-2">
        {shelf.map((section) => (
          <section
            key={section.label}
            id={anchor(section.label)}
            aria-labelledby={`${anchor(section.label)}-title`}
            className="scroll-mt-28 rounded-[2rem] bg-card p-6 shadow-e1 ring-1 ring-rule/60"
          >
            <h2 id={`${anchor(section.label)}-title`} className="text-lg font-semibold tracking-heading">
              {section.label}
            </h2>
            <p className="mt-1 text-sm text-ink-muted">{SECTION_META[section.label]?.line}</p>
            <ul className="mt-4 space-y-1">
              {section.pages.map((page) => (
                <li key={page.slug}>
                  <Link
                    href={`/docs/${page.slug}`}
                    className="group flex min-h-11 items-center justify-between gap-3 rounded-xl px-3 text-sm font-medium transition-colors duration-interaction hover:bg-muted"
                  >
                    <span>
                      {page.title}
                      <span className="ml-2 font-normal text-ink-muted">{page.summary}</span>
                    </span>
                    <ArrowRight aria-hidden="true" className="size-3.5 shrink-0 text-ink-muted transition-transform duration-interaction group-hover:translate-x-0.5" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
