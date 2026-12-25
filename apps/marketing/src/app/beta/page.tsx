import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { Aurora, Metric } from "@rootmail/design";
import { Navbar } from "@/components/site/navbar";
import { Footer } from "@/components/site/footer";
import { betaStatus } from "@/lib/beta";
import { ResendConfirmation } from "./resend-confirmation";
import { WaitlistForm } from "./waitlist-form";

const title = "Join the rootmail beta";
const description =
  "Every email your business sends, from receipts to newsletters, in one place. rootmail is in closed beta: ask for an invite and get everything unlocked.";

/**
 * The link we hand out.
 *
 * This is what goes in an X bio, a DM, a launch post — so the card is the
 * feature, not decoration: a bare rootmail.io/beta with no preview renders as a
 * grey rectangle nobody clicks. The image itself comes from the sibling
 * opengraph-image.tsx, which Next wires into these tags automatically.
 */
export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "https://rootmail.io/beta" },
  openGraph: {
    type: "website",
    siteName: "rootmail",
    title,
    description,
    url: "https://rootmail.io/beta",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
  },
  robots: { index: true, follow: true },
};

/**
 * `/beta` — three shapes.
 *
 *  B1  bare page ground, type-led, and the seat count rendered as a REAL
 *      figure through `<Metric>`, which requires a window and a method by
 *      type. "12 of 40 places left" is the most consequential number on this
 *      page and it was set at 14px beside the rest of the prose; it is now the
 *      thing the eye lands on, and it carries where it came from
 *  B2  the ask: the form at 3fr against a 2fr ledger of what the deal is.
 *      Asymmetric on purpose — the form is the point of the page
 *  B3  one ruled row for the people who already hold a code
 *
 * WHAT THIS REPLACES: a centred badge over a centred heading over two centred
 * paragraphs, then three icon-and-text blocks in a right-hand column and a
 * bordered box. Centring everything is what a page does when it has not decided
 * what its one ask is.
 */
const PROMISES = [
  {
    title: "Everything unlocked",
    body: "Every feature, free for the whole round.",
    fact: "all features · this round",
  },
  {
    title: "You talk to a person",
    body: "Reply to any email we send and it lands with us.",
    fact: "reply-to · a person on the other end",
  },
  {
    title: "Sending is capped",
    body: "Our email provider keeps every new sender on starter limits until it approves production access. Ours lift when that approval comes.",
    fact: "daily cap · starter limits · stay until production access is approved",
  },
];

export default async function BetaPage() {
  const beta = await betaStatus();
  const full = beta.closed && !beta.accepting;

  const taken = beta.seatsTotal > 0 ? beta.seatsTotal - (full ? 0 : beta.seatsLeft) : 0;

  // Hero text sits beside the seat card only when there is one to sit beside.
  const side = beta.seatsTotal > 0 ? " lg:mx-0" : "";
  return (
    <>
      <Navbar />
      <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
        <section className="relative isolate -mx-3 -mt-16 overflow-x-clip px-3 pb-14 pt-28 sm:-mx-5 sm:px-5 sm:pt-36 md:pb-20">
          <Aurora colors={["var(--brass)", "262 70% 66%", "150 40% 60%"]} alpha={0.22} size="75%" className="[mask-image:linear-gradient(black_60%,transparent)]" />
          <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_60%_at_50%_25%,black,transparent)]" />
          <div className={beta.seatsTotal > 0 ? "container grid gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-center lg:gap-16" : "container"}>
            <div className={beta.seatsTotal > 0 ? "text-center lg:text-left" : "text-center"}>
              <h1 className={`display-xl mx-auto max-w-[12ch] text-balance${side}`}>
                Help us <em className="block">finish rootmail.</em>
              </h1>
              <p className={`lead mx-auto mt-6 max-w-xl text-balance text-ink-muted${side}`}>
                It works today, and it&apos;s early enough that what you say still changes it.
              </p>
              {beta.openTry ? (
                <p className={`mx-auto mt-5 max-w-xl text-[15px] text-ink-muted${side}`}>
                  You don&apos;t need an invite to try it. Ask for a beta seat below for a bigger daily sending allowance.
                </p>
              ) : null}
            </div>

            {/* The round, drawn as seats: filled for taken, open for free. When the
                seat ledger can't be read, the card is left out rather than shown empty. */}
            {beta.seatsTotal > 0 ? (
            <div className="rounded-[2rem] bg-card p-6 shadow-e2 md:p-8">
              <Metric value={full ? 0 : beta.seatsLeft} label="places left" window="this round" method="invite ledger" size="lg" threshold={`of ${beta.seatsTotal}`} />
              <ul aria-hidden="true" className="mt-6 flex flex-wrap gap-2.5">
                {Array.from({ length: beta.seatsTotal }, (_, i) => (
                  <li key={i} className={i < taken ? "size-9 rounded-full bg-brass shadow-e1" : "size-9 rounded-full border-2 border-dashed border-[hsl(var(--line-dim))]"} />
                ))}
              </ul>
              <p className="mt-5 text-[15px] leading-relaxed text-ink-muted">
                {full
                  ? "Every place in this round is taken. Add yourself and you're first to hear when the next one opens."
                  : "We invite in small batches so the people inside get real attention."}
              </p>
            </div>
            ) : null}
          </div>
        </section>

        <section className="container pb-12 md:pb-16">
          <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-8">
            <WaitlistForm />
            <ul className="grid gap-4">
              {PROMISES.map((p, i) => (
                <li key={p.title} className="tile-tone rounded-[1.75rem] p-6" style={{ "--tile": ["44 96% 70%", "262 88% 87%", "192 70% 82%"][i] } as CSSProperties}>
                  <h2 className="text-[1.3rem] font-semibold tracking-heading">{p.title}</h2>
                  <p className="mt-1.5 text-[15px] leading-relaxed">{p.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="container grid gap-4 pb-16 md:grid-cols-2 md:pb-24">
          <div className="rounded-[1.75rem] bg-card/60 p-6 md:p-7">
            <p className="text-[15.5px]">
              {beta.openTry
                ? "You don't need an invite code to try rootmail. A beta seat adds a bigger daily sending allowance."
                : "Already have an invite code?"}
            </p>
            <a href="https://app.rootmail.io/signup" className="press mt-5 inline-flex h-11 items-center rounded-full bg-foreground px-5 text-sm font-semibold text-background">
              Create your account
            </a>
          </div>
          <div id="resend-confirmation" className="scroll-mt-24 rounded-[1.75rem] bg-card/60 p-6 md:p-7">
            <p className="text-[15.5px]">
              Joined the waitlist but never got Amazon&apos;s confirmation email, or the link expired? Each link works for 24 hours.
            </p>
            <div className="mt-5 max-w-sm">
              <ResendConfirmation />
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
