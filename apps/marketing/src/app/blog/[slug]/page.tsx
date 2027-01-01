import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { Aurora } from "@rootmail/design";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { JsonLd } from "@/components/site/json-ld";
import { Navbar } from "@/components/site/navbar";
import { BetaCapLine } from "@/components/site/beta-cap";
import { getBetaLimits } from "@/lib/pricing";
import { Footer } from "@/components/site/footer";
import { breadcrumbs, graph, ORG } from "@/lib/schema";
import { getPublicArticle, staticArticleSlugs, type Block } from "@/lib/blog";
import { Markdown } from "@/components/site/markdown";
import { CtaButton } from "@/components/site/cta-button";

type Params = { slug: string };

// Static (baseline) slugs are prerendered; admin-published slugs render on-demand.
export const dynamicParams = true;

export function generateStaticParams(): Params[] {
  return staticArticleSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await getPublicArticle(slug);
  if (!article) return { title: "Not found" };
  return {
    title: article.title,
    description: article.description,
    alternates: { canonical: `/blog/${encodeURIComponent(slug)}` },
    openGraph: {
      type: "article",
      siteName: "rootmail",
      title: article.title,
      description: article.description,
      url: `/blog/${encodeURIComponent(slug)}`,
      publishedTime: article.date,
    },
    twitter: { card: "summary_large_image", title: article.title, description: article.description },
  };
}

function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case "h2":
      return <h2 className="display-s mt-10 text-foreground">{block.text}</h2>;
    case "p":
      return <p>{block.text}</p>;
    case "ul":
      return (
        <ul className="space-y-1.5">
          {block.items.map((item, i) => (
            <li key={i} className="ml-4 list-disc">
              {item}
            </li>
          ))}
        </ul>
      );
    case "quote":
      return (
        <blockquote className="border-l-2 border-brass pl-5 text-base font-medium italic text-foreground">
          {block.text}
        </blockquote>
      );
  }
}

/**
 * `/blog/<slug>` — three shapes.
 *
 *  R1  the masthead, on the bare page ground: a mono sourcing line ABOVE the
 *      title, then the title at `display-xl`. Putting the date, the length and
 *      the author first is the same move the product makes everywhere else —
 *      say where a thing came from before you say what it claims
 *  R2  the reading column, on a slab. An article is prose and prose wants one
 *      column; this is the one page on the site where a wall of text is the
 *      correct shape, so it gets a real reading measure and body-size ink
 *      instead of the 14px muted grey it had
 *  R3  the close, as a single ruled band on the bare ground — not the centred
 *      bordered box that every other page on the site was also ending with
 */
const TILE: Record<string, string> = {
  Company: "44 96% 70%",
  Guide: "192 70% 82%",
  "Things we like": "16 95% 83%",
};

export default async function BlogArticlePage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const article = await getPublicArticle(slug);
  if (!article) notFound();

  return (
    <>
      <JsonLd
        data={graph(
          {
            "@type": "BlogPosting",
            headline: article.title,
            description: article.description,
            datePublished: article.date,
            url: `https://rootmail.io/blog/${encodeURIComponent(slug)}`,
            mainEntityOfPage: `https://rootmail.io/blog/${encodeURIComponent(slug)}`,
            image: `https://rootmail.io/blog/${encodeURIComponent(slug)}/opengraph-image`,
            author: ORG,
            publisher: ORG,
            inLanguage: "en",
          },
          breadcrumbs({ name: "Blog", path: "/blog" }, { name: article.title, path: `/blog/${encodeURIComponent(slug)}` }),
        )}
      />
      <Navbar />
      <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
        {/* The masthead: full bleed under the nav, lit in the post's category colour. */}
        <section className="relative isolate -mx-3 -mt-16 overflow-x-clip px-3 pb-10 pt-28 sm:-mx-5 sm:px-5 sm:pt-36 md:pb-14">
          <Aurora colors={["var(--brass)", TILE[article.category], "262 70% 66%"]} alpha={0.2} size="70%" className="[mask-image:linear-gradient(black_60%,transparent)]" />
          <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_60%_at_50%_25%,black,transparent)]" />
          <div className="container max-w-3xl text-center">
            <Link
              href="/blog"
              className="press inline-flex h-9 items-center gap-1.5 rounded-full bg-card/70 px-3.5 text-[13px] text-ink-muted shadow-e1 transition-colors duration-interaction hover:text-foreground"
            >
              <ArrowLeft className="size-3.5" /> All posts
            </Link>
            <p className="mt-8 flex flex-wrap items-center justify-center gap-2">
              <span className="tile-tone rounded-full px-2.5 py-1 font-mono text-[11.5px] font-medium uppercase tracking-wide" style={{ "--tile": TILE[article.category] } as CSSProperties}>
                {article.category}
              </span>
              <span className="font-mono text-[12.5px] text-ink-muted" data-fact>
                {formatDate(article.date)} · {article.readingMinutes} min · {article.author}
              </span>
            </p>
            <h1 className="display-xl mt-6 text-balance">{article.title}</h1>
            <p className="lead mx-auto mt-6 max-w-2xl text-balance text-ink-muted">{article.description}</p>
          </div>
        </section>

        {/* The reading column, on a sheet that stands off the ground. */}
        <section className="container max-w-[50rem]">
          <div className="rounded-[2rem] bg-card px-6 py-10 shadow-e2 md:rounded-[2.5rem] md:px-14 md:py-14">
            {article.markdown !== undefined ? (
              <Markdown>{article.markdown}</Markdown>
            ) : (
              <div className="space-y-5 text-base leading-relaxed text-ink-muted">
                {(article.blocks ?? []).map((block, i) => (
                  <BlockView key={i} block={block} />
                ))}
              </div>
            )}
          </div>
        </section>

        {/* The close. */}
        <section className="container max-w-[50rem] py-12 md:py-16">
          <div className="tile-tone flex flex-col items-start justify-between gap-5 rounded-[2rem] p-7 sm:flex-row sm:items-center md:p-9" style={{ "--tile": "44 96% 70%" } as CSSProperties}>
            <div>
              <p className="text-[1.45rem] font-semibold tracking-heading">Send your first email and see every step.</p>
              <p className="mt-1.5 font-mono text-[12.5px] text-ink-muted" data-fact>
                3,000 a month free · no card
              </p>
              <BetaCapLine beta={await getBetaLimits()} className="mt-1.5 max-w-md text-[13px] text-ink-muted" />
            </div>
            <CtaButton label="Start free" className="shrink-0" arrow />
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
