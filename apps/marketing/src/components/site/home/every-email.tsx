"use client";

import { useState } from "react";
import { AtSign, CornerDownLeft, KeyRound, Megaphone, ReceiptText, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * One sentence that IS the feature list. Each noun is a chip you can press,
 * and pressing it shows that email, as your customer would get it. Text that
 * does something, rather than a wall of it.
 */
const CHIPS = {
  receipt: {
    Icon: ReceiptText,
    label: "receipts",
    from: "orders@ridgeline.shop",
    subject: "Order #4821 is on its way",
    body: "Your parcel left our warehouse this morning. Track it any time from your account.",
    note: "Sent by your website through one API call, the moment the order ships.",
  },
  newsletter: {
    Icon: Megaphone,
    label: "newsletters",
    from: "news@northlakegym.com",
    subject: "New classes this spring",
    body: "Three new evening classes start Monday. Here's the timetable and how to book.",
    note: "Designed by dragging blocks, no code, and sent to the list you already keep.",
  },
  reset: {
    Icon: KeyRound,
    label: "password resets",
    from: "security@harbourclinic.com",
    subject: "Reset your password",
    body: "Use the button below to choose a new password. It works for 30 minutes.",
    note: "Still delivered to people who unsubscribed from your newsletter. It's a different kind of mail.",
  },
  invite: {
    Icon: UserPlus,
    label: "invitations",
    from: "team@lakeshore.co",
    subject: "Dana invited you to Lakeshore",
    body: "Join the workspace to see the schedule and reply to customers together.",
    note: "Sent from your own address, so it doesn't look like spam from somebody else.",
  },
  replies: {
    Icon: CornerDownLeft,
    label: "the replies",
    from: "ana@sunsetvillas.com",
    subject: "Re: Your booking is confirmed",
    body: "Lovely, thank you! Could we get a late checkout on the 17th?",
    note: "Lands in one inbox your team shares, with your original underneath.",
  },
} as const;
type Key = keyof typeof CHIPS;

function Chip({ k, active, onPick }: { k: Key; active: boolean; onPick: (k: Key) => void }) {
  const { Icon, label } = CHIPS[k];
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => onPick(k)}
      onMouseEnter={() => onPick(k)}
      className={cn(
        "press mx-1 inline-flex translate-y-[-0.06em] items-center gap-[0.3em] rounded-[0.5em] border px-[0.35em] py-[0.05em] align-middle text-[0.86em] font-semibold leading-tight transition-colors duration-interaction",
        active ? "border-transparent bg-foreground text-background shadow-e2" : "border-ink/15 bg-card shadow-e1 hover:border-ink/30",
      )}
    >
      <Icon className="size-[0.85em]" strokeWidth={2} aria-hidden="true" />
      {label}
    </button>
  );
}

export function EveryEmail() {
  const [k, setK] = useState<Key>("receipt");
  const c = CHIPS[k];
  return (
    <section className="cv-auto relative isolate overflow-hidden py-16 md:py-28">
      <div aria-hidden="true" className="pointer-events-none absolute right-[-10rem] top-10 -z-10 size-[30rem] rounded-full bg-[radial-gradient(closest-side,hsl(150_40%_60%/0.14),transparent)]" />
      <div className="container grid items-center gap-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-16">
        <p className="text-[clamp(1.75rem,3.6vw,3.25rem)] font-semibold leading-[1.25] tracking-[-0.03em] text-balance">
          Send
          <Chip k="receipt" active={k === "receipt"} onPick={setK} />,
          <Chip k="newsletter" active={k === "newsletter"} onPick={setK} />,
          <Chip k="reset" active={k === "reset"} onPick={setK} /> and
          <Chip k="invite" active={k === "invite"} onPick={setK} /> from
          <span className="mx-1 inline-flex translate-y-[-0.06em] items-center gap-[0.3em] rounded-[0.5em] bg-brass px-[0.35em] py-[0.05em] align-middle text-[0.86em] font-semibold leading-tight text-brass-ink">
            <AtSign className="size-[0.85em]" aria-hidden="true" /> your own address
          </span>
          , then read
          <Chip k="replies" active={k === "replies"} onPick={setK} /> in one place.{" "}
          <span className="text-ink-muted">One account, one contact list, one record of everything.</span>
        </p>

        <figure aria-live="polite" className="relative">
          <div aria-hidden="true" className="absolute -inset-3 -z-10 rotate-2 rounded-[2rem] bg-brass/25" />
          <div key={k} className="animate-fade-rise rounded-[1.75rem] bg-card p-5 shadow-e3 sm:p-6">
            <div className="flex items-center gap-3 border-b border-ink/10 pb-4">
              <span className="grid size-10 place-items-center rounded-xl bg-well">
                <c.Icon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{c.subject}</p>
                <p className="truncate font-mono text-xs text-ink-muted">{c.from}</p>
              </div>
            </div>
            <p className="pt-4 text-[15px] leading-relaxed">{c.body}</p>
            <figcaption className="mt-5 rounded-2xl bg-well px-4 py-3 text-sm leading-relaxed text-ink-muted">{c.note}</figcaption>
          </div>
        </figure>
      </div>
    </section>
  );
}
