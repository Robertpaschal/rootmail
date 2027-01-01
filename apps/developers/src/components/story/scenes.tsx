import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Cloud, Network, Webhook } from "lucide-react";
import { ScrollFx } from "@rootmail/design";
import { RetrySafe } from "./retry-safe";
import { TwoRoads } from "./two-roads";

/** Scenes 5 and 6, side by side on wide screens: each customer on their own, and safe to retry. */
export function CustomersAndRetry() {
  return (
    <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
      <section className="tile-tone rounded-[2.5rem] md:rounded-[3rem]" style={{ "--tile": "192 70% 82%" } as CSSProperties} aria-labelledby="customers-title">
        <div className="px-6 py-10 sm:px-10 md:py-14">
          <h2 id="customers-title" className="display-m max-w-[16ch] text-balance">
            Send for your customers. <em>One pauses, the rest don&apos;t.</em>
          </h2>
          <p className="mt-3 max-w-[42ch] text-[15px] text-ink-muted">
            Every customer has their own domain, bounce rate and do-not-send list. With your own
            provider connected, they&apos;re kept apart there too.
          </p>
          <ScrollFx mode="enter" className="clients-tree mt-8">
            <div className="clients-root">
              <Network className="size-4" aria-hidden="true" />
              <span className="text-sm font-semibold">Your account</span>
            </div>
            <ul className="clients-branches">
              {[
                { d: "sunsetvillas.com", score: 0.94, state: "sending" },
                { d: "harbourclinic.com", score: 0.88, state: "sending" },
                { d: "northlakegym.com", score: 0.21, state: "paused, 11% bounced" },
              ].map((c, i) => (
                <li key={c.d} className="clients-branch sfx-step" style={{ "--rise": "0rem", "--t": 0.25 + i * 0.18, "--k": 6 } as CSSProperties}>
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-mono text-[13px]" data-fact>{c.d}</span>
                    <span className={c.state === "sending" ? "text-[12.5px] text-ink-muted" : "text-[12.5px] font-semibold text-[hsl(8_68%_38%)]"}>{c.state}</span>
                  </span>
                  <span className="clients-meter" aria-hidden="true"><i style={{ "--v": c.score } as CSSProperties} /></span>
                </li>
              ))}
            </ul>
          </ScrollFx>
        </div>
      </section>

      <section className="tile-tone rounded-[2.5rem] md:rounded-[3rem]" style={{ "--tile": "44 96% 70%" } as CSSProperties} aria-labelledby="retry-title">
        <div className="px-6 py-10 sm:px-10 md:py-14">
          <h2 id="retry-title" className="display-m max-w-[14ch] text-balance">
            Press it twice. <em>It sends once.</em>
          </h2>
          <p className="mt-3 max-w-[40ch] text-[15px] text-ink-muted">
            Retry as often as your network makes you. The same key always comes back as the same message.
          </p>
          <div className="mt-8"><RetrySafe /></div>
        </div>
      </section>
    </div>
  );
}

/** Scene 7: anyone can carry it: your provider, Rootmail's setup, or both, a row at a time. */
export function OwnOrOurs() {
  return (
    <section className="tile-tone rounded-[2.5rem] md:rounded-[3rem]" style={{ "--tile": "262 72% 88%" } as CSSProperties} aria-labelledby="roads-title">
      <div className="container grid gap-8 px-6 py-10 sm:px-10 md:py-16 lg:grid-cols-[1fr_1.15fr] lg:items-center lg:gap-14">
        <div>
          <h2 id="roads-title" className="display-m max-w-[15ch] text-balance">
            Anyone can carry it. <em>One API.</em>
          </h2>
          <p className="mt-3 max-w-[42ch] text-[15px] text-ink-muted">
            Connect Amazon SES, Mailgun or any mail server, and use our setup beside it. One field says which carries an
            address or a customer, and your code, events and history stay the same when you change it.
          </p>
          <Link href="/docs/sending-provider" className="mt-5 inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline underline-offset-4">
            Connect an account <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <TwoRoads />
      </div>
    </section>
  );
}

/** Scene 7, Sealed: the record settles and the seal comes down. */
export function Sealed() {
  return (
    <section className="slab ground-ink ground-teal relative isolate overflow-clip" aria-labelledby="sealed-title">
      <div className="container grid gap-10 py-14 md:py-20 lg:grid-cols-2 lg:items-center">
        <div>
          <h2 id="sealed-title" className="display-l max-w-[14ch] text-balance">
            Every email ends <em>sealed.</em>
          </h2>
          <p className="mt-4 max-w-[44ch] text-[15px] text-ink-muted">
            What you sent, to whom and what happened next, signed so anyone can check it later with our public key.
            Nobody has to take our word for it.
          </p>
          <Link href="/docs/compliance" className="mt-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brass-text">
            How proof works <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
        <ScrollFx mode="enter" className="sealed-card">
          <div className="sealed-paper">
            <p className="font-mono text-[12.5px] text-ink-muted" data-fact>msg_7kq2v9xw3h</p>
            <dl className="mt-4 space-y-2.5 text-[14px]">
              <div className="flex justify-between gap-4"><dt className="text-ink-muted">To</dt><dd>ada@example.com</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-ink-muted">Subject</dt><dd>Welcome aboard</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-ink-muted">Outcome</dt><dd>Delivered, then replied</dd></div>
            </dl>
            <p className="mt-5 break-all font-mono text-[12px] text-ink-muted" data-fact>content sha-256 · 9f2c41d0…7be1</p>
            <span className="sealed-stamp" aria-hidden="true">
              <span>SEALED</span>
              <small>ed25519</small>
            </span>
          </div>
        </ScrollFx>
      </div>
    </section>
  );
}

/** Where to read next: four doors, not a route table. */
export function NextDoors() {
  const doors = [
    { href: "/docs/quickstart", title: "Quickstart", body: "A key and your first send, in two steps.", icon: BookOpen, tile: "262 88% 87%" },
    { href: "/docs/client-domains", title: "Your customers", body: "Add one, verify their domain, pause them.", icon: Network, tile: "192 70% 82%" },
    { href: "/docs/sending-provider", title: "Your own provider", body: "Connect SES, Mailgun or SMTP.", icon: Cloud, tile: "150 45% 80%" },
    { href: "/docs/webhooks", title: "Webhooks", body: "Every event above, signed and replayable.", icon: Webhook, tile: "16 95% 83%" },
  ];
  return (
    <nav aria-label="Read next" className="doors container grid gap-3 py-6 sm:grid-cols-2 lg:grid-cols-4">
      {doors.map((d) => (
        <Link key={d.href} href={d.href} className="door-card tile-tone group" style={{ "--tile": d.tile } as CSSProperties}>
          <span className="door-icon"><d.icon className="size-4" aria-hidden="true" /></span>
          <span className="mt-4 block text-base font-semibold">{d.title}</span>
          <span className="mt-1 block text-[14px] text-ink-muted">{d.body}</span>
          <ArrowRight className="door-arrow size-4" aria-hidden="true" />
        </Link>
      ))}
    </nav>
  );
}
