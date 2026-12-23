import Link from "next/link";
import {
  ArrowRight,
  Bot,
  FileCheck2,
  Inbox,
  MousePointerClick,
  Webhook,
} from "lucide-react";
import { getPublicPricing } from "@/lib/pricing";
import { betaSendCap } from "@/lib/beta-cap";
import { PriceDial } from "./price-dial";
import { CtaButton } from "../cta-button";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The homepage's pricing, said in two numbers instead of two calculators.
 *
 * The full calculators live on /pricing. On the homepage they cost a reader
 * 400 words and a phone about half a second of main-thread work to hydrate,
 * to say something two cards can say: you start free, you pay for volume on
 * the meter you use, and features are never the thing you pay for.
 *
 * Every number is read from the live public catalog (with the same offline
 * fallback /pricing uses), so this section cannot disagree with checkout.
 */
const INCLUDED = [
  { icon: MousePointerClick, label: "drag-and-drop editor" },
  { icon: Inbox, label: "one inbox for replies" },
  { icon: Bot, label: "AI assistant" },
  { icon: FileCheck2, label: "sealed records" },
  { icon: Webhook, label: "API and webhooks" },
];

const n = (v: number) => v.toLocaleString("en-US");

export async function PriceTeaser() {
  const pricing = await getPublicPricing();
  const cap = betaSendCap(pricing.beta);
  const tx = pricing.wings.transactional;
  const mk = pricing.wings.marketing;
  return (
    <section id="pricing" className="cv-auto slab ground-linen ground-sky relative isolate mt-3 rounded-[2.5rem] md:rounded-[3.5rem]">
      <div className="container py-16 md:py-24">
      <div className="mx-auto max-w-2xl text-center">
        <h2 className="display-l text-balance">
          Free to start. <em>You pay for volume, not features.</em>
        </h2>
        <p className="lead mt-5 text-ink-muted">
          Slide to your size. {n(tx.free_sends)} emails a month and {n(mk.free_contacts)} contacts are free, and a meter
          you don&apos;t use costs nothing.
        </p>
      </div>

      <PriceDial tx={tx} mk={mk} />

      <ul className="mx-auto mt-6 flex max-w-4xl flex-wrap justify-center gap-2" aria-label="Included on every plan">
        {INCLUDED.map(({ icon: Icon, label }) => (
          <li
            key={label}
            className="inline-flex items-center gap-2 rounded-full border border-rule bg-card px-3.5 py-1.5 text-sm"
          >
            <Icon className="h-4 w-4 text-brass-text" aria-hidden />
            {label}
          </li>
        ))}
        <li className="inline-flex items-center px-1 py-1.5 text-sm text-ink-muted">on every plan, the free one too</li>
      </ul>

      {cap ? (
        <p className="mx-auto mt-6 max-w-xl text-center text-sm text-ink-muted">
          {cap.open ? "During the beta a new account can send up to" : "During the closed beta every account can send up to"}{" "}
          <span className="font-mono text-foreground" data-fact>
            {cap.cap}
          </span>{" "}
          emails a day.
        </p>
      ) : null}

      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <CtaButton label="Start free" size="lg" arrow />
        <Link href="/pricing" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "gap-2")}>
          Work out your price <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
      </div>
    </section>
  );
}
