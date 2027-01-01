import Link from "next/link";
import { Aurora, ScrollFx } from "@rootmail/design";
import { CtaButton } from "../cta-button";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PhoneSky } from "./hero-planes";
import { TrySend } from "./try-send";
import { Ribbon } from "./ribbon";

/**
 * The hero: one plain promise, then the product itself to try (§14, owner
 * feedback 22 December 2026: "the users' interactivity and experience leads
 * the appreciation of the true product"). No diagram to decode; press send and
 * watch what happens. Around it the mail is already in the air (hero-planes.tsx).
 */
export function HomeHero() {
  return (
    // Full-bleed and pulled up under the nav, so the hero's light runs to the
    // very top of the screen and the translucent bar floats over it: one
    // continuous top, no strip, no boxed panel, no edge.
    <section className="relative isolate -mx-3 -mt-16 overflow-x-clip px-3 pb-16 pt-28 sm:-mx-5 sm:px-5 sm:pt-36 md:pb-24">
      {/* Depth: light drifting by itself, and a soft dotted field. */}
      <Aurora colors={["var(--brass)", "14 90% 64%", "262 70% 66%"]} alpha={0.26} size="80%" className="[mask-image:linear-gradient(black_55%,transparent)]" />
      <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_50%_at_50%_25%,black,transparent)]" />
      <ScrollFx mode="exit" className="relative">
        <PhoneSky />

      <div className="hero-lift container relative py-4 text-center lg:py-10">
        <h1 className="display-xl mx-auto max-w-[18ch] text-balance">
          Send your business&apos;s email. {/* The italic line is whole on every phone: one line, never balanced
              into two, and on the narrowest phones a touch smaller so it fits. */}
          <em className="block whitespace-nowrap [font-size:min(1em,calc((100vw-4rem)/8.4))]">See what happens next.</em>
        </h1>
        <p className="lead mx-auto mt-6 max-w-xl text-balance text-ink-muted">
          Receipts, resets, newsletters and the replies they bring, in one record you keep. Send through our
          setup or your own provider.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <CtaButton label="Start free" size="lg" arrow />
          <Link href="/pricing" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
            See pricing
          </Link>
        </div>
      </div>
      </ScrollFx>

      <Ribbon />

      <div className="mt-8 px-0 sm:px-2 md:mt-10">
        <TrySend />
      </div>
    </section>
  );
}
