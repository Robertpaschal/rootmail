import type { CSSProperties } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Aurora, Line, ScrollFx, type Station } from "@rootmail/design";
import { withShare } from "@/lib/share-meta";
import { Footer } from "@/components/site/footer";
import { Navbar } from "@/components/site/navbar";
import { CtaButton } from "@/components/site/cta-button";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = withShare({
  alternates: { canonical: "/about" },
  title: "About",
  description:
    "Why rootmail exists: every email your business sends, from receipts to newsletters, in one place. Simple enough for a non-technical team, deep enough for an engineer.",
}, "/about");

/**
 * `/about`, told as a story in five scenes:
 *
 *  1. The claim, with the chain itself: one email's custody drawn as the
 *     product's own line, solid where someone saw it happen, hollow where it
 *     is a guess.
 *  2. The problem: four tools on a night sheet, each blind to what the others
 *     know, joined only by dashed lines that never arrive.
 *  3. The answer: three layers that stack as you scroll, because you turn
 *     them on one after another and never move house.
 *  4. Two front doors into one product, each on its own warm or cool sheet.
 *  5. What we hold to, each belief with the mechanism that makes it true.
 *
 * No rules between anything: sections change by ground and air.
 */

const CHAIN: Station[] = [
  { label: "You send it", state: "witnessed", at: "09:14:02" },
  { label: "Provider accepts", state: "witnessed", at: "09:14:03" },
  { label: "Mailbox has it", state: "witnessed", at: "09:14:05" },
  { label: "Read, probably", state: "inferred", at: "09:21" },
  { label: "They reply", state: "witnessed", at: "09:40" },
];

const STACK = [
  { tool: "A service for receipts", blind: "who asked you to stop emailing them", tile: "44 96% 70%", tilt: "-3deg" },
  { tool: "A tool for newsletters", blind: "which addresses bounced yesterday", tile: "262 88% 87%", tilt: "2deg" },
  { tool: "A tool for sales emails", blind: "either of the two above", tile: "192 70% 82%", tilt: "-1.5deg" },
  { tool: "A spreadsheet of opt-outs", blind: "nothing enforces it when you send", tile: "16 95% 83%", tilt: "3deg" },
];

const LAYERS = [
  { n: "01", name: "Send", body: "One message from your own address, with a record of everything that happened to it.", fact: "every step · written down · never edited", tile: "44 96% 70%" },
  { n: "02", name: "Converse", body: "The reply comes back to a conversation in your inbox, not a mailbox nobody reads.", fact: "one inbox · every kind of email", tile: "262 88% 87%" },
  { n: "03", name: "Prove", body: "A signed record anyone can check without having to trust us.", fact: "ed25519 · pins the content", tile: "192 70% 82%" },
];

const BELIEFS = [
  { claim: "An unsubscribe means everywhere.", fact: "one do-not-send list · checked before every send" },
  { claim: "Every number comes with its window.", fact: "1,204 sent · last 30 days" },
  { claim: "A line is solid only when we saw it happen.", fact: "opened · a guess · drawn hollow" },
];

