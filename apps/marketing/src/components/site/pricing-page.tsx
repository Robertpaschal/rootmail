import Link from "next/link";
import {
  Building2,
  Check,
  CreditCard,
  FileCheck2,
  Globe2,
  Infinity as InfinityIcon,
  KeyRound,
  LayoutGrid,
  ListPlus,
  PauseCircle,
  Plus,
  Server,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PublicPricing } from "@/lib/pricing";
import { betaSendCap } from "@/lib/beta-cap";
import { Reveal } from "./motion";
import { CtaButton } from "./cta-button";
import { BlocksCalculator, ContactPricer } from "./pricing-calculators";

/**
 * `/pricing` — the page's OWN sections, seven questions in seven shapes.
 *
 * WHAT THIS REPLACES. The page used to be `<PricingArgument/>` + `<Pricing/>` +
 * `<Cta/>` — one page-specific block bolted onto homepage positions 7 and 9. A
 * reader arriving from the nav met the same slab, the same two-up calculator
 * card, the same dark close they had already scrolled past, and the page's own
 * argument was three ruled rows at the top that nobody reaches for before they
 * have seen a number.
 *
 * The homepage keeps `<Pricing addons={false}/>` untouched. This file borrows
 * only the two calculators, because they are the artifacts and they are real:
 * they run the same block and per-contact maths the product bills on, against
 * the live catalog.
 *
 * SEVEN QUESTIONS, SEVEN SHAPES — and each shape is an argument about its own
 * content, not a different colour of the same box:
 *
 *  P1  what am I paying for?     bare page ground, type-led, no panel at all
 *  P2  what does it cost?        one slab, TWO EQUAL COLUMNS — the wings are
 *                                independent and neither is the real product
 *  P3  what if I go over?        a narrow slab, one display line, no lead
 *  P4  what is behind a plan?    inverted slab, a real TABLE whose middle
 *                                column says "included" seven times
 *  P5  what can I add?           a mono head row over a catalogue grid
 *  P6  what am I still worried?  sticky rail left, ruled answers right
 *  P7  what do I do now?         back on the bare ground, bookending P1
 *
 * P1 and P7 are the only two on the page ground rather than on a slab, so the
 * page opens and closes by not looking like a document.
 */

const num = (n: number) => n.toLocaleString();

/* ─── P4 ────────────────────────────────────────────────────────────────────
   Every row is a capability a competitor files under a tier. The middle column
   is the argument: it says the same word seven times, which is a thing a table
   can do and a paragraph cannot. It is set in ink, not in `--witnessed`: the
   three signal colours mean what happened to a MESSAGE and a plan is not a
   message (`00-PHILOSOPHY.md` §10.2). The repetition is doing the work. The right column is where it lives in the
   data model, because "part of the model" is the actual reason it is not a
   tier — a claim is cheaper to make than a column name. */
const included: { what: string; plan: string; where: string }[] = [
  { what: "A sending domain per client", plan: "included", where: "domains · dkim_keys · per client" },
  { what: "Their own suppression list", plan: "included", where: "suppressions · scope: client" },
  { what: "Their own reputation score", plan: "included", where: "tenant_scores · 7d trailing" },
  { what: "An append-only audit trail", plan: "included", where: "audit_entries · never updated" },
  { what: "A signed proof bundle", plan: "included", where: "ed25519 · pins a content hash" },
  { what: "Replies, threaded, both wings", plan: "included", where: "threads · one inbox" },
  { what: "The API, the SDK, the CLI", plan: "included", where: "same routes as the dashboard" },
];

/* ─── P6 ────────────────────────────────────────────────────────────────────
   The three things anybody actually worries about at the edges of a price
   list. Answers are capped at 35 words; the mono line under each carries the
   number, the route or the threshold, which is what makes it a fact and not a
   shorter sentence. */
