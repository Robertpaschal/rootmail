import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { Aurora } from "@rootmail/design";
import { withShare } from "@/lib/share-meta";
import { Navbar } from "@/components/site/navbar";
import { Footer } from "@/components/site/footer";
import { ReadRail } from "@/components/site/changelog/read-rail";
import { getPublicChangelog, type ChangeKind, type ChangelogEntry } from "@/lib/changelog";

export const metadata: Metadata = withShare({
  alternates: { canonical: "/changelog" },
  title: "Changelog",
  description:
    "What's new in rootmail: new capabilities, improvements and fixes for senders and developers, dated and sorted.",
}, "/changelog");

/**
 * `/changelog`: the record of what shipped, told the way the product tells
 * an email's life, as one line with dated stops.
 *
 *  1. The opening: the claim and its count, then the newest release lifted
 *     out on its own sheet, because "what changed lately" is why most people
 *     open a changelog.
 *  2. The timeline: every release since, on the one line the design language
 *     keeps (the timeline rail). The rail fills with brass as you read down
 *     it (read-rail.tsx). Each year is a big outline numeral beside it; each
 *     release is a card that stands off the ground, its changes grouped by
 *     kind under a small coloured label (gold new, lilac improved, aqua
 *     fixed), with no rules between them.
 *
 * Kinds take pastel tile colours, never the state colours, which mean what
 * happened to a message.
 */

const KIND: Record<ChangeKind, { tile: string; label: string }> = {
  New: { tile: "44 96% 70%", label: "New" },
  Improved: { tile: "262 88% 87%", label: "Better" },
  Fixed: { tile: "192 70% 82%", label: "Fixed" },
};
const ORDER: ChangeKind[] = ["New", "Improved", "Fixed"];

function formatDate(iso: string, withYear = true) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

function KindLabel({ kind }: { kind: ChangeKind }) {
  return (
    <span className="tile-tone inline-flex h-6 items-center rounded-full px-2.5 font-mono text-[11.5px] font-medium uppercase tracking-wide" style={{ "--tile": KIND[kind].tile } as CSSProperties}>
      {KIND[kind].label}
    </span>
  );
}

function Groups({ entry, big = false }: { entry: ChangelogEntry; big?: boolean }) {
  return (
    <div className={big ? "mt-8 grid gap-6 md:grid-cols-3" : "mt-4 space-y-4"}>
      {ORDER.map((k) => {
        const items = entry.changes.filter((c) => c.kind === k);
        if (!items.length) return null;
        return (
          <div key={k}>
            <KindLabel kind={k} />
            <ul className={big ? "mt-3 space-y-3" : "mt-2 space-y-2"}>
              {items.map((c, j) => (
                <li key={j} className={big ? "text-[15.5px] leading-relaxed" : "max-w-prose text-[15px] leading-relaxed text-ink-muted"}>
                  {c.text}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

export default async function ChangelogPage() {
  const entries = await getPublicChangelog();
  const changeCount = entries.reduce((n, e) => n + e.changes.length, 0);
  const [latest, ...rest] = entries;
  const years = Array.from(new Set(rest.map((e) => e.date.slice(0, 4))));

  return (
    <>
      <Navbar />
      <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
        {/* 1 · the opening, full bleed under the nav like every opening */}
        <section className="relative isolate -mx-3 -mt-16 overflow-x-clip px-3 pb-10 pt-28 sm:-mx-5 sm:px-5 sm:pt-36 md:pb-14">
          <Aurora colors={["var(--brass)", "192 70% 60%", "262 70% 66%"]} alpha={0.2} size="70%" className="[mask-image:linear-gradient(black_60%,transparent)]" />
          <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_60%_at_50%_25%,black,transparent)]" />
          <div className="container text-center">
            <h1 className="display-xl mx-auto max-w-[14ch] text-balance">
              Everything shipped, <em className="block">dated.</em>
            </h1>
            <ul className="mx-auto mt-7 flex max-w-xl flex-wrap justify-center gap-2" data-fact>
              {[
                `${entries.length} releases`,
                `${changeCount} changes`,
                latest ? `newest ${formatDate(latest.date)}` : null,
              ]
                .filter(Boolean)
                .map((t) => (
                  <li key={t} className="rounded-full bg-card/70 px-3.5 py-1.5 font-mono text-[12.5px] text-ink-muted shadow-e1">
                    {t}
                  </li>
                ))}
            </ul>
          </div>

          {latest ? (
            <article className="container mt-10 md:mt-14">
              <div className="ground-ink ground-teal relative isolate overflow-clip rounded-[2.5rem] px-6 py-8 md:rounded-[3.5rem] md:px-12 md:py-12">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="rounded-full bg-brass px-3 py-1 text-[12.5px] font-semibold text-brass-ink">Newest</span>
                  <time dateTime={latest.date} className="font-mono text-[12.5px] text-ink-muted" data-fact>
                    {formatDate(latest.date)}
                  </time>
                </div>
                <h2 className="display-l mt-4 max-w-[22ch] text-balance">{latest.title}</h2>
                <Groups entry={latest} big />
              </div>
            </article>
          ) : null}
        </section>

        {/* 2 · the timeline */}
        {rest.length ? (
          <section className="container pb-16 pt-6 md:pb-24 md:pt-10">
            <h2 className="display-m mb-10 max-w-xl text-balance md:mb-14">
              And every release <em>before it.</em>
            </h2>
            <ReadRail>
              {rest.map((entry, i) => {
                const year = entry.date.slice(0, 4);
                const newYear = i === 0 || rest[i - 1].date.slice(0, 4) !== year;
                return (
                  <li key={`${entry.date}-${i}`} className="cl-stop">
                    {newYear && years.length > 1 ? (
                      <p aria-hidden="true" className="cl-year outline-word" data-word={year} />
                    ) : null}
                    <time dateTime={entry.date} className="cl-date font-mono text-[12.5px] text-ink-muted" data-fact>
                      <span aria-hidden="true" className="cl-node" />
                      {formatDate(entry.date, false)}
                      <span className="sr-only"> {year}</span>
                    </time>
                    <article className="cl-card">
                      <h3 className="display-s text-balance">{entry.title}</h3>
                      <Groups entry={entry} />
                    </article>
                  </li>
                );
              })}
            </ReadRail>
          </section>
        ) : null}
      </main>
      <Footer />
    </>
  );
}