export default function AboutPage() {
  return (
    <>
      <Navbar />
      <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
        {/* 1 · the claim, and the chain */}
        <section className="relative isolate -mx-3 -mt-16 overflow-x-clip px-3 pb-14 pt-28 sm:-mx-5 sm:px-5 sm:pt-36 md:pb-20">
          <Aurora colors={["var(--brass)", "150 40% 60%", "262 70% 66%"]} alpha={0.22} size="75%" className="[mask-image:linear-gradient(black_60%,transparent)]" />
          <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_60%_at_50%_25%,black,transparent)]" />
          <div className="container text-center">
            <h1 className="display-xl mx-auto max-w-[13ch] text-balance">
              Email is a chain <em>of custody.</em>
            </h1>
            <p className="lead mx-auto mt-6 max-w-xl text-balance text-ink-muted">
              Every email passes from you to a provider to a mailbox to a person. Nobody was keeping the record. Rootmail does, for every piece
              of it, including the email you send for someone else.
            </p>
          </div>
          <div className="container mt-12 md:mt-16">
            <div className="mx-auto max-w-4xl rounded-[2rem] bg-card p-6 shadow-e2 md:p-10">
              <p className="font-mono text-[12.5px] text-ink-muted" data-fact>
                receipt #4821 · to ana@cafe-lumen.com
              </p>
              <Line stations={CHAIN} scale="page" className="mt-6" label="One receipt's custody: sent, accepted, delivered, probably read, replied." />
              <p className="mt-6 text-[14px] text-ink-muted">
                Solid: someone saw it happen. Hollow: a guess, and we say so.
              </p>
            </div>
          </div>
        </section>

        {/* 2 · the problem: four tools, blind to each other */}
        <section className="ground-ink ground-dusk relative isolate overflow-clip rounded-[2.5rem] md:rounded-[3.5rem]">
          <Aurora colors={["var(--brass)", "262 70% 62%", "205 75% 55%"]} alpha={0.28} size="60%" />
          <div className="container py-16 md:py-24">
            <h2 className="display-l max-w-[18ch] text-balance">
              Grow past the basics and email becomes <em>four products.</em>
            </h2>
            <ul className="about-stack mt-12">
              {STACK.map((s, i) => (
                <li key={s.tool} className="tile-tone about-tool" style={{ "--tile": s.tile, "--tilt": s.tilt, "--i": i } as CSSProperties}>
                  <p className="text-[1.3rem] font-semibold tracking-heading">{s.tool}</p>
                  <p className="mt-2 text-[15px] text-ink-muted">Doesn&apos;t know {s.blind}.</p>
                </li>
              ))}
            </ul>
            <p className="mt-12 max-w-xl text-[15.5px] leading-relaxed text-ink-muted">
              None of them share a contact, a reputation or a history. The day you switch, you import everything again and start your
              sending reputation from zero.
            </p>
          </div>
        </section>

        {/* 3 · the answer: layers that stack */}
        <section className="container py-16 md:py-24">
          <h2 className="display-l max-w-[16ch] text-balance">
            You never move house. <em>You add a layer.</em>
          </h2>
          <ScrollFx mode="enter" className="about-layers mt-12">
            {LAYERS.map((l, i) => (
              <article key={l.n} className="tile-tone about-layer sfx-step" style={{ "--tile": l.tile, "--i": i, "--t": 0.15 + i * 0.25 } as CSSProperties}>
                <p className="display-num text-5xl font-semibold leading-none">{l.n}</p>
                <h3 className="mt-5 text-[1.6rem] font-semibold tracking-heading">{l.name}</h3>
                <p className="mt-2 text-[15.5px] leading-relaxed">{l.body}</p>
                <p className="mt-4 font-mono text-[12.5px] text-ink-muted" data-fact>
                  {l.fact}
                </p>
              </article>
            ))}
          </ScrollFx>
        </section>

        {/* 4 · two front doors */}
        <section className="grid gap-3 md:grid-cols-2">
          <div className="ground-linen ground-blush rounded-[2.5rem] px-7 py-12 md:rounded-[3.5rem] md:px-12 md:py-16">
            <p className="font-mono text-[12.5px] uppercase tracking-wide text-ink-muted">Front door one</p>
            <h2 className="display-m mt-3 max-w-[16ch] text-balance">For people who want to reach <em>their people.</em></h2>
            <p className="mt-4 max-w-md text-[15.5px] leading-relaxed text-ink-muted">
              Design an email, build a list, send a campaign, follow up and read what comes back, all in one place. No code.
            </p>
            <div className="mt-8 max-w-sm rounded-2xl bg-card p-4 shadow-e2">
              <p className="text-[13px] text-ink-muted">Campaign · Spring menu</p>
              <p className="mt-1 text-[15px] font-semibold">1,204 sent · 38 replies in your inbox</p>
            </div>
          </div>
          <div className="ground-linen ground-sky rounded-[2.5rem] px-7 py-12 md:rounded-[3.5rem] md:px-12 md:py-16">
            <p className="font-mono text-[12.5px] uppercase tracking-wide text-ink-muted">Front door two</p>
            <h2 className="display-m mt-3 max-w-[16ch] text-balance">For developers who&apos;d rather not <em>run email.</em></h2>
            <p className="mt-4 max-w-md text-[15.5px] leading-relaxed text-ink-muted">
              The same product through a REST API and webhooks. The same data and the same records.
            </p>
            <div className="mt-8 max-w-sm rounded-2xl bg-card p-4 font-mono text-[13px] shadow-e2">
              <p className="text-ink-muted">POST /v1/messages</p>
              <p className="mt-1 font-semibold">202 Accepted</p>
            </div>
          </div>
        </section>

        {/* 5 · what we hold to */}
        <section className="container py-16 md:py-24">
          <ul className="space-y-14 md:space-y-20">
            {BELIEFS.map((b, i) => (
              <li key={b.claim} className={cn("max-w-3xl", i % 2 === 1 && "md:ml-auto md:text-right")}>
                <h2 className="display-l text-balance">{b.claim}</h2>
                <p className="mt-4 inline-flex rounded-full bg-card px-4 py-2 font-mono text-[12.5px] text-ink-muted shadow-e1" data-fact>
                  {b.fact}
                </p>
              </li>
            ))}
          </ul>
          <div className="mt-20 flex flex-col items-start gap-6 md:mt-28">
            <h2 className="display-m max-w-2xl text-balance">
              If email is the part of your product you can&apos;t account for, <em>that&apos;s the part we built.</em>
            </h2>
            <div className="flex flex-col gap-3 sm:flex-row">
              <CtaButton label="Start free" size="lg" arrow />
              <Link href="/contact" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
                Talk to us
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
