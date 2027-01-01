import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight, Check, Mail, Network, Users } from "lucide-react";
import { Aurora } from "@rootmail/design";
import { MODEL, fmt, usd } from "@/lib/plan-model";
import { FaqAccordion } from "../faq-accordion";
import { BillBuilder } from "./bill-builder";

/**
 * THE PRICING PAGE TELLS ONE STORY: you pay for three things, and everything
 * else is already yours. Hero: the three things, each as its own tile. Then
 * the reader sizes them and watches the bill write itself. Then one Free and
 * Paid comparison, the four extras, and the life of a bill drawn as a line.
 * Every number comes from lib/plan-model.ts.
 */
/** The three things you pay for, as three tiles. Shared by the page's opening
 *  and its share card (app/share/pricing), so the card is the same drawing. */
export function PricingThings({ className = "", large = false }: { className?: string; large?: boolean }) {
  const things = [
    { icon: Mail, name: "Emails", free: `${fmt(MODEL.free.emailsPerMonth)} a month free`, then: `then ${fmt(MODEL.emails.blockSize)} for $${MODEL.emails.steps[0].price}`, tile: "44 96% 70%" },
    { icon: Users, name: "People", free: `${fmt(MODEL.free.people)} free`, then: `then from $${MODEL.people.steps[0].per1000} per 1,000`, tile: "262 88% 87%" },
    { icon: Network, name: "Clients", free: `${MODEL.free.clients} free, ${MODEL.paid.clientsIncluded} on Paid`, then: `then $1 each, never past $${MODEL.clients.cap}`, tile: "192 70% 82%" },
  ];
  return (
    <ol className={`price-things ${className}`}>
      {things.map((t, i) => (
        <li key={t.name} className={large ? "tile-tone price-thing !px-6" : "tile-tone price-thing"} style={{ "--tile": t.tile, "--i": i } as CSSProperties}>
          <span className="grid size-10 place-items-center rounded-2xl bg-white/70">
            <t.icon className="size-5" aria-hidden="true" />
          </span>
          <p className={large ? "mt-4 text-[2.6rem] font-semibold leading-none tracking-heading" : "mt-6 text-[1.6rem] font-semibold tracking-heading"}>{t.name}</p>
          <p className={large ? "mt-3 whitespace-nowrap text-[1.7rem] font-semibold leading-tight" : "mt-1 text-[15px] font-medium"}>{t.free}</p>
          <p className={large ? "mt-1.5 text-balance text-[1.35rem] font-medium leading-snug text-ink-muted" : "text-[14px] text-ink-muted"}>{t.then}</p>
        </li>
      ))}
    </ol>
  );
}

export function PricingHero() {
  return (
    <section className="relative isolate -mx-3 -mt-16 overflow-x-clip px-3 pb-10 pt-28 sm:-mx-5 sm:px-5 sm:pt-36 md:pb-16">
      <Aurora colors={["var(--brass)", "262 70% 66%", "192 70% 60%"]} alpha={0.2} size="70%" />
      <div aria-hidden className="bg-dots pointer-events-none absolute inset-0 -z-10 [mask-image:radial-gradient(70%_70%_at_50%_30%,black,transparent)]" />
      <div className="container">
        <h1 className="display-xl mx-auto max-w-[15ch] text-balance text-center">
          You pay for three things. <em>The rest is yours.</em>
        </h1>
        <p className="lead mx-auto mt-5 max-w-[40ch] text-center text-ink-muted">
          Every feature is on every plan, and Free never ends. What grows your bill is how much you send, who you market to and who you send for.
        </p>
        <PricingThings className="mt-10" />
        <p className="mx-auto mt-6 flex max-w-xl items-start justify-center gap-2 text-center text-[13.5px] text-ink-muted">
          <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brass" aria-hidden="true" />
          <span>
            Open beta: nobody pays yet. Today a new account sends up to {MODEL.beta.newAccountPerDay} emails a day of each kind, a beta tester up
            to {MODEL.beta.testerPerDay}.
          </span>
        </p>
      </div>
    </section>
  );
}

