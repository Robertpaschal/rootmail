import Link from "next/link";
import { CtaButton } from "../cta-button";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FloatingTiles } from "./floating-tiles";
import { TrySend } from "./try-send";
import { Ribbon } from "./ribbon";

/**
 * The hero: one plain promise, then the product itself to try (§14, owner
 * feedback 22 December 2026: "the users' interactivity and experience leads
 * the appreciation of the true product"). No diagram to decode; press send and
 * watch what happens.
 */
export function HomeHero() {
  return (
    <section className="relative isolate overflow-hidden pb-16 pt-12 sm:pt-20 md:pb-24">
      {/* Depth: a soft dotted field and two warm lights behind everything. */}
      <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_60%_at_50%_20%,black,transparent)]" />
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-[-12rem] -z-20 h-[36rem] w-[60rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,hsl(var(--brass)/0.22),transparent)]" />
      <div className="relative">
        <FloatingTiles />

      <div className="container relative py-4 text-center lg:py-10">
        <h1 className="display-xl mx-auto max-w-[18ch] text-balance">
          Send your business&apos;s email. <em>See what happens next.</em>
        </h1>
        <p className="lead mx-auto mt-6 max-w-xl text-ink-muted">
          Receipts, password resets, newsletters and the replies people send back, from your own address,
          with every step told to you in plain words.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <CtaButton label="Start free" size="lg" arrow />
          <Link href="/pricing" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
            See pricing
          </Link>
        </div>
      </div>
      </div>

      <Ribbon />

      <div className="mt-14 px-0 sm:px-2 md:mt-10">
        <TrySend />
      </div>
    </section>
  );
}
