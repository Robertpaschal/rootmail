import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, BookOpen, Clock, Code2, Plug } from "lucide-react";
import { ALL_PAGES, getPage, sectionOf, siblings, tableOfContents } from "@rootmail/docs";
import { DocBlockView } from "@/components/site/doc-blocks";
import { groundFor, pageFacts, SECTION_META } from "@/lib/doc-sections";

/**
 * A DOC PAGE, ON THE SAME SYSTEM AS THE HOMEPAGE AND THE DASHBOARD.
 *
 * The page opens on a head sheet in its section's colour, with the facts a
 * reader plans around (reading time, endpoints, code samples). The body is a
 * reading column at a comfortable size; headings carry no rule above them;
 * numbered steps get a brass number. The foot offers the next page as a card
 * worth pressing rather than a ruled row. No divider lines anywhere.
 */

export const dynamicParams = false;
export function generateStaticParams() {
  return ALL_PAGES.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = getPage(slug);
  if (!page) return {};
  const section = sectionOf(slug);
  const title = section ? `${page.title} · ${section.label}` : page.title;
  return {
    title,
    description: page.summary,
    alternates: { canonical: `/docs/${page.slug}` },
    openGraph: {
      title: page.title,
      description: page.summary,
      url: `/docs/${page.slug}`,
      type: "article",
      siteName: "rootmail developers",
    },
    twitter: { card: "summary_large_image", title: page.title, description: page.summary },
  };
}

export default async function DocPageView({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = getPage(slug);
  if (!page) notFound();

  const toc = tableOfContents(page);
  const { prev, next } = siblings(slug);
  const section = sectionOf(slug);
  const facts = pageFacts(page);
  const nextSection = next ? sectionOf(next.slug) : undefined;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "TechArticle",
        headline: page.title,
        description: page.summary,
        url: `https://developers.rootmail.io/docs/${page.slug}`,
        articleSection: section?.label,
        inLanguage: "en",
        isPartOf: { "@type": "WebSite", name: "rootmail developers", url: "https://developers.rootmail.io" },
        publisher: { "@type": "Organization", name: "rootmail", url: "https://rootmail.io" },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Docs", item: "https://developers.rootmail.io/docs" },
          ...(section ? [{ "@type": "ListItem", position: 2, name: section.label, item: `https://developers.rootmail.io/docs#${section.label.toLowerCase().replace(/\s+/g, "-")}` }] : []),
          { "@type": "ListItem", position: section ? 3 : 2, name: page.title, item: `https://developers.rootmail.io/docs/${page.slug}` },
        ],
      },
    ],
  };

  return (
    <div className="flex gap-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <article className="min-w-0 max-w-[46rem] flex-1">
        <header data-ground={groundFor(section?.label)} className="head-sheet">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-[13px] text-ink-muted">
            <Link href="/docs" className="inline-flex items-center gap-1.5 rounded-full bg-card/70 px-2.5 py-1 font-medium text-foreground shadow-e1 hover:bg-card">
              <BookOpen className="size-3.5" /> Docs
            </Link>
            {section ? (
              <>
                <span aria-hidden="true">/</span>
                <Link href={`/docs#${section.label.toLowerCase().replace(/\s+/g, "-")}`} className="hover:text-foreground">
                  {section.label}
                </Link>
              </>
            ) : null}
          </nav>
          <h1 className="display-m mt-5 text-balance">{page.title}</h1>
          <p className="lead mt-3 max-w-xl text-ink-muted">{page.summary}</p>
          <ul className="mt-6 flex flex-wrap gap-2 text-[13px]">
            <li className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 shadow-e1">
              <Clock className="size-3.5 text-ink-muted" /> {facts.minutes} min read
            </li>
            {facts.endpoints > 0 ? (
              <li className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 shadow-e1">
                <Plug className="size-3.5 text-ink-muted" /> {facts.endpoints} {facts.endpoints === 1 ? "endpoint" : "endpoints"}
              </li>
            ) : null}
            {facts.samples > 0 ? (
              <li className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 shadow-e1">
                <Code2 className="size-3.5 text-ink-muted" /> {facts.samples} code {facts.samples === 1 ? "sample" : "samples"}
              </li>
            ) : null}
          </ul>
        </header>

        <div className="doc-body mt-10 space-y-5 md:px-2">
          {page.blocks.map((block, i) => (
            <DocBlockView key={i} block={block} />
          ))}
        </div>

        <nav aria-label="More documentation" className="mt-16 grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          {prev ? (
            <Link
              href={`/docs/${prev.slug}`}
              className="group flex flex-col justify-between rounded-3xl bg-muted/70 p-5 transition-colors duration-interaction hover:bg-muted"
            >
              <span className="flex items-center gap-1.5 text-[13px] text-ink-muted">
                <ArrowLeft className="size-3.5 transition-transform duration-interaction group-hover:-translate-x-0.5" /> Back
              </span>
              <span className="mt-6 block font-medium">{prev.title}</span>
            </Link>
          ) : (
            <span className="hidden sm:block" />
          )}
          {next ? (
            <Link
              href={`/docs/${next.slug}`}
              data-ground={groundFor(nextSection?.label)}
              className="head-sheet group flex flex-col justify-between !p-5 transition-transform duration-interaction hover:-translate-y-0.5 sm:!p-6"
            >
              <span className="flex items-center justify-between text-[13px] text-ink-muted">
                <span>Up next{nextSection && nextSection.label !== section?.label ? ` in ${nextSection.label}` : ""}</span>
                <span className="grid size-9 place-items-center rounded-full bg-foreground text-background">
                  <ArrowRight className="size-4 transition-transform duration-interaction group-hover:translate-x-0.5" />
                </span>
              </span>
              <span className="mt-6 block">
                <span className="display-s block">{next.title}</span>
                <span className="mt-1.5 block text-sm text-ink-muted">{next.summary}</span>
              </span>
            </Link>
          ) : (
            <Link href="/docs" className="head-sheet group flex flex-col justify-between !p-6" data-ground="brass">
              <span className="text-[13px] text-ink-muted">That's the whole reference</span>
              <span className="display-s mt-6 block">Back to all docs</span>
            </Link>
          )}
        </nav>
      </article>

      {toc.length > 1 ? (
        <aside className="sticky top-[calc(var(--beta-notice-h,0px)+5.5rem)] hidden h-fit w-48 shrink-0 xl:block">
          <p className="mb-3 text-[13px] font-medium text-foreground">On this page</p>
          <ul className="space-y-0.5">
            {toc.map((t) => (
              <li key={t.id}>
                <a
                  href={`#${t.id}`}
                  className="group flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm text-ink-muted transition-colors duration-interaction hover:bg-muted/60 hover:text-foreground"
                >
                  <span aria-hidden="true" className="mt-[0.45rem] size-1.5 shrink-0 rounded-full bg-ink-muted/40 group-hover:bg-brass" />
                  {t.text}
                </a>
              </li>
            ))}
          </ul>
          {section && SECTION_META[section.label] ? (
            <p className="mt-6 rounded-2xl bg-muted/60 p-3 text-[13px] leading-relaxed text-ink-muted">
              <span className="block font-medium text-foreground">{section.label}</span>
              {SECTION_META[section.label].line}
            </p>
          ) : null}
        </aside>
      ) : null}
    </div>
  );
}