export function PricingBuilder() {
  return (
    <section id="size-it" className="slab ground-linen ground-sky relative isolate rounded-[2.5rem] md:rounded-[3.5rem]" aria-labelledby="size-title">
      <div className="container py-12 md:py-20">
        <h2 id="size-title" className="display-l max-w-[16ch] text-balance">
          Size it, <em>and watch the bill.</em>
        </h2>
        <p className="mt-3 max-w-[46ch] text-[15px] text-ink-muted">Move each one to your size. A line stays free until you pass its free amount.</p>
        <div className="mt-8">
          <BillBuilder />
        </div>
      </div>
    </section>
  );
}

type Row = [string, string, string];
const ROWS: Row[] = [
  ["Emails your product sends", `${fmt(MODEL.free.emailsPerMonth)} a month, ${MODEL.free.emailsPerDay} a day`, `${fmt(MODEL.emails.blockSize)} for each block`],
  ["People you market to", fmt(MODEL.free.people), `Your size, up to ${fmt(MODEL.people.max)}`],
  ["Marketing emails", `${fmt(MODEL.free.marketingEmailsPerMonth)} a month`, `${MODEL.paid.marketingEmailsPerPerson} a month for each person`],
  ["Client domains", String(MODEL.free.clients), `${MODEL.paid.clientsIncluded}, then $1 each up to $${MODEL.clients.cap}`],
  ["Team members", String(MODEL.free.teamMembers), "As many as you need"],
  ["Workspaces", String(MODEL.free.workspaces), "As many as you need"],
  ["Assistant questions", `${MODEL.free.assistantQuestions} a month`, `${MODEL.paid.assistantQuestions} a month, more as an extra`],
  ["\u201cSent with Rootmail\u201d footer", "Yes", "No"],
];
const ALL = ["Campaigns and sequences", "Replies inbox", "Templates", "API and webhooks", "Proof of each message", "Custom roles", "Sandbox test sends, never counted"];

