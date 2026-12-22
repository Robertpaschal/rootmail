"use client";

import { useState } from "react";
import { Building2, Check, Code2, Mail, School, ShoppingBag, Users } from "lucide-react";

/**
 * "Who's sending?" Pick yourself in one sentence and see the first emails
 * you'd send and what you'd set up for them. Everything named here is in the
 * product today; the senders and subjects are made up.
 */
const KINDS = [
  {
    id: "shop",
    Icon: ShoppingBag,
    chip: "a shop",
    who: "Shops and brands",
    tone: "bg-brass text-brass-ink",
    mail: [
      { from: "orders@yourshop.com", subject: "Order #4821 is confirmed" },
      { from: "orders@yourshop.com", subject: "Your parcel is on its way" },
      { from: "hello@yourshop.com", subject: "The winter drop is live" },
    ],
    setup: ["Your own address, like orders@yourshop.com", "Order emails sent by your site through the API", "A newsletter to everyone who has bought"],
  },
  {
    id: "saas",
    Icon: Building2,
    chip: "my software's customers",
    who: "Software that emails for its customers",
    tone: "bg-foreground text-background",
    mail: [
      { from: "billing@acme.com", subject: "Invoice 0142 from Acme" },
      { from: "team@bloom.co", subject: "Welcome to Bloom" },
      { from: "no-reply@northgate.io", subject: "Reset your password" },
    ],
    setup: ["Each customer sends from their own domain", "Each customer has their own sending score", "One bad list stops only that customer"],
  },
  {
    id: "agency",
    Icon: Users,
    chip: "my clients",
    who: "Agencies",
    tone: "bg-card text-foreground",
    mail: [
      { from: "news@harbourclinic.com", subject: "Your spring check-up reminder" },
      { from: "hello@bloomflowers.com", subject: "Mother's Day orders are open" },
      { from: "team@northgate.studio", subject: "New work: the Lumen identity" },
    ],
    setup: ["Every client in one login", "Switch between clients in one click", "Hand an account back cleanly when you part"],
  },
  {
    id: "builder",
    Icon: Code2,
    chip: "an app I'm building",
    who: "People building products",
    tone: "bg-witnessed-tint text-foreground",
    mail: [
      { from: "hi@yourapp.dev", subject: "Confirm your email address" },
      { from: "hi@yourapp.dev", subject: "Your sign-in code" },
      { from: "hi@yourapp.dev", subject: "Someone replied to your post" },
    ],
    setup: ["One API key and a POST to send", "Retries never send twice", "Templates you can still edit in the dashboard"],
  },
  {
    id: "school",
    Icon: School,
    chip: "a school or club",
    who: "Schools, clubs and small teams",
    tone: "bg-card text-foreground",
    mail: [
      { from: "office@stmarys.school", subject: "Term starts on Monday" },
      { from: "coach@riversidefc.org", subject: "Saturday's match has moved" },
      { from: "office@stmarys.school", subject: "Parents' evening: pick a time" },
    ],
    setup: ["A list for each class or team", "Replies from parents in one shared inbox", "Unsubscribes handled for you"],
  },
] as const;

export function WhoPicker() {
  const [id, setId] = useState<(typeof KINDS)[number]["id"]>("shop");
  const k = KINDS.find((x) => x.id === id) ?? KINDS[0];
  return (
    <div className="mx-auto mt-12 grid max-w-6xl items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <p className="text-balance text-3xl font-semibold leading-[1.5] tracking-heading md:text-4xl md:leading-[1.45]">
        I&apos;m sending for{" "}
        {KINDS.map((x, i) => {
          const active = x.id === id;
          return (
            <span key={x.id}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => setId(x.id)}
                className={`press mx-0.5 inline-flex translate-y-[-0.08em] items-center gap-2 rounded-full border px-3.5 py-1 align-middle text-[0.62em] font-semibold transition-colors duration-interaction ${
                  active ? "border-transparent bg-foreground text-background shadow-e2" : "border-rule bg-card text-foreground hover:border-ink/30"
                }`}
              >
                <x.Icon className="size-[0.95em]" aria-hidden="true" />
                {x.chip}
              </button>
              {i < KINDS.length - 2 ? ", " : i === KINDS.length - 2 ? " or " : "."}
            </span>
          );
        })}
      </p>

      <article
        key={k.id}
        aria-live="polite"
        className={`${k.tone} animate-fade-rise relative rounded-[2rem] p-6 shadow-e3 ring-1 ring-ink/5 sm:p-8 lg:-rotate-1`}
      >
        <span aria-hidden="true" className="absolute right-6 top-6 grid size-12 place-items-center rounded-lg border-2 border-dashed border-current opacity-40">
          <k.Icon className="size-5" />
        </span>
        <p className="pr-16 text-sm font-semibold opacity-80">{k.who}</p>
        <p className="mt-1 pr-16 text-2xl font-semibold tracking-heading">Your first three emails</p>
        <ul className="mt-5 space-y-2">
          {k.mail.map((m) => (
            <li key={m.subject} className="flex items-center gap-3 rounded-2xl bg-background/90 px-4 py-3 text-foreground shadow-e1">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brass text-brass-ink">
                <Mail className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{m.subject}</span>
                <span className="block truncate font-mono text-xs text-ink-muted">{m.from}</span>
              </span>
            </li>
          ))}
        </ul>
        <ul className="mt-6 space-y-2">
          {k.setup.map((s) => (
            <li key={s} className="flex items-start gap-2.5 text-[15px]">
              <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span className="opacity-90">{s}</span>
            </li>
          ))}
        </ul>
      </article>
    </div>
  );
}
