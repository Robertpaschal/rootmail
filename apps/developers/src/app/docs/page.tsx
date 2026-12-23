import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DOCS } from "@rootmail/docs";
import { groundFor, pageFacts, SECTION_META } from "@/lib/doc-sections";

export const metadata: Metadata = {
  title: "Documentation",
  description:
    "The rootmail API reference: send, templates, audiences, campaigns, webhooks, client domains, proof and the Node SDK and CLI.",
  alternates: { canonical: "/docs" },
  openGraph: { title: "rootmail documentation", url: "/docs", type: "website" },
};

const anchor = (label: string) => label.toLowerCase().replace(/\s+/g, "-");

/**
 * THE DOCS HOME. It used to redirect to Quickstart, so the only map of the
 * reference was the sidebar. Now it opens like the homepage: one sheet that
 * says what the reference covers, the three-step start as the featured row,
 * then every section in its own colour, laid out at different sizes so the
 * page is not one card shape repeated.
 */
export default function DocsHome() {
  const [start, ...rest] = DOCS;
  const pages = DOCS.reduce((n, s) => n + s.pages.length, 0);
  const endpoints = DOCS.flatMap((s) => s.pages).reduce((n, p) => n + pageFacts(p).endpoints, 0);

  return (
    <div className="space-y-12">
      <header data-ground="brass" className="head-sheet">
        <p className="text-[13px] font-medium text-ink-muted">Documentation</p>
        <h1 className="display-l mt-4 max-w-2xl text-balance">
          Everything the dashboard does, <em className="font-display italic">in code.</em>
        </h1>
        <p className="lead mt-4 max-w-xl text-ink-muted">
          {pages} pages and {endpoints} endpoints, each with a sample you can paste. Start with a key and one send,
          then go as deep as you need.
        </p>
      </header>

      {start ? (
        <section aria-labelledby="start" className="scroll-mt-28">
          <h2 id="start" className="display-s">{start.label}</h2>
          <ol className="mt-5 grid gap-3 md:grid-cols-3">
            {start.pages.map((page, i) => (
              <li key={page.slug}>
                <Link
                  href={`/docs/${page.slug}`}
                  className="group flex h-full flex-col rounded-3xl bg-card p-5 shadow-e1 ring-1 ring-rule/70 transition-transform duration-interaction hover:-translate-y-0.5"
                >
                  <span className="grid size-9 place-items-center rounded-full bg-brass font-mono text-[15px] font-semibold text-brass-ink">
                    {i + 1}
                  </span>
                  <span className="mt-5 text-lg font-semibold tracking-heading">{page.title}</span>
                  <span className="mt-1.5 flex-1 text-sm leading-relaxed text-ink-muted">{page.summary}</span>
                  <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium">
                    Read <ArrowRight className="size-3.5 transition-transform duration-interaction group-hover:translate-x-0.5" />
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-6">
        {rest.map((section, i) => {
          // A six-column bento: wide, narrow, then a full row, repeating, so
          // sections with more pages get more room and the rhythm changes.
          const span = ["lg:col-span-4", "lg:col-span-2", "lg:col-span-3", "lg:col-span-3", "lg:col-span-2", "lg:col-span-4"][i % 6];
          const wide = span.endsWith("4") || span.endsWith("3");
          return (
            <section
              key={section.label}
              id={anchor(section.label)}
              aria-labelledby={`${anchor(section.label)}-title`}
              data-ground={groundFor(section.label)}
              className={`head-sheet scroll-mt-28 ${span}`}
            >
              <h2 id={`${anchor(section.label)}-title`} className="display-s">{section.label}</h2>
              <p className="mt-1.5 text-sm text-ink-muted">{SECTION_META[section.label]?.line}</p>
              <ul className={`mt-5 grid gap-1.5 ${wide ? "sm:grid-cols-2" : ""}`}>
                {section.pages.map((page) => (
                  <li key={page.slug}>
                    <Link
                      href={`/docs/${page.slug}`}
                      className="group flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-card/80 px-4 py-2.5 text-sm font-medium shadow-e1 transition-colors duration-interaction hover:bg-card"
                    >
                      {page.title}
                      <ArrowRight aria-hidden="true" className="size-3.5 shrink-0 text-ink-muted transition-transform duration-interaction group-hover:translate-x-0.5 group-hover:text-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
