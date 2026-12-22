import Link from "next/link";
import {
  ArrowRight,
  Bot,
  FileCheck2,
  Inbox,
  Megaphone,
  MousePointerClick,
  Receipt,
  Webhook,
} from "lucide-react";
import { getPublicPricing } from "@/lib/pricing";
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
  const tx = pricing.wings.transactional;
  const mk = pricing.wings.marketing;
  const firstBlock = tx.brackets[0];
  // The cheapest PAID tier: the catalog can list the free tier first, at $0.
  const firstTier = [...mk.tiers]
    .filter((t) => (t.per_thousand_cents ?? 0) > 0)
    .sort((a, b) => a.rank - b.rank)[0];
  const perThousand = firstTier?.per_thousand_cents != null ? firstTier.per_thousand_cents / 100 : null;

  return (
    <section id="pricing" className="container py-16 md:py-24 cv-auto">
      <div className="mx-auto max-w-2xl text-center">
        <h2 className="display-l text-balance">
          Free to start. <em>You pay for volume, not features.</em>
        </h2>
        <p className="lead mt-5 text-ink-muted">
          One account. Use either meter, or both. A meter you don&apos;t use costs nothing.
        </p>
      </div>

      <div className="mx-auto mt-12 grid max-w-4xl gap-4 md:grid-cols-2">
        <div className="lift group relative overflow-hidden rounded-3xl bg-card p-7 shadow-e2 md:p-8">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-brass-tint text-brass-text">
              <Receipt className="h-5 w-5" aria-hidden />
            </span>
            <p className="font-medium">Receipts, resets and alerts</p>
          </div>
          <p className="mt-8 display-num text-6xl leading-none tracking-tight" data-fact>
            {n(tx.free_sends)}
          </p>
          <p className="mt-2 text-ink-muted">emails a month, free</p>
          {firstBlock && firstBlock.per_block > 0 ? (
            <p className="mt-6 border-t border-rule pt-4 text-sm text-ink-muted">
              Then <span className="font-medium text-foreground" data-fact>${firstBlock.per_block}</span> for each{" "}
              {n(tx.block_size)} more.
            </p>
          ) : null}
        </div>

        <div className="lift group relative overflow-hidden rounded-3xl bg-plum p-7 text-[hsl(40_33%_96%)] shadow-e2 md:p-8">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-brass/25 blur-3xl"
          />
          <div className="relative flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-2xl bg-white/10 text-brass">
              <Megaphone className="h-5 w-5" aria-hidden />
            </span>
            <p className="font-medium">Newsletters and campaigns</p>
          </div>
          <p className="relative mt-8 display-num text-6xl leading-none tracking-tight" data-fact>
            {n(mk.free_contacts)}
          </p>
          <p className="relative mt-2 text-white/70">contacts, free</p>
          {perThousand != null ? (
            <p className="relative mt-6 border-t border-white/15 pt-4 text-sm text-white/70">
              Then from <span className="font-medium text-white" data-fact>${perThousand}</span> a month for
              each 1,000 contacts.
            </p>
          ) : null}
        </div>
      </div>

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

      {pricing.beta?.active ? (
        <p className="mx-auto mt-6 max-w-xl text-center text-sm text-ink-muted">
          During the closed beta every account can send up to{" "}
          <span className="font-mono text-foreground" data-fact>
            {pricing.beta.daily_send_cap}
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
    </section>
  );
}
