import type { Metadata } from "next";
import { withShare } from "@/lib/share-meta";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Navbar } from "@/components/site/navbar";
import { Footer } from "@/components/site/footer";
import type { CSSProperties } from "react";
import { Aurora } from "@rootmail/design";
import { getPublicBlog, isArticle, type Post, type PostCategory } from "@/lib/blog";

export const metadata: Metadata = withShare({
  alternates: { canonical: "/blog" },
  title: "Blog: notes on sending email",
  description:
    "Stories from the rootmail team, practical guides to the product, and things worth reading.",
}, "/blog");

/**
 * `/blog`: the newest post lifted onto its own warm sheet, then every other
 * post as a card that stands off the ground. Cards are not one shape repeated:
 * each category has its own tile colour, and every third card runs wide with a
 * larger title, so the index reads as a page of different things.
 */

const TILE: Record<PostCategory, string> = {
  Company: "44 96% 70%",
  Guide: "192 70% 82%",
  "Things we like": "16 95% 83%",
};

function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

const hrefOf = (p: Post) => (isArticle(p) ? `/blog/${p.slug}` : p.externalUrl);
const lengthOf = (p: Post) => (isArticle(p) ? `${p.readingMinutes} min` : `${p.source} ↗`);

export default async function BlogPage() {
  const allPosts = await getPublicBlog();
  const [lead, ...rest] = allPosts;
  const articles = allPosts.filter(isArticle).length;

  const Card = ({ post, wide }: { post: Post; wide: boolean }) => {
    const external = !isArticle(post);
    const body = (
      <span className="flex h-full flex-col">
        <span className="flex items-center gap-2">
          <span className="tile-tone rounded-full px-2.5 py-1 font-mono text-[11.5px] font-medium uppercase tracking-wide" style={{ "--tile": TILE[post.category] } as CSSProperties}>
            {post.category}
          </span>
          <span className="font-mono text-[12.5px] text-ink-muted" data-fact>
            {formatDate(post.date)} · {lengthOf(post)}
          </span>
        </span>
        <span className={`mt-5 block text-balance font-semibold tracking-heading group-hover:text-brass-text ${wide ? "text-[1.9rem] leading-tight" : "text-[1.3rem] leading-snug"}`}>
          {post.title}
        </span>
        {post.description ? <span className="mt-3 block text-[15px] leading-relaxed text-ink-muted">{post.description}</span> : null}
        <span className="mt-auto inline-flex items-center gap-1.5 pt-6 text-sm font-medium">
          {external ? (
            <>
              Read on {post.source} <ArrowUpRight className="size-4" />
            </>
          ) : (
            <>
              Read it <ArrowRight className="size-4" />
            </>
          )}
        </span>
      </span>
    );
    const cls = "press group block h-full rounded-[1.75rem] bg-card p-6 shadow-e2 transition-transform duration-interaction hover:-translate-y-0.5 md:p-7";
    return external ? (
      <a href={hrefOf(post)} target="_blank" rel="noreferrer" className={cls}>
        {body}
      </a>
    ) : (
      <Link href={hrefOf(post)} className={cls}>
        {body}
      </Link>
    );
  };

  return (
    <>
      <Navbar />
      <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
        <section className="relative isolate -mx-3 -mt-16 overflow-x-clip px-3 pb-10 pt-28 sm:-mx-5 sm:px-5 sm:pt-36 md:pb-14">
          <Aurora colors={["var(--brass)", "16 95% 70%", "192 70% 60%"]} alpha={0.2} size="70%" className="[mask-image:linear-gradient(black_60%,transparent)]" />
          <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_60%_at_50%_25%,black,transparent)]" />
          <div className="container text-center">
            <h1 className="display-xl mx-auto max-w-[13ch] text-balance">
              Notes from <em className="block">the rootmail team.</em>
            </h1>
            <p className="mt-6 font-mono text-[12.5px] text-ink-muted" data-fact>
              {allPosts.length} posts · {articles} written here · newest first
            </p>
          </div>

          {lead ? (
            <div className="container mt-10 md:mt-14">
              <Link
                href={hrefOf(lead)}
                {...(isArticle(lead) ? {} : { target: "_blank", rel: "noreferrer" })}
                className="slab ground-linen ground-blush group relative isolate block overflow-clip rounded-[2.5rem] px-7 py-10 md:rounded-[3.5rem] md:px-14 md:py-16"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-brass px-3 py-1 text-[12.5px] font-semibold text-brass-ink">Newest</span>
                  <span className="font-mono text-[12.5px] text-ink-muted" data-fact>
                    {lead.category} · {formatDate(lead.date)} · {lengthOf(lead)}
                  </span>
                </span>
                <span className="display-l mt-6 block max-w-[20ch] text-balance group-hover:text-brass-text">{lead.title}</span>
                {lead.description ? <span className="lead mt-5 block max-w-2xl text-ink-muted">{lead.description}</span> : null}
                <span className="mt-8 inline-flex h-12 items-center gap-2 rounded-full bg-foreground px-6 text-sm font-semibold text-background">
                  {isArticle(lead) ? "Read it" : `Read on ${lead.source}`}
                  {isArticle(lead) ? <ArrowRight className="size-4" /> : <ArrowUpRight className="size-4" />}
                </span>
              </Link>
            </div>
          ) : null}
        </section>

        {rest.length > 0 ? (
          <section className="container pb-12 md:pb-16">
            <ul className="grid gap-4 md:grid-cols-2 md:gap-5 lg:grid-cols-3">
              {rest.map((post, i) => {
                const wide = i % 3 === 0 && rest.length > 2;
                return (
                  <li key={post.slug} className={wide ? "md:col-span-2" : undefined}>
                    <Card post={post} wide={wide} />
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        <section className="container pb-16 md:pb-24">
          <div className="flex flex-col items-start justify-between gap-4 rounded-[1.75rem] bg-card/60 p-6 sm:flex-row sm:items-center md:p-7">
            <p className="max-w-xl text-[15.5px]">Product updates and sending notes go out on X first.</p>
            <a
              href="https://x.com/rootmail"
              target="_blank"
              rel="noreferrer"
              className="press inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-5 text-sm font-semibold text-background"
            >
              Follow @rootmail <ArrowUpRight className="size-4" />
            </a>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
