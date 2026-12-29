import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { withShare } from "@/lib/share-meta";
import { breadcrumbs, graph, ORG } from "@/lib/schema";
import { PAGES } from "@/lib/site";
import { Aurora, Line, type Station } from "@rootmail/design";
import { JsonLd } from "@/components/site/json-ld";
import { Navbar } from "@/components/site/navbar";
import { Footer } from "@/components/site/footer";
import { DomainCheck } from "./domain-check";
import { LIMITS } from "./rate-limit";

export const metadata: Metadata = withShare({
  ...PAGES.check,
  // The result has no address of its own, so nobody's DNS posture becomes a
  // public page. `/check` is the only URL, and the one indexed.
  alternates: { canonical: "/check" },
}, "/check");

/**
 * `/check`: the tool first, then one picture and three promises.
 *
 *  1. The opening is the tool itself, full bleed under the nav: type a domain
 *     and watch the records come back (domain-check.tsx).
 *  2. One scene on the night sheet: a DMARC record at p=none is published but
 *     protects nothing, drawn as the product's line (solid to "published",
 *     dashed past it) beside the record itself.
 *  3. Three promises on three tiles, and the one limit.
 */

const ARGUMENT_STATIONS: Station[] = [
  { label: "Record found", state: "witnessed" },
  { label: "Mail protected", state: "unknown" },
];

const PROMISES = [
  { term: "Read live", body: "Every lookup asks a real resolver, the same one a mail provider asks.", tile: "44 96% 70%" },
  { term: "Not kept", body: "No log, no cookie, no link. Take a screenshot if you want to share it.", tile: "262 88% 87%" },
  { term: "Blank when unsure", body: "A lookup that fails shows as failed, never as a missing record.", tile: "192 70% 82%" },
];

export default function CheckPage() {
  return (
    <>
      <JsonLd data={graph(
        {
          "@type": "WebApplication",
          name: PAGES.check.title,
          description: PAGES.check.description,
          url: "https://rootmail.io/check",
          applicationCategory: "DeveloperApplication",
          operatingSystem: "Any",
          isAccessibleForFree: true,
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
          publisher: ORG,
        },
        breadcrumbs({ name: PAGES.check.title, path: "/check" }),
      )} />
      <Navbar />
      <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
        <section className="relative isolate -mx-3 -mt-16 overflow-x-clip px-3 pb-14 pt-28 sm:-mx-5 sm:px-5 sm:pt-36 md:pb-20">
          <Aurora colors={["var(--brass)", "192 70% 60%", "150 40% 60%"]} alpha={0.22} size="75%" className="[mask-image:linear-gradient(black_60%,transparent)]" />
          <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_60%_at_50%_25%,black,transparent)]" />
          <div className="container text-center">
            <h1 className="display-xl mx-auto max-w-[14ch] text-balance">
              Check your domain. <em className="block whitespace-nowrap [font-size:min(1em,calc((100vw-4rem)/9.2))]">See what it really says.</em>
            </h1>
            <p className="lead mx-auto mt-6 max-w-xl text-balance text-ink-muted">
              Type it in. We read your SPF, DKIM, DMARC and BIMI records from public DNS right now and show them to you word for word.
            </p>
          </div>
          <div className="container mt-10 md:mt-12">
            <div className="mx-auto max-w-3xl">
              <DomainCheck />
            </div>
          </div>
        </section>

        <section className="ground-ink ground-dusk relative isolate overflow-clip rounded-[2.5rem] md:rounded-[3.5rem]">
          <Aurora colors={["var(--brass)", "262 70% 62%", "205 75% 55%"]} alpha={0.26} size="60%" />
          <div className="container grid gap-10 py-16 md:py-24 lg:grid-cols-2 lg:items-center lg:gap-16">
            <div>
              <h2 className="display-l max-w-[14ch] text-balance">
                Published isn&apos;t <em>protected.</em>
              </h2>
              <p className="mt-5 max-w-md text-[15.5px] leading-relaxed text-ink-muted">
                A DMARC record set to <code className="font-mono text-[14px]">p=none</code> exists, and asks mailboxes to do nothing with mail
                that fails. So we draw it as found, and the protection as not there yet.
              </p>
            </div>
            <div className="rounded-[2rem] bg-[hsl(44_60%_97%)] p-6 text-[hsl(30_10%_9%)] shadow-e3 md:p-8">
              <p className="font-mono text-[12.5px] text-[hsl(30_5%_37%)]">_dmarc.cafe-lumen.com · TXT</p>
              <p className="mt-2 break-all font-mono text-[15px] font-medium">v=DMARC1; p=none; rua=mailto:dmarc@cafe-lumen.com</p>
              <div className="mt-8 [--card:44_60%_97%] [--ink:30_10%_9%] [--line-dim:34_10%_70%]">
                <Line scale="page" fluid stations={ARGUMENT_STATIONS} label="Record found: seen. Mail protected: not yet, the line past it is dashed." />
              </div>
            </div>
          </div>
        </section>

        <section className="container py-16 md:py-24">
          <ul className="grid gap-4 md:grid-cols-3 md:gap-5">
            {PROMISES.map((p, i) => (
              <li key={p.term} className="tile-tone rounded-[1.75rem] p-6 shadow-e2 md:p-7" style={{ "--tile": p.tile, rotate: `${[-1.5, 1, -0.5][i]}deg` } as CSSProperties}>
                <p className="text-[1.45rem] font-semibold tracking-heading">{p.term}</p>
                <p className="mt-2 text-[15px] leading-relaxed">{p.body}</p>
              </li>
            ))}
          </ul>
          <p className="mt-8 text-center font-mono text-[12.5px] text-ink-muted" data-fact>
            {LIMITS.perIp} lookups an hour · also as JSON: POST /api/check
          </p>
        </section>
      </main>
      <Footer />
    </>
  );
}
