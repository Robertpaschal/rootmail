import type { CSSProperties } from "react";
import Link from "next/link";
import { ReceiptText, CornerDownLeft, ShieldCheck, Megaphone } from "lucide-react";
import { Aurora, ScrollFx } from "@rootmail/design";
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
    // Full-bleed and pulled up under the nav, so the hero's light runs to the
    // very top of the screen and the translucent bar floats over it: one
    // continuous top, no strip, no boxed panel, no edge.
    <section className="relative isolate -mx-3 -mt-16 overflow-x-clip px-3 pb-16 pt-28 sm:-mx-5 sm:px-5 sm:pt-36 md:pb-24">
      {/* Depth: light drifting by itself, and a soft dotted field. */}
      <Aurora colors={["var(--brass)", "14 90% 64%", "262 70% 66%"]} alpha={0.26} size="80%" className="[mask-image:linear-gradient(black_55%,transparent)]" />
      <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_50%_at_50%_25%,black,transparent)]" />
      <ScrollFx mode="exit" className="relative">
        <FloatingTiles />
        <PhoneTiles />

      <div className="hero-lift container relative py-4 text-center lg:py-10">
        <h1 className="display-xl mx-auto max-w-[21ch] text-balance">
          Send email for every customer. {/* The italic line is whole on every phone: one line, never balanced
              into two, and on the narrowest phones a touch smaller so it fits. */}
          <em className="block whitespace-nowrap [font-size:min(1em,calc((100vw-4rem)/9.2))]">See what happens to each.</em>
        </h1>
        <p className="lead mx-auto mt-6 max-w-xl text-ink-muted">
          For software that emails on behalf of its customers. Keep your own Amazon account, and give each
          customer their own domain, their own results and their own pause.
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

/**
 * Phones get their own four tiles, smaller and tucked into the corners around
 * the headline, so the first screen has depth on a phone too. Each one rises
 * at its own speed as the reader scrolls away from the top (the parent's
 * `--p`), which is what makes the screen feel layered rather than flat. None
 * may touch the buttons: the megaphone sits below them, clear of Start free.
 */
const PHONE_TILES = [
  // The top two sit in the air above the headline, under the nav: on a phone
  // the headline's first line can run to the screen's edges (600px wide puts
  // "Send email for every customer." on one line), so beside it they covered it.
  { Icon: ReceiptText, cls: "left-[3%] top-[-3rem] -rotate-12 bg-brass text-brass-ink", dy: "-9rem" },
  { Icon: CornerDownLeft, cls: "right-[4%] top-[-2.75rem] rotate-12 bg-foreground text-background", dy: "-13rem" },
  { Icon: Megaphone, cls: "left-[7%] bottom-[-4.25rem] rotate-6 bg-card text-foreground", dy: "-3rem" },
  // The shield sits below the buttons, across from the megaphone: beside the
  // paragraph it covered its last word wherever the lines broke near the edge.
  { Icon: ShieldCheck, cls: "right-[9%] bottom-[-2.5rem] -rotate-6 bg-[hsl(262_88%_88%)] text-[hsl(262_40%_24%)]", dy: "-7rem" },
];

function PhoneTiles() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 lg:hidden">
      {PHONE_TILES.map(({ Icon, cls, dy }, i) => (
        <div key={i} data-hero-tile className={`sfx-drift absolute ${cls.split(" ").filter((c) => /^(left|right|top|bottom)-/.test(c)).join(" ")}`} style={{ "--dy": dy } as CSSProperties}>
          <div
            className={`grid size-12 place-items-center rounded-2xl opacity-90 shadow-e2 ring-1 ring-ink/5 ${cls.split(" ").filter((c) => !/^(left|right|top|bottom)-/.test(c)).join(" ")}`}
          >
            <Icon className="size-5" strokeWidth={1.7} />
          </div>
        </div>
      ))}
    </div>
  );
}
