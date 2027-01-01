"use client";

import { Fragment, type ReactNode, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus } from "lucide-react";
import {
  ASSISTANT_PACK_QUESTIONS,
  billLines,
  CLIENTS_CEILING_CENTS,
  clientCents,
  EMAIL_STEPS,
  emailCents,
  EMAILS_PER_BLOCK,
  EXTRA_EMAIL_CENTS_PER_1000,
  EXTRA_IDS,
  EXTRAS,
  type ExtraId,
  formatUsd,
  FREE_LIMITS,
  isPaidOrder,
  PAID,
  PEOPLE_STEPS,
  PEOPLE_UNIT,
  peopleCents,
  SELF_SERVE_MAX,
  yearlyCents,
} from "@rootmail/core/pricing";
import type { Choice } from "@/components/app/keep-list";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Billing, PlanOrder } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Receipt } from "../receipt";
import { Review } from "./review";

const num = (n: number) => n.toLocaleString("en-US");

/** Sizes the sliders stop at. The buttons beside them move one block or one thousand. */
const BLOCK_STOPS = [0, 1, 2, 3, 4, 6, 8, 12, 16, 20, 30, 40, 60, 80];
const PEOPLE_STOPS = [0, 1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 75, 100, 150, 250].map((k) => k * PEOPLE_UNIT);

