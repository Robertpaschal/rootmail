import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { Aurora } from "@rootmail/design";
import { withShare } from "@/lib/share-meta";
import Link from "next/link";
import { Footer } from "@/components/site/footer";
import { Navbar } from "@/components/site/navbar";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = withShare({
  alternates: { canonical: "/careers" },
  title: "Careers",
  description:
    "rootmail is an early-stage team rebuilding email infrastructure from the ground up. If you push boundaries, we'd love to hear from you.",
}, "/careers");

/**
 * `/careers`: the opening, the three unsolved problems on the night sheet as
 * three tipped tiles, how we work with what each costs us, then the honest
 * answer (no roles open yet) and the one way in.
 */

const principles = [
  {
    name: "Think from first principles",
    cost: "we rebuild things that already work, when we can do them better",
  },
  {
    name: "Ship things that are real",
    cost: "a feature waits until the code behind it is live",
  },
  {
    name: "Serve everyone who sends",
    cost: "two front doors to design, and neither may be the lesser one",
  },
  {
    name: "Sweat the unglamorous parts",
    cost: "suppression and audit trails get the same care as the studio",
  },
];

const UNSOLVED = [
  { what: "Reaching the inbox", why: "Nobody can promise it, so we say what we do instead.", tile: "44 96% 70%", tilt: "-2deg" },
  { what: "Proving what you sent", why: "Almost no tool does it. Every Rootmail email ends with a signed record.", tile: "262 88% 87%", tilt: "1.5deg" },
  { what: "Keeping senders apart", why: "Everyone rebuilds it from nothing. We built it once, for everyone.", tile: "192 70% 82%", tilt: "-1deg" },
];

export default function CareersPage() {
  return (
    <>
      <Navbar />
      <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
        <section className="relative isolate -mx-3 -mt-16 overflow-x-clip px-3 pb-14 pt-28 sm:-mx-5 sm:px-5 sm:pt-36 md:pb-20">
          <Aurora colors={["var(--brass)", "14 90% 64%", "262 70% 66%"]} alpha={0.22} size="75%" className="[mask-image:linear-gradient(black_60%,transparent)]" />
          <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_60%_at_50%_25%,black,transparent)]" />
          <div className="container text-center">
            <h1 className="display-xl mx-auto max-w-[14ch] text-balance">
              Help us rebuild email <em className="block">from the ground up.</em>
            </h1>
            <p className="lead mx-auto mt-6 max-w-xl text-balance text-ink-muted">
              A small, early team making the machinery behind every email simple enough to run and trustworthy enough to bet a business on.
            </p>
          </div>
        </section>

        <section className="ground-ink ground-dusk relative isolate overflow-clip rounded-[2.5rem] md:rounded-[3.5rem]">
          <Aurora colors={["var(--brass)", "262 70% 62%", "205 75% 55%"]} alpha={0.26} size="60%" />
          <div className="container py-16 md:py-24">
            <h2 className="display-l max-w-[18ch] text-balance">
              People think email is solved. <em>It isn&apos;t.</em>
            </h2>
            <ul className="mt-12 grid gap-4 md:grid-cols-3 md:gap-6">
              {UNSOLVED.map((u) => (
                <li key={u.what} className="tile-tone rounded-[1.75rem] p-6 shadow-e3 md:p-7" style={{ "--tile": u.tile, rotate: u.tilt } as CSSProperties}>
                  <p className="text-[1.45rem] font-semibold tracking-heading">{u.what}</p>
                  <p className="mt-2 text-[15px] leading-relaxed">{u.why}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="container py-16 md:py-24">
          <h2 className="display-l max-w-[14ch] text-balance">
            How we work, <em>and what it costs us.</em>
          </h2>
          <ol className="mt-12 grid gap-4 md:grid-cols-2 md:gap-5">
            {principles.map((p, i) => (
              <li key={p.name} className="flex gap-5 rounded-[1.75rem] bg-card p-6 shadow-e2 md:p-7">
                <span className="display-num text-4xl font-semibold leading-none text-brass-text">{String(i + 1).padStart(2, "0")}</span>
                <span>
                  <span className="block text-[1.3rem] font-semibold tracking-heading">{p.name}</span>
                  <span className="mt-2 block text-[15px] leading-relaxed text-ink-muted">It costs us: {p.cost}.</span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        <section className="container pb-16 md:pb-24">
          <div className="slab ground-linen ground-blush rounded-[2.5rem] px-7 py-12 text-center md:rounded-[3.5rem] md:px-14 md:py-16">
            <p className="font-mono text-[12.5px] text-ink-muted" data-fact>
              open roles · 0 · posted here first
            </p>
            <h2 className="display-l mx-auto mt-4 max-w-[16ch] text-balance">
              Introduce yourself <em>before the roles go up.</em>
            </h2>
            <p className="lead mx-auto mt-5 max-w-xl text-balance text-ink-muted">
              Tell us what you&apos;ve made, and what you&apos;d want to make here.
            </p>
            <Link href="/contact" className={cn(buttonVariants({ size: "lg" }), "mt-8")}>
              Introduce yourself
            </Link>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