export function FreeAndPaid() {
  return (
    <section className="relative isolate mt-3 py-14 md:py-20" aria-labelledby="plans-title">
      <div className="container">
        <h2 id="plans-title" className="display-l max-w-[16ch] text-balance">
          Free, and Paid. <em>That&apos;s all.</em>
        </h2>
        <p className="mt-3 max-w-[48ch] text-[15px] text-ink-muted">
          Buying emails or people makes an account Paid. The other meter stays on its free amount until you need it.
        </p>
        <div className="plans-card mt-8">
          <div className="plans-head" aria-hidden="true">
            <span />
            <span>Free</span>
            <span>Paid</span>
          </div>
          <dl className="plans-rows">
            {ROWS.map(([k, free, paid]) => (
              <div key={k} className="plans-row">
                <dt>{k}</dt>
                <dd data-col="Free">{free}</dd>
                <dd data-col="Paid">{paid}</dd>
              </div>
            ))}
          </dl>
          <div className="plans-all">
            <p className="text-[13px] font-semibold uppercase tracking-[0.12em] text-ink-muted">On both, always</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {ALL.map((a) => (
                <li key={a} className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-[13.5px] shadow-e1">
                  <Check className="size-3.5 text-brass-text" aria-hidden="true" /> {a}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Extras() {
  const tones = ["16 95% 83%", "262 88% 87%", "150 45% 80%", "44 96% 70%"];
  return (
    <section className="slab ground-ink relative isolate mt-3 rounded-[2.5rem] md:rounded-[3.5rem]" aria-labelledby="extras-title">
      <div className="container py-12 md:py-20">
        <h2 id="extras-title" className="display-l max-w-[14ch] text-balance">
          Four extras, <em>and why.</em>
        </h2>
        <p className="mt-3 max-w-[46ch] text-[15px] text-ink-muted">Each one costs Rootmail real money or real work, so each has a price. Nothing else does.</p>
        <ul className="extras-grid mt-8">
          {MODEL.extras.map((x, i) => (
            <li key={x.key} className="tile-tone extra-tile" style={{ "--tile": tones[i % tones.length] } as CSSProperties}>
              <p className="flex items-baseline gap-1">
                <span className="display-num text-[2.5rem] leading-none tracking-[-0.03em]">{usd(x.price)}</span>
                <span className="text-[14px] text-ink-muted">a month</span>
              </p>
              <p className="mt-4 text-[17px] font-semibold tracking-heading">{x.name}</p>
              <p className="mt-1 text-[14px] text-ink-muted">{x.line}</p>
              {"note" in x && x.note ? <p className="mt-3 inline-flex rounded-full bg-white/70 px-3 py-1 text-[12.5px] font-medium">{x.note}</p> : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const LIFE = [
  { name: "Start", body: "Free, no card, every feature on. It never ends." },
  { name: "Move up", body: "Takes effect at once. You pay the difference for the rest of the period." },
  { name: "80% used", body: "An email and a note in the dashboard, counted against your real limit." },
  { name: "Go over", body: `On Paid, mail keeps going at ${usd(MODEL.emails.overagePer1000)} per 1,000, up to the spending limit you set. On Free it waits for the month to turn.` },
  { name: "Cancel", body: "Keep what you paid for to the end of the period. Nothing is deleted, and you can undo it until then." },
];

export function BillLife() {
  return (
    <section className="slab ground-linen ground-blush relative isolate mt-3 rounded-[2.5rem] md:rounded-[3.5rem]" aria-labelledby="life-title">
      <div className="container py-12 md:py-20">
        <h2 id="life-title" className="display-l max-w-[16ch] text-balance">
          The life of a bill, <em>no surprises.</em>
        </h2>
        <ol className="life-line mt-10">
          {LIFE.map((s, i) => (
            <li key={s.name} className="life-stop" style={{ "--i": i } as CSSProperties}>
              <span className="life-node" aria-hidden="true" />
              <p className="text-[17px] font-semibold tracking-heading">{s.name}</p>
              <p className="mt-1 text-[14.5px] text-ink-muted">{s.body}</p>
            </li>
          ))}
        </ol>
        <p className="mt-8 text-[14px] text-ink-muted">
          One bill and one renewal date for everything. US dollars, tax added at checkout where it applies. Yearly costs 10 months.
        </p>
      </div>
    </section>
  );
}

const FAQS = [
  { q: "Are client domains included?", a: `${MODEL.free.clients} on Free and ${MODEL.paid.clientsIncluded} on Paid. After that $1 a month each, and never more than $${MODEL.clients.cap} in total.` },
  { q: "Is any feature held back on Free?", a: "No. Free has smaller limits and a \u201cSent with Rootmail\u201d footer." },
  { q: "Is one person in three audiences counted three times?", a: "No. Each person counts once, and people who unsubscribed or bounced don't count." },
  { q: "Is there a trial?", a: "No. Free does that job and has no end date." },
  { q: "Can I buy a paid plan today?", a: "Not yet. Paid plans open first for people who send through their own Amazon or Mailgun account, once payments are ready. During the beta nobody pays." },
  { q: "Does it cost less on my own Amazon or Mailgun account?", a: "Yes. Emails are half price, and people cost $3 per 1,000 up to 10,000, then $1 per 1,000." },
];

export function PricingQuestions() {
  return (
    <section className="relative isolate mt-3 py-14 md:py-20" aria-labelledby="pq-title">
      <div className="container grid gap-8 lg:grid-cols-[1fr_1.4fr] lg:gap-14">
        <div>
          <h2 id="pq-title" className="display-l max-w-[12ch] text-balance">
            Good questions, <em>plain answers.</em>
          </h2>
          <p className="mt-4 text-[15px] text-ink-muted">
            Sending more than {fmt(MODEL.bigger.emails)} emails, to more than {fmt(MODEL.bigger.people)} people or for over {fmt(MODEL.bigger.clients)} clients?{" "}
            <Link href="/contact?topic=sales" className="inline-flex items-center gap-1 font-semibold text-brass-text">
              Let&apos;s agree a price <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </p>
        </div>
        <FaqAccordion faqs={FAQS} />
      </div>
    </section>
  );
}