export function PlanBuilder({
  billing,
  startWith,
  clients,
  members,
}: {
  billing: Billing;
  startWith: { extra: ExtraId | null; emails: number; people: number; free: boolean };
  clients: Choice[];
  members: Choice[];
}) {
  const { plan } = billing;
  const route = plan.route;
  // What the account will have once anything already planned has happened.
  const have: PlanOrder = { blocks: plan.blocks, people: plan.people, interval: plan.interval, extras: plan.extras };
  const [order, setOrder] = useState<PlanOrder>(() => {
    if (startWith.free) return { blocks: 0, people: 0, interval: "month", extras: {} };
    const extras = { ...have.extras };
    if (startWith.extra && !extras[startWith.extra]) extras[startWith.extra] = 1;
    const blocks = Math.max(have.blocks, Math.ceil(startWith.emails / EMAILS_PER_BLOCK));
    const people = Math.max(have.people, Math.ceil(startWith.people / PEOPLE_UNIT) * PEOPLE_UNIT);
    return { ...have, blocks: Math.min(blocks, SELF_SERVE_MAX.blocks), people: Math.min(people, SELF_SERVE_MAX.people), extras };
  });
  const [reviewing, setReviewing] = useState(false);
  // The page animates in, and a fixed bar inside a moving parent scrolls away with it.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const set = (change: Partial<PlanOrder>) => setOrder((o) => ({ ...o, ...change }));
  const setExtra = (id: ExtraId, n: number) => setOrder((o) => ({ ...o, extras: { ...o.extras, [id]: n || undefined } }));

  const yearly = order.interval === "year";
  const active = billing.usage.clients;
  const { lines, cents, monthly } = useMemo(() => {
    const month = billLines({ ...order, clients: active, route });
    const total = month.reduce((s, l) => s + l.cents, 0);
    return {
      lines: yearly ? month.map((l) => ({ ...l, cents: yearlyCents(l.cents) })) : month,
      cents: yearly ? yearlyCents(total) : total,
      monthly: total,
    };
  }, [order, yearly, active, route]);
  const paid = isPaidOrder(order);
  // A new account sends a set amount a day for its first month.
  const settled = plan.paid && billing.limits.daily_reason !== "new_account";
  const same =
    order.blocks === have.blocks &&
    order.people === have.people &&
    (order.interval === have.interval || !have.blocks && !have.people) &&
    EXTRA_IDS.every((id) => (order.extras[id] ?? 0) === (have.extras[id] ?? 0));
  const buysMore =
    order.blocks > have.blocks ||
    order.people > have.people ||
    EXTRA_IDS.some((id) => (order.extras[id] ?? 0) > (have.extras[id] ?? 0));
  const closed = !billing.purchases_open && buysMore;
  // A dedicated address is set up by hand and isn't on sale yet, so only an
  // account that already has one sees it.
  const extras = EXTRA_IDS.filter((id) => id !== "dedicated_ip" || (have.extras.dedicated_ip ?? 0) > 0);

  const button = closed ? "Not open yet" : same ? "This is your plan" : cents === 0 ? "Move to Free" : plan.paid ? "Review change" : "Continue";
  const short = closed ? "Not open yet" : same ? "Your plan" : cents === 0 ? "Go Free" : plan.paid ? "Review" : "Continue";
  const go = (
    <Button className="w-full" disabled={same || closed} onClick={() => setReviewing(true)}>
      {button}
    </Button>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 pb-24 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6 lg:pb-0">
      <div className="space-y-5">
        <Amount
          title="Emails"
          about="Receipts, sign-in codes, alerts and replies"
          value={order.blocks > 0 ? order.blocks * EMAILS_PER_BLOCK : FREE_LIMITS.emails}
          unit="a month"
          cents={emailCents(order.blocks, route)}
          freeNote={`Free, up to ${num(FREE_LIMITS.emailsPerDay ?? 0)} a day`}
          paidNote={`Each square is ${num(EMAILS_PER_BLOCK)} emails, at the price for its place. ${settled ? "No daily limit." : `Up to ${num(order.blocks * PAID.newAccountEmailsPerDayPerBlock)} a day for your first ${PAID.newAccountDays} days, then no daily limit.`} Past your plan, ${formatUsd(EXTRA_EMAIL_CENTS_PER_1000)} for each 1,000, up to a limit you set.`}
          stops={BLOCK_STOPS}
          at={order.blocks}
          step={1}
          max={SELF_SERVE_MAX.blocks}
          onChange={(blocks) => set({ blocks })}
          picture={<BlockShelf blocks={order.blocks} route={route} />}
          stepName="25,000 emails"
        />
        <Amount
          title="People"
          about="Everyone you send campaigns and sequences to, counted once"
          value={order.people || FREE_LIMITS.people}
          unit="people"
          cents={peopleCents(order.people, route)}
          freeNote={`Free, with ${num(FREE_LIMITS.marketingEmails)} marketing emails a month`}
          paidNote={`Prices are for each 1,000 people. ${num(order.people * PAID.marketingEmailsPerPerson)} marketing emails a month, ${PAID.marketingEmailsPerPerson} for each person.`}
          stops={PEOPLE_STOPS}
          at={order.people}
          step={PEOPLE_UNIT}
          max={SELF_SERVE_MAX.people}
          onChange={(people) => set({ people })}
          picture={<PeopleRates people={order.people} route={route} />}
          stepName="1,000 people"
        />

        <Card className="p-5 sm:p-7">
          <h2 className="font-semibold tracking-tight">Clients</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {paid
              ? `${PAID.clientsIncluded} included, each with a domain of their own. After that $1 each, and never more than ${formatUsd(CLIENTS_CEILING_CENTS)} a month.`
              : `${FREE_LIMITS.clients} on Free. Any size of paid plan includes ${PAID.clientsIncluded}.`}
          </p>
          <ClientShelf paid={paid} active={active} />
          {active > 0 ? (
            <p className="mt-4 text-sm">
              You have {num(active)}
              {paid && clientCents(active) > 0 ? `, which adds ${formatUsd(clientCents(active))} a month.` : paid ? ", all included." : "."}
            </p>
          ) : null}
        </Card>

        <Card className="p-5 sm:p-7">
          <h2 className="font-semibold tracking-tight">Extras</h2>
          <ul className="mt-4 space-y-2">
            {extras.map((id) => (
              <li key={id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 rounded-2xl bg-ink/[0.035] p-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{id === "assistant_pack" ? "Assistant questions" : EXTRAS[id].name}</p>
                  <p className="mt-0.5 text-sm tabular-nums">
                    {formatUsd(EXTRAS[id].cents)} {id === "assistant_pack" ? `for ${ASSISTANT_PACK_QUESTIONS} more` : "a month"}
                  </p>
                </div>
                {EXTRAS[id].max === 1 ? (
                  <Switch on={(order.extras[id] ?? 0) > 0} onChange={(on) => setExtra(id, on ? 1 : 0)} label={EXTRAS[id].name} />
                ) : (
                  <Stepper
                    value={order.extras[id] ?? 0}
                    onChange={(n) => setExtra(id, n)}
                    max={id === "dedicated_ip" ? (have.extras.dedicated_ip ?? 0) : 100}
                    label={EXTRAS[id].name}
                  />
                )}
                <p className="col-span-2 text-sm text-muted-foreground">{EXTRAS[id].description}</p>
              </li>
            ))}
          </ul>
        </Card>
        {plan.paid ? (
          <div className="flex flex-wrap items-center justify-between gap-x-6 px-2 text-sm text-muted-foreground">
            <p>Want to stop? You keep what you&apos;ve paid for.</p>
            <button type="button" className="font-medium text-foreground underline underline-offset-4" onClick={() => { setOrder({ blocks: 0, people: 0, interval: have.interval, extras: {} }); setReviewing(true); }}>
              Move to Free
            </button>
          </div>
        ) : null}
      </div>

      <div className="hidden lg:block">
        <div className="sticky top-24">
          <Receipt title="Your bill" lines={lines} cents={cents} interval={order.interval} empty="Free for as long as you like. No card needed.">
            {paid ? <PayBy yearly={yearly} monthly={monthly} onChange={(year) => set({ interval: year ? "year" : "month" })} /> : null}
            <div className="mt-4">{go}</div>
          </Receipt>
        </div>
      </div>
      <div className="lg:hidden">
        <Receipt title="Your bill" lines={lines} cents={cents} interval={order.interval} empty="Free for as long as you like. No card needed.">
          {paid ? <PayBy yearly={yearly} monthly={monthly} onChange={(year) => set({ interval: year ? "year" : "month" })} /> : null}
        </Receipt>
      </div>
      {/* The total stays in reach while the sliders move, above the tab bar. */}
      {mounted ? createPortal(
      <div className="plan-bar fixed z-30 flex items-center gap-3 lg:hidden">
        <p className="min-w-0 flex-1 text-lg font-semibold tracking-tight tabular-nums">
          {formatUsd(cents)}
          <span className="ml-1 text-sm font-normal text-muted-foreground">a {order.interval}</span>
        </p>
        <Button className="min-w-32" disabled={same || closed} onClick={() => setReviewing(true)}>
          {short}
        </Button>
      </div>,
      document.body,
      ) : null}

      {reviewing ? (
        <Review billing={billing} order={order} clients={clients} members={members} onClose={() => setReviewing(false)} />
      ) : null}
    </div>
  );
}

function Amount({
  title,
  about,
  value,
  unit,
  cents,
  freeNote,
  paidNote,
  stops,
  at,
  step,
  max,
  onChange,
  picture,
  stepName,
}: {
  title: string;
  about: string;
  value: number;
  unit: string;
  cents: number;
  freeNote: string;
  paidNote: string;
  stops: number[];
  at: number;
  step: number;
  max: number;
  onChange: (n: number) => void;
  picture: ReactNode;
  stepName: string;
}) {
  // The nearest stop at or under the exact amount, so the thumb sits where it should.
  const index = stops.reduce((best, s, i) => (s <= at ? i : best), 0);
  const share = index / (stops.length - 1);
  return (
    <Card className="p-5 sm:p-7">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-semibold tracking-tight">{title}</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{about}</p>
        </div>
        <p className="shrink-0 text-lg font-semibold tabular-nums">{cents === 0 ? "Free" : formatUsd(cents)}</p>
      </div>
      <div className="mt-5 flex items-center justify-between gap-3 sm:items-end">
        <p className="text-[clamp(1.75rem,9.2vw,2.25rem)] font-semibold leading-none tracking-[-0.035em] tabular-nums sm:text-5xl">
          {num(value)} <span className="mt-1 block text-base font-normal leading-snug tracking-normal text-muted-foreground sm:mt-0 sm:inline sm:leading-none">{unit}</span>
        </p>
        <div className="flex gap-1.5">
          <RoundButton label={`${stepName} fewer`} disabled={at === 0} onClick={() => onChange(Math.max(0, at - step))}>
            <Minus className="size-4" />
          </RoundButton>
          <RoundButton label={`${stepName} more`} disabled={at >= max} onClick={() => onChange(Math.min(max, at + step))}>
            <Plus className="size-4" />
          </RoundButton>
        </div>
      </div>
      <input
        type="range"
        min={0}
        max={stops.length - 1}
        step={1}
        value={index}
        onChange={(e) => onChange(stops[Number(e.target.value)])}
        aria-label={title}
        aria-valuetext={`${num(value)} ${unit}, ${cents === 0 ? "free" : `${formatUsd(cents)} a month`}`}
        className="plan-range mt-6 w-full"
        style={{ "--at": share } as React.CSSProperties}
      />
      {picture}
      <p className="mt-4 text-sm text-muted-foreground">{at === 0 ? freeNote : paidNote}</p>
      {at >= max ? (
        <p className="mt-2 text-sm">
          Need more than this?{" "}
          <a href="/contact" className="font-medium underline underline-offset-4">
            Tell us how much
          </a>{" "}
          and we&apos;ll agree a price.
        </p>
      ) : null}
    </Card>
  );
}

/**
 * Every block an account can buy, as one field of equal squares that fills as
 * blocks are added. The first 4 and the next 16 make one row and the last 60 make
 * three, so the price groups fall on the grid by themselves.
 */
function BlockShelf({ blocks, route }: { blocks: number; route: Billing["plan"]["route"] }) {
  const steps = EMAIL_STEPS[route];
  const max = steps[steps.length - 1].upTo;
  return (
    <div className="mt-6">
      <div aria-hidden="true" className="grid grid-cols-[repeat(4,minmax(0,1fr))_0.35rem_repeat(16,minmax(0,1fr))] gap-[3px] sm:gap-1.5">
        {Array.from({ length: max }, (_, b) => (
          <Fragment key={b}>
            {b % 20 === 4 ? <span /> : null}
            <span className={cn("aspect-square rounded-[24%] transition-colors duration-interaction", b < blocks ? "bg-brass" : "bg-ink/10", b >= 20 && b < 40 && "mt-1.5 sm:mt-2")} />
          </Fragment>
        ))}
      </div>
      <PriceSteps
        rows={steps.map((s, i) => {
          const from = i === 0 ? 0 : steps[i - 1].upTo;
          return { key: s.upTo, price: formatUsd(s.cents), range: `${i === 0 ? "First" : "Next"} ${s.upTo - from}`, reached: blocks > from };
        })}
      />
    </div>
  );
}

/** The same idea for people: the rates, and how far into each the plan reaches. */
function PeopleRates({ people, route }: { people: number; route: Billing["plan"]["route"] }) {
  const steps = PEOPLE_STEPS[route];
  const units = people / PEOPLE_UNIT;
  return (
    <PriceSteps
      rows={steps.map((s, i) => {
        const from = i === 0 ? 0 : steps[i - 1].upTo;
        return {
          key: s.upTo,
          price: formatUsd(s.cents),
          range: `To ${num(s.upTo * PEOPLE_UNIT)}`,
          reached: units > from,
          fill: Math.max(0, Math.min(1, (units - from) / (s.upTo - from))),
        };
      })}
    />
  );
}

/** Prices side by side in equal columns, so none is squeezed at any width. */
function PriceSteps({ rows }: { rows: { key: number; price: string; range: string; reached: boolean; fill?: number }[] }) {
  return (
    <dl className="mt-5 grid gap-3" style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))` }}>
      {rows.map((r) => (
        <div key={r.key}>
          {r.fill === undefined ? null : (
            <span aria-hidden="true" className="mb-3 block h-2 overflow-hidden rounded-full bg-ink/10">
              <span className="block h-full rounded-full bg-brass transition-[width] duration-interaction" style={{ width: `${r.fill * 100}%` }} />
            </span>
          )}
          <dt className={cn("text-base font-semibold tabular-nums tracking-tight transition-colors", !r.reached && "text-muted-foreground")}>{r.price}</dt>
          <dd className="mt-0.5 whitespace-nowrap text-[13px] tabular-nums text-muted-foreground">{r.range}</dd>
        </div>
      ))}
    </dl>
  );
}

function ClientShelf({ paid, active }: { paid: boolean; active: number }) {
  const included = paid ? PAID.clientsIncluded : FREE_LIMITS.clients;
  return (
    <div aria-hidden="true" className="mt-5 grid grid-cols-10 gap-1.5 sm:gap-2">
      {Array.from({ length: PAID.clientsIncluded }, (_, i) => (
        <span
          key={i}
          className={cn(
            "grid aspect-square place-items-center rounded-[28%] text-[11px] font-medium transition-colors sm:text-sm",
            i < Math.min(active, included) ? "bg-brass text-brass-ink" : i < included ? "bg-brass-tint text-brass-text" : "bg-ink/[0.04] text-transparent",
          )}
        >
          {i < active ? "" : "@"}
        </span>
      ))}
    </div>
  );
}

function PayBy({ yearly, monthly, onChange }: { yearly: boolean; monthly: number; onChange: (yearly: boolean) => void }) {
  return (
    <div>
      <div role="radiogroup" aria-label="Pay by" className="grid grid-cols-2 gap-1 rounded-full bg-well p-1">
        {[false, true].map((y) => (
          <button
            key={String(y)}
            type="button"
            role="radio"
            aria-checked={yearly === y}
            onClick={() => onChange(y)}
            className={cn("min-h-10 rounded-full text-sm font-medium transition-colors", yearly === y ? "bg-card text-foreground shadow-e1 dark:bg-secondary" : "text-muted-foreground")}
          >
            {y ? "Yearly" : "Monthly"}
          </button>
        ))}
      </div>
      <p className="mt-3 text-center text-sm text-muted-foreground">
        {yearly
          ? monthly > 0
            ? `Two months free, so you save ${formatUsd(monthly * 2)}.`
            : "Two months free."
          : "Pay for a year and two months are free."}
      </p>
    </div>
  );
}

function RoundButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="ui-button grid size-11 place-items-center rounded-full bg-ink/[0.06] text-foreground transition-colors hover:bg-ink/10 disabled:opacity-35"
    >
      {children}
    </button>
  );
}

function Stepper({ value, onChange, max, label }: { value: number; onChange: (n: number) => void; max: number; label: string }) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <RoundButton label={`${label}: one fewer`} disabled={value === 0} onClick={() => onChange(value - 1)}>
        <Minus className="size-4" />
      </RoundButton>
      <span className="w-6 text-center text-sm font-semibold tabular-nums">{value}</span>
      <RoundButton label={`${label}: one more`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        <Plus className="size-4" />
      </RoundButton>
    </div>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className="grid h-11 w-14 shrink-0 place-items-center"
    >
      <span className={cn("relative block h-8 w-14 rounded-full transition-colors duration-interaction", on ? "bg-brass" : "bg-ink/15")}>
        <span className={cn("absolute left-1 top-1 size-6 rounded-full bg-white shadow-e1 transition-transform duration-interaction", on && "translate-x-6")} />
      </span>
    </button>
  );
}
