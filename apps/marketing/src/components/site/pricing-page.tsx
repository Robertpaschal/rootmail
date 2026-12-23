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
import { Aurora } from "@rootmail/design";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PublicPricing } from "@/lib/pricing";
import { Reveal } from "./motion";
import { BetaCapLine } from "./beta-cap";
import { CtaButton } from "./cta-button";
import { BlocksCalculator, ContactPricer } from "./pricing-calculators";
import { FaqAccordion } from "./faq-accordion";
import { FaqSplit } from "./faq-split";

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
 * ROUND 12 (23 Dec): the owner asked for this page at the homepage's level,
 * every section. So each section now takes a colour the way the homepage's
 * do (a brass-and-sage opening, the sky meters the homepage teaser uses, a
 * blush free tier drawn as a $0 bill, the ink band for client sending, the
 * sage FAQ, the brass close), no section draws a rule, and the add-ons stop
 * being eleven identical cards: they come in three families, each laid out
 * for what it is (a price list, three feature tiles, a 2x2 of packs).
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

/* ═══ P1 · the claim, under moving light ═══════════════════════════════════ */
export function PricingClaim() {
  return (
    <section className="relative isolate -mx-3 -mt-16 overflow-x-clip px-3 pb-12 pt-28 sm:-mx-5 sm:px-5 sm:pt-36 md:pb-20">
      <Aurora colors={["var(--brass)", "150 40% 60%", "14 90% 70%"]} alpha={0.2} size="70%" />
      <div aria-hidden className="bg-dots pointer-events-none absolute inset-0 -z-10 [mask-image:radial-gradient(70%_70%_at_50%_30%,black,transparent)]" />
      <div className="container text-center">
        <Reveal className="mx-auto max-w-3xl">
          <h1 className="display-xl text-balance">
            You pay for volume, <em>never for features.</em>
          </h1>
          <p className="lead mx-auto mt-6 max-w-xl text-ink-muted">
            Drag the numbers to your size. The figure you see is the figure checkout bills.
          </p>
          <ul className="mt-8 flex flex-wrap justify-center gap-2 text-sm">
            {["Free to start", "No card", "Either meter can be $0"].map((t) => (
              <li key={t} className="inline-flex items-center gap-1.5 rounded-full bg-card px-3.5 py-1.5 shadow-e1">
                <Check className="h-3.5 w-3.5 text-brass-text" aria-hidden />
                {t}
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}

/* ═══ P2 · two equal columns, on the homepage's pricing sky ════════════════ */
export function PricingMeters({ pricing }: { pricing: PublicPricing }) {
  return (
    <section id="pricing" className="slab ground-linen ground-sky settle relative isolate rounded-[2.5rem] md:rounded-[3.5rem]">
      <div className="container py-14 md:py-20">
        <Reveal inView className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <h2 className="display-l text-balance">Size it <em>yourself.</em></h2>
          {/* What can be sent TODAY, before a calculator runs to millions. The
              number comes from the API, which reads the same env the cap is
              enforced from, so the page cannot drift from the gate. */}
          {pricing.beta?.active ? (
            <div className="max-w-md rounded-2xl bg-card px-4 py-3 shadow-e1">
              <span className="mb-1 inline-flex rounded-full bg-brass-tint px-2 py-0.5 text-[12px] font-semibold uppercase tracking-wide text-brass-text">
                Beta
              </span>
              <BetaCapLine beta={pricing.beta} className="text-sm leading-relaxed" />
            </div>
          ) : (
            <p className="text-sm text-ink-muted" data-fact>Live prices, sales included</p>
          )}
        </Reveal>

        <Reveal inView delay={0.05} className="mt-10">
          <div className="rounded-[2rem] bg-well p-3 shadow-well sm:p-4">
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

/* ═══ P3 · the free tier, drawn as the bill it produces ═════════════════════
   Three promise cards said "free" three times. A bill that reads $0 says it
   once and shows it: what you get on each meter, the total, and that there is
   no card behind it. The two promises that are not on a bill sit beside it as
   plain sentences. */
export function PricingFloor({ pricing }: { pricing: PublicPricing }) {
  const tx = pricing.wings.transactional;
  const mk = pricing.wings.marketing;
  return (
    <section className="slab ground-linen ground-blush settle relative isolate mt-3 rounded-[2.5rem] md:rounded-[3.5rem]">
      <div className="container grid items-center gap-10 py-14 md:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)] lg:gap-16">
        <Reveal inView>
          <h2 className="display-l max-w-[14ch] text-balance">The free tier <em>stays free.</em></h2>
          <ul className="mt-8 space-y-5">
            {[
              { icon: InfinityIcon, title: "No end date.", text: "It is not a trial. Stay on it for as long as it fits." },
              { icon: PauseCircle, title: "It pauses, it never charges.", text: "Go past the free amount and sending waits until you pick a plan." },
              { icon: CreditCard, title: "Billing starts when you say.", text: "Signing up takes no card, so there is nothing to bill." },
            ].map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-card text-brass-text shadow-e1">
                  <Icon className="size-5" aria-hidden />
                </span>
                <p className="max-w-md pt-1 text-[1.0625rem] leading-relaxed text-ink-muted">
                  <span className="font-semibold text-foreground">{title}</span> {text}
                </p>
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal inView delay={0.08}>
          <div className="mx-auto w-full max-w-md rotate-[1.5deg] rounded-[1.75rem] bg-card p-6 shadow-e3 transition-transform duration-narrative ease-narrative hover:rotate-0 sm:p-7">
            <div className="flex items-baseline justify-between">
              <p className="font-semibold">Your bill</p>
              <p className="font-mono text-[12.5px] text-ink-muted" data-fact>per month</p>
            </div>
            <dl className="mt-6 space-y-2">
              {[
                { k: "Transactional", v: `${num(tx.free_sends)} sends` },
                { k: "Marketing", v: `${num(mk.free_contacts)} contacts` },
                { k: "Client domains, proof, replies", v: "included" },
              ].map((r) => (
                <div key={r.k} className="flex items-baseline justify-between gap-4 rounded-xl bg-muted/60 px-4 py-3">
                  <dt className="text-sm">{r.k}</dt>
                  <dd className="text-right font-mono text-[13px] text-ink-muted" data-fact>{r.v} · $0</dd>
                </div>
              ))}
            </dl>
            <div className="mt-6 flex items-end justify-between">
              <p className="text-sm text-ink-muted">Total</p>
              <p className="display-num text-6xl font-semibold leading-none" data-fact>$0</p>
            </div>
            <p className="mt-4 rounded-full bg-brass-tint px-3 py-1.5 text-center text-[13px] font-medium text-brass-text">
              No card on file
            </p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ═══ P4 · the ink band: what each client gets ═════════════════════════════
   The old table said "included" seven times in a column with a rule under
   every row. It says it once now, as the section's badge, and each capability
   is a row on its own ground with where it lives in the data model beside it. */
export function PricingIncluded() {
  return (
    <section className="slab settle ground-ink lit-edge relative isolate mt-3 rounded-[2.5rem] md:rounded-[3.5rem]">
      <div className="container grid gap-10 py-14 md:py-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <Reveal inView className="lg:sticky lg:top-24 lg:self-start">
          <span className="inline-flex rounded-full bg-brass px-3 py-1 text-[13px] font-semibold text-brass-ink">
            Included on every plan, Free too
          </span>
          <h2 className="display-l mt-5 text-balance">Sending for your clients comes with every plan.</h2>
          <p className="mt-5 max-w-md text-[1.0625rem] leading-relaxed text-ink-muted">
            Mailgun gates subaccounts behind its Scale plan, from $90 a month. Ours are part of the data model, so the
            free plan has them.
          </p>
          <p className="mt-2 font-mono text-[12.5px] text-ink-muted" data-fact>
            competitor gate · Mailgun published pricing
          </p>
        </Reveal>

        <Reveal inView delay={0.05}>
          <ul className="space-y-2">
            {included.map((r, i) => (
              <li
                key={r.what}
                className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 rounded-2xl bg-card px-5 py-4 shadow-e1"
                style={{ marginLeft: `${(i % 3) * 0.75}rem` }}
              >
                <span className="text-[1.0625rem] font-medium">{r.what}</span>
                <span className="font-mono text-[12.5px] text-ink-muted" data-fact>{r.where}</span>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}

/* ═══ P5 · add-ons in three families ═══════════════════════════════════════
   Eleven identical cards read as a catalogue nobody scans. Grouped by what
   they are for, each family gets the shape its content wants: the team
   add-ons are a short price list, the sending add-ons are three tiles big
   enough for their reasons, and the packs are a tight 2x2. */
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
const TEAM = ["extra_seat", "workspace_pack", "custom_roles", "sso_scim"];
const SENDING = ["dedicated_ip", "subtenant_pack", "data_residency"];

type Addon = PublicPricing["addons"][number];
const firstSentence = (t: string) => (t.split(/(?<=\.)\s/)[0] ?? t).trim();

function Price({ a, big }: { a: Addon; big?: boolean }) {
  const onSale = a.sale_price != null;
  return (
    <span className="flex items-baseline gap-1.5 whitespace-nowrap">
      <span className={cn("display-num font-semibold leading-none", big ? "text-4xl" : "text-xl")} data-fact>
        ${onSale ? a.sale_price : a.unit_amount}
      </span>
      {onSale ? <span className="font-mono text-[12.5px] text-ink-muted line-through">${a.unit_amount}</span> : null}
      <span className="text-[12.5px] text-ink-muted" data-fact>/mo</span>
    </span>
  );
}

export function PricingAddons({ pricing }: { pricing: PublicPricing }) {
  const { addons } = pricing;
  const team = addons.filter((a) => TEAM.includes(a.id));
  const sending = addons.filter((a) => SENDING.includes(a.id));
  const packs = addons.filter((a) => !TEAM.includes(a.id) && !SENDING.includes(a.id));
  return (
    <section className="relative isolate mt-3 py-16 md:py-24">
      <div className="container max-w-6xl">
        <Reveal inView className="mx-auto max-w-2xl text-center">
          <h2 className="display-l text-balance">
            Add what you need, <em>one at a time.</em>
          </h2>
          <p className="lead mt-4 text-ink-muted" data-fact>
            Works on any plan, free included. Each one adds its own line to your bill.
          </p>
        </Reveal>

        {sending.length ? (
          <Reveal inView delay={0.05} className="mt-12">
            <h3 className="mb-4 text-[13px] font-medium text-ink-muted">For how you send</h3>
            <div className="grid gap-3 md:grid-cols-3">
              {sending.map((a, i) => {
                const Icon = ADDON_ICONS[a.id] ?? Plus;
                return (
                  <div
                    key={a.id}
                    className={cn(
                      "lift flex flex-col rounded-[1.75rem] p-6 shadow-e1",
                      i === 0 ? "slab ground-ink" : "bg-card",
                    )}
                  >
                    <span className="grid size-12 place-items-center rounded-2xl bg-brass text-brass-ink shadow-e1">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <p className="mt-6 text-lg font-semibold tracking-heading">{a.name}</p>
                    <p className="mt-2 flex-1 text-[0.9375rem] leading-relaxed text-ink-muted">{a.description}</p>
                    <div className="mt-6 flex items-end justify-between gap-3">
                      <Price a={a} big />
                      <span className="text-right text-[12.5px] text-ink-muted" data-fact>per {a.unit}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </Reveal>
        ) : null}

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          {team.length ? (
            <Reveal inView delay={0.08}>
              <h3 className="mb-4 text-[13px] font-medium text-ink-muted">For your team</h3>
              <ul className="rounded-[1.75rem] bg-card p-2 shadow-e1">
                {team.map((a) => {
                  const Icon = ADDON_ICONS[a.id] ?? Plus;
                  return (
                    <li key={a.id} className="flex items-start gap-4 rounded-2xl px-4 py-3.5 transition-colors duration-interaction hover:bg-muted/60">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brass-tint text-brass-text">
                        <Icon className="size-[1.125rem]" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                          <span className="font-medium">{a.name}</span>
                          <Price a={a} />
                        </span>
                        <span className="mt-0.5 block text-sm leading-snug text-ink-muted">{firstSentence(a.description)}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Reveal>
          ) : null}

          {packs.length ? (
            <Reveal inView delay={0.1}>
              <h3 className="mb-4 text-[13px] font-medium text-ink-muted">More room, on demand</h3>
              <div className="grid gap-3 rounded-[1.75rem] bg-well p-3 shadow-well sm:grid-cols-2">
                {packs.map((a) => {
                  const Icon = ADDON_ICONS[a.id] ?? Plus;
                  return (
                    <div key={a.id} className="lift flex flex-col rounded-2xl bg-card p-4 shadow-e1">
                      <div className="flex items-center justify-between gap-3">
                        <Icon className="size-5 text-brass-text" aria-hidden />
                        <Price a={a} />
                      </div>
                      <p className="mt-4 font-medium">{a.name}</p>
                      <p className="mt-1 text-sm leading-snug text-ink-muted">{firstSentence(a.description)}</p>
                    </div>
                  );
                })}
              </div>
            </Reveal>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/* ═══ P6 · the edges of the bill, in the homepage's FAQ ════════════════════
   Same control and same sage light as the homepage questions, so the two
   pages answer worries the same way. */
export function PricingEdges() {
  const faqs = edges.map((e) => ({ q: e.q, a: e.a }));
  return (
    <section className="cv-auto relative isolate mt-3 overflow-clip rounded-[2.5rem] md:rounded-[3.5rem]">
      <Aurora colors={["150 40% 60%", "var(--brass)", "150 30% 50%"]} alpha={0.16} size="70%" />
      <div className="container py-14 md:py-24">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <h2 className="display-l text-balance">The edges <em>of the bill.</em></h2>
        </div>
        <FaqSplit faqs={faqs} />
        <div className="lg:hidden">
          <FaqAccordion faqs={faqs} />
        </div>
        <p className="mt-10 text-center text-[1.0625rem] text-ink-muted">
          Sending millions a month?{" "}
          <Link href="/contact?topic=sales" className="font-medium text-foreground underline decoration-brass underline-offset-4">
            Talk to us about committed volume
          </Link>
          .
        </p>
      </div>
    </section>
  );
}

/* ═══ P7 · the close, on the brass sheet the homepage ends on ══════════════ */
export function PricingClose() {
  return (
    <section className="cv-auto slab ground-brass relative isolate mt-3 overflow-clip rounded-[2.5rem] md:rounded-[3.5rem]">
      <Aurora colors={["14 90% 62%", "44 100% 60%", "330 70% 70%"]} alpha={0.4} size="75%" />
      <div className="container relative z-10 flex flex-col items-center gap-6 py-16 text-center md:py-24">
        <h2 className="display-l max-w-2xl text-balance">Start free. <em>Both meters.</em></h2>
        <p className="lead text-ink-muted">Self-serve from the first send. Talk to us when you want committed volume.</p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <CtaButton label="Start free" size="lg" arrow />
          <Link href="/contact?topic=sales" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "bg-card/70")}>
            Talk about committed volume
          </Link>
        </div>
      </div>
    </section>
  );
}
