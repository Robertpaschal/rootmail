import type { Metadata } from "next";
import { withShare } from "@/lib/share-meta";
import Link from "next/link";
import { Line, type Station } from "@rootmail/design";
import { Navbar } from "@/components/site/navbar";
import { Footer } from "@/components/site/footer";
import { DomainCheck } from "./domain-check";
import { LIMITS } from "./rate-limit";

/**
 * `/check` — the signature toy. Spec: `docs/design/04-EXPERIENCE.md` §6.
 *
 * This file is the page: a heading, the form (`DomainCheck`), and the static
 * argument underneath it. The lookup engine is `audit.ts`, the status → drawing
 * mapping is `render.ts`, and the JSON twin is `../api/check/route.ts`.
 *
 * LAW 1 — motion never makes content visible.
 * Everything on this page except `<DomainCheck>`'s own form state is a server
 * component. There is no `Reveal`, no `inView`, no opacity transition and no
 * timer anywhere in this tree, deliberately: the rest of the site can afford a
 * 700ms entrance, but this is the page whose entire claim is "what is really
 * there, right now", and a page that argues that cannot be a page you have to
 * wait for. With JavaScript disabled the heading, the form, the empty dotted
 * line, the four mechanism definitions, the legend and the whole argument below
 * are all present — and the form still works, because it posts to a server
 * action rather than to a `fetch`. Kill the script and read it: nothing is
 * missing but the word `looking…` on the button.
 *
 * LAW 2 — `prefers-reduced-motion` reaches the same information.
 * There is no animated route to any information here, so there is nothing to
 * skip. The one transition in the tree is the shared `.line-state` stroke
 * colour ease (`packages/design/tokens.css`), on geometry that is always
 * complete — and `tokens.css` already sets `transition: none` under
 * `prefers-reduced-motion`. A frozen frame is a readable frame either way.
 *
 * LAW 3 — the rendering law. Owned by `render.ts`, and stated ON THE PAGE in
 * `HowToRead` below, because a rendering law nobody can read is just an
 * inconsistency.
 */

export const metadata: Metadata = withShare({
  title: "Check a domain",
  description:
    "Type your domain. We read what public DNS actually says about your SPF, DKIM, DMARC and BIMI, show you the records verbatim, and tell you the second we looked. A DMARC record at p=none is published and doing nothing — every other checker draws that as a green tick, and we draw it as what it is. We do not send anything and we do not store your domain.",
  // The result is not addressable — §6.4 forbids a permalink containing
  // somebody's domain, because that would make us a public directory of other
  // people's DNS posture. So `/check` is the only URL, and it is the one indexed.
  alternates: { canonical: "/check" },
}, "/check");

/**
 * The worked example, drawn at rest, with no lookup and no script.
 *
 * This is the thesis (§6.2) and it has to be legible before the visitor types
 * anything: the node is solid because the record is REAL — we read it — and the
 * segment leaving it is dashed because the record is doing NOTHING. Publication
 * and protection are two different claims and only one of them is true.
 */
const ARGUMENT_STATIONS: Station[] = [
  { label: "DMARC published", state: "witnessed" },
  { label: "mail protected", state: "unknown" },
];

const PROMISES: Array<{ term: string; body: string }> = [
  { term: "Public DNS, read live", body: "Every lookup goes to a real resolver, the same one any mail provider asks." },
  { term: "Your domain isn't kept", body: "No log, no cookie, no link. Screenshot the result if you want to share it." },
  { term: "Blank when we can't tell", body: "A lookup that fails shows as failed, never as a missing record." },
];

export default function CheckPage() {
  return (
    <>
      <Navbar />
      {/* THE SAME GUTTER THE HOME PAGE USES, so this page's sections are the
          same objects as that page's — inset plates on a ground rather than
          full-bleed slices divided by a hairline. `<main>` had no padding and
          each section was `border-b border-rule`, which is precisely the flat
          composition the home page was rebuilt out of; this page never got the
          pass. See `.slab` in `globals.css`. */}
      <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
        <section className="slab settle lit">
          <div className="container py-14 md:py-20">
            <div className="max-w-2xl">
              <p className="font-mono text-[12.5px] uppercase tracking-heading text-ink-muted">
                Domain check
              </p>
              <h1 className="display-l mt-4 text-balance">
                What does the internet actually say about your email?
              </h1>
              <p className="lead mt-5 text-ink-muted">
                Type your domain. We look up what public DNS really publishes about it, draw
                the answer under the same rendering law we use in production, show you the
                records verbatim, and tell you the second we looked.
              </p>
            </div>

            <div className="mt-10 max-w-3xl">
              <DomainCheck />
            </div>
          </div>
        </section>

        <HowToRead />
        <Refusals />
      </main>
      <Footer />
    </>
  );
}