const edges = [
  {
    q: "Can a bill surprise me?",
    a: "No. Free tiers pause at the cap instead of charging you, and a paid wing bills overage at a rate you saw first.",
    fact: "free · pauses at cap · never auto-charges",
  },
  {
    q: "What if I only need one half?",
    a: "Then pay for one half. The wings bill independently, and being free on one side does not touch the other.",
    fact: "two bills · either one can be $0",
  },
  {
    q: "What happens to a price I already have?",
    a: "It holds. Buying more of an add-on never re-bills what you already have.",
    fact: "yearly · 2 months free · plans + add-ons",
  },
];

/* ═══ P1 · the claim, on the bare page ground ══════════════════════════════ */
export function PricingClaim() {
  return (
    <section className="relative isolate overflow-hidden">
      <div aria-hidden className="bg-dots pointer-events-none absolute inset-0 -z-10 [mask-image:radial-gradient(70%_70%_at_50%_30%,black,transparent)]" />
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 -z-10 h-72 w-[42rem] -translate-x-1/2 rounded-full bg-brass/20 blur-3xl" />
      <div className="container py-14 text-center md:py-24">
        <Reveal className="mx-auto max-w-3xl">
          <h1 className="display-xl text-balance">
            You pay for volume, <em>never for features.</em>
          </h1>
          <p className="lead mx-auto mt-6 max-w-xl text-ink-muted">
            Drag the numbers to your size. The figure you see is the figure checkout bills.
          </p>
          <ul className="mt-7 flex flex-wrap justify-center gap-2 text-sm">
            {["Free to start", "No card", "Either meter can be $0"].map((t) => (
              <li key={t} className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-card px-3 py-1">
                <Check className="h-3.5 w-3.5 text-witnessed" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}

/* ═══ P2 · two equal columns ═══════════════════════════════════════════════ */
export function PricingMeters({ pricing }: { pricing: PublicPricing }) {
  const cap = betaSendCap(pricing.beta);
  return (
    <section id="pricing" className="slab settle lit lit-edge">
      <div className="container py-14 md:py-20">
        <Reveal inView className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3">
          <h2 className="display-m text-balance">Size it <em>yourself.</em></h2>
          <p className="text-sm text-ink-muted" data-fact>
            Live prices, sales included
          </p>
        </Reveal>

        {/* What can be sent TODAY, before a calculator runs to millions. The
            number comes from the API, which reads the same env the cap is
            enforced from, so the page cannot drift from the gate. */}
        {cap ? (
          <div className="mt-8 max-w-3xl border-l-2 border-acted pl-4">
            <p className="text-sm font-medium">
              {cap.open ? "rootmail is in beta. A new account can send" : "rootmail is in closed beta. Every account is capped at"}{" "}
              <span className="font-mono" data-fact>
                {cap.cap}
              </span>{" "}
              {cap.open ? "emails a day for now" : "sends a day for now"}
            </p>
          </div>
        ) : null}

        {/* Same tray as the homepage — the meters are `bg-card` and a `.slab`
            is painted `hsl(var(--card))`, so without something to be lifted out
            of they measure 1.00 contrast against their own section. */}
        <Reveal inView delay={0.05} className="mt-10">
          <div className="rounded-2xl bg-well p-3 shadow-well sm:p-4">
            <div className="grid items-stretch gap-3 sm:gap-4 lg:grid-cols-2">
              <BlocksCalculator tx={pricing.wings.transactional} />
              <ContactPricer mk={pricing.wings.marketing} />
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ═══ P3 · a narrow slab, one line, no lead ════════════════════════════════
   The only section on the page that is visibly less wide than its neighbours.
   The claim is one sentence long and exact, so the section is too — and it is
   the one thing the calculators above cannot say about themselves, because a
   calculator that reads $0 looks like a countdown to somebody who has been
   burned by a trial. */
export function PricingFloor({ pricing }: { pricing: PublicPricing }) {
  const tx = pricing.wings.transactional;
  const mk = pricing.wings.marketing;
  const promises = [
    { icon: InfinityIcon, title: "Free for good", text: `${num(tx.free_sends)} emails a month and ${num(mk.free_contacts)} contacts stay free for as long as you like.` },
    { icon: PauseCircle, title: "Pauses at the limit", text: "Go past the free amount and sending waits until you pick a plan." },
    { icon: CreditCard, title: "Billing starts when you say", text: "You pay only once you choose a plan, and signing up takes no card." },
  ];
  return (
    <section className="slab settle">
      <div className="container py-14 md:py-20">
        <Reveal inView className="mx-auto max-w-2xl text-center">
          <h2 className="display-l text-balance">The free tier <em>stays free.</em></h2>
        </Reveal>
        <div className="mx-auto mt-10 grid max-w-5xl gap-4 md:grid-cols-3">
          {promises.map(({ icon: Icon, title, text }, i) => (
            <Reveal key={title} inView delay={0.05 * i}>
              <div className="lift h-full rounded-3xl bg-card p-6 shadow-e1">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-brass-tint text-brass-text">
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <h3 className="mt-5 font-semibold">{title}</h3>
                <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-ink-muted">{text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ═══ P4 · inverted slab, a real table ═════════════════════════════════════ */
export function PricingIncluded() {
  return (
    <section className="slab settle ground-ink lit-edge">
      <div className="container py-14 md:py-20">
        <Reveal inView className="max-w-2xl">
          <h2 className="display-m text-balance">
            Sending for your clients comes with every plan.
          </h2>
        </Reveal>

        <Reveal inView delay={0.05} className="mt-10 overflow-x-auto">
          <table className="w-full min-w-[38rem] border-collapse text-left">
            <thead>
              <tr className="border-y border-rule font-mono text-[12.5px] uppercase tracking-wide text-ink-muted">
                <th className="py-2.5 pr-6 font-normal">what each client gets</th>
                <th className="py-2.5 pr-6 font-normal">plan required</th>
                <th className="py-2.5 font-normal">where it lives</th>
              </tr>
            </thead>
            <tbody className="ruled">
              {included.map((r) => (
                <tr key={r.what} className="border-t border-rule align-baseline">
                  <td className="py-3 pr-6 text-[0.9375rem]">{r.what}</td>
                  <td className="py-3 pr-6 font-mono text-[12.5px] text-foreground" data-fact>
                    {r.plan}
                  </td>
                  <td className="py-3 font-mono text-[12.5px] text-ink-muted" data-fact>
                    {r.where}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Reveal>

        <Reveal inView delay={0.1}>
          <p className="mt-8 max-w-xl text-sm leading-relaxed text-ink-muted">
            Mailgun gates subaccounts behind its Scale plan, from $90 a month. Ours are part of the
            data model, so the free plan has them.
          </p>
          <p className="mt-2 font-mono text-[12.5px] text-ink-muted" data-fact>
            competitor gate · Mailgun published pricing
          </p>
        </Reveal>
      </div>
    </section>
  );
}

/* ═══ P5 · a mono head row over a catalogue grid ═══════════════════════════
   No display heading — five sections have made the argument and this one is a
   price list. An add-on is a thing a reader can buy on its own, which is the
   test from `01-REFERENCES.md §A.9` for when a grid is the honest shape, and
   it is the only grid on the page.

   TWO columns, not three. Measured: at three across, this section carried 311
   words in 822px — 378 words per 1,000px against a reference band of 108–176,
   which is a wall of text with hairlines in it. The price is the thing a
   reader is here for, so it is set as a FIGURE in the display face at the foot
   of each cell rather than as another line of small mono. */
const ADDON_ICONS: Record<string, LucideIcon> = {
  extra_seat: UserPlus,
  workspace_pack: LayoutGrid,
  ai_credit_pack: Sparkles,
  subtenant_pack: Building2,
  dedicated_ip: Server,
  custom_roles: KeyRound,
  sso_scim: ShieldCheck,
  proof_exports: FileCheck2,
  contact_pack: Users,
  audience_pack: ListPlus,
  data_residency: Globe2,
};

export function PricingAddons({ pricing }: { pricing: PublicPricing }) {
  const { addons } = pricing;
  return (
    <section className="slab settle">
      <div className="container max-w-6xl py-16 md:py-24">
        <Reveal inView className="mx-auto max-w-2xl text-center">
          <h2 className="display-l text-balance">
            Add what you need, <em>one at a time.</em>
          </h2>
          <p className="lead mt-4 text-ink-muted" data-fact>
            Works on any plan, free included. Each one adds its own line to your bill.
          </p>
        </Reveal>

        <Reveal inView delay={0.05} className="mt-10">
          <div className="grid gap-3 rounded-[2rem] bg-well p-3 shadow-well sm:grid-cols-2 sm:p-4 lg:grid-cols-3">
            {addons.map((a) => {
              const onSale = a.sale_price != null;
              const price = `$${onSale ? a.sale_price : a.unit_amount}`;
              const Icon = ADDON_ICONS[a.id] ?? Plus;
              return (
                <div key={a.id} className="lift group flex h-full flex-col rounded-2xl bg-card p-5 shadow-e1">
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-brass-tint text-brass-text transition-transform duration-interaction group-hover:-rotate-6">
                      <Icon className="h-5 w-5" aria-hidden />
                    </span>
                    {onSale ? (
                      <span className="rounded-full bg-acted-tint px-2 py-0.5 font-mono text-[12px] text-acted" data-fact>
                        {a.sale_percent_off}% off
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-4 font-semibold">{a.name}</p>
                  <p className="mt-1.5 flex-1 text-sm leading-relaxed text-ink-muted">{a.description}</p>
                  <p className="mt-4 flex items-baseline gap-2 border-t border-rule pt-3">
                    <span className="display-num text-2xl font-semibold leading-none" data-fact>
                      {price}
                    </span>
                    {onSale ? (
                      <span className="font-mono text-[12.5px] text-ink-muted line-through">${a.unit_amount}</span>
                    ) : null}
                    <span className="text-[12.5px] text-ink-muted" data-fact>
                      a month per {a.unit}
                    </span>
                  </p>
                </div>
              );
            })}
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ═══ P6 · sticky rail left, ruled answers right ═══════════════════════════
   Three worries against one topic, so the topic holds still while they scroll
   past it. The rail is `lg:sticky` only — at one column a sticky heading is a
   heading that will not go away. */
export function PricingEdges() {
  return (
    <section className="slab settle">
      <div className="container py-16 md:py-24">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
          <div className="lg:sticky lg:top-24 lg:self-start">
            <h2 className="display-m text-balance">The edges of the bill.</h2>
            <p className="mt-4 font-mono text-[12.5px] text-ink-muted" data-fact>
              surprise bills · one half only · prices you hold
            </p>
          </div>

          <div className="ruled border-y border-rule">
            {edges.map((e, i) => (
              <Reveal key={e.q} inView delay={0.04 * i}>
                <div className="py-6">
                  <h3 className="display-s text-balance">{e.q}</h3>
                  <p className="mt-2 max-w-2xl text-[0.9375rem] leading-relaxed text-ink-muted">
                    {e.a}
                  </p>
                  <p className="mt-2.5 font-mono text-[12.5px] text-ink-muted" data-fact>
                    {e.fact}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ═══ P7 · back on the bare ground ═════════════════════════════════════════ */
export function PricingClose() {
  return (
    <section className="container flex flex-col items-center gap-6 py-16 text-center md:py-24">
      <h2 className="display-l max-w-2xl text-balance">Start free. <em>Both meters.</em></h2>
      <p className="text-ink-muted">Self-serve from the first send.</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <CtaButton label="Start free" size="lg" arrow />
        <Link
          href="/contact?topic=sales"
          className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
        >
          Talk about committed volume
        </Link>
      </div>
    </section>
  );
}