/* ------------------------------------------------------------- the law, read */

/**
 * The rendering law, on the page, with the `weak` case argued rather than
 * asserted. Server-rendered; no script reaches it.
 */
function HowToRead() {
  return (
    /* INVERTED, and not only for rhythm. This section is the rendering law
       itself — the one claim the whole product rests on — and on the home page
       that argument is carried on an ink band too. The alternation rule from
       the home page applies: no two adjacent sections on the same ground, and
       the seam here measures ~16:1. */
    <section id="how-to-read" className="slab settle ground-ink lit-edge">
      <div className="container py-14 md:py-20">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:gap-16">
          <div>
            <h2 className="display-m text-balance">
              A published record and a protected domain are two different claims.
            </h2>
            <p className="mt-5 text-[15px] leading-relaxed text-ink-muted">
              A DMARC record that reads <code className="font-mono text-[13px]">p=none</code> is
              published — we read it, so we draw its node solid — and it asks receivers to do
              nothing about mail that fails. Every other checker in this category renders that
              as a green tick, because a record exists. We draw the segment leaving it dashed,
              because the protection does not.
            </p>

            <div className="mt-8 overflow-x-auto pb-1">
              <Line
                scale="page"
                stations={ARGUMENT_STATIONS}
                label="DMARC published: witnessed. Mail protected: unknown — the segment between them is dashed."
              />
            </div>
            <p className="mt-3 font-mono text-[12.5px] leading-relaxed text-muted-foreground">
              v=DMARC1; p=none; rua=mailto:…
              <br />
              published · not protecting anything
            </p>
          </div>

          <div>
            <h3 className="text-[12.5px] uppercase tracking-heading text-ink-muted">
              The four states, and what each one is a claim about
            </h3>
            <dl className="ruled mt-4 border-y border-rule">
              {(
                [
                  [
                    "witnessed",
                    "solid",
                    "We queried the name, the resolver answered, and the record says what it needs to say. We saw it.",
                  ],
                  [
                    "inferred",
                    "hollow",
                    "We derived it rather than observed it. Nothing on this page is inferred — DNS either answered or it did not — but the state is drawn in the legend because the law is one law everywhere.",
                  ],
                  [
                    "unknown",
                    "dotted",
                    "We looked and found nothing, or we have not looked yet. The resting state of this page is entirely dotted for that reason.",
                  ],
                  [
                    "stopped",
                    "severed",
                    "It ends here and the reason is printed beside it: a mechanism blocked by a precondition, a domain that does not exist, or a resolver that would not answer.",
                  ],
                ] as const
              ).map(([state, drawing, body]) => (
                <div key={state} className="grid grid-cols-[6.5rem_1fr] gap-x-4 py-3.5">
                  <dt className="font-mono text-[13px]">
                    {state}
                    <span className="block text-[12.5px] text-muted-foreground">{drawing}</span>
                  </dt>
                  <dd className="text-sm leading-relaxed text-ink-muted">{body}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-5">
            </div>
            <p className="mt-6 max-w-prose text-sm leading-relaxed text-ink-muted">
              It is the same rule inside the product. An open is a tracking pixel firing, so an{" "}
              <span className="font-mono text-[13px]">opened</span> station renders hollow on
              every message in the dashboard, forever. We never draw a solid line through
              something we did not observe —{" "}
              <Link
                href="/about"
                className="underline decoration-rule underline-offset-4 hover:text-foreground"
              >
                which is most of what rootmail is
              </Link>
              .
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- the refusals */

function Refusals() {
  return (
    <section className="slab settle ground-linen ground-sky">
      <div className="container grid gap-4 py-14 md:grid-cols-3 md:py-20">
        {PROMISES.map((r) => (
          <div key={r.term} className="rounded-[1.75rem] bg-card p-6 shadow-e2">
            <p className="display-s text-balance">{r.term}</p>
            <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">{r.body}</p>
          </div>
        ))}
        <p className="font-mono text-[12.5px] text-muted-foreground md:col-span-3">
          {LIMITS.perIp} lookups an hour · also as JSON: <code>POST /api/check</code>
        </p>
      </div>
    </section>
  );
}
