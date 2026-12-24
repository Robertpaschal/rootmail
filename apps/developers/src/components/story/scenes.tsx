import type { CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Network, Webhook } from "lucide-react";
import { ScrollFx } from "@rootmail/design";
import { CopyLine } from "@/components/site/copy-line";
import { CtaButton } from "@/components/site/cta-button";
import { RetrySafe } from "./retry-safe";

/** Scenes 5 and 6, side by side on wide screens: safe to retry, and for your clients. */
export function RetryAndClients() {
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.15fr]">
      <section className="slab ground-linen ground-blush" aria-labelledby="retry-title">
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

      <section className="slab ground-linen ground-sky" aria-labelledby="clients-title">
        <div className="px-6 py-10 sm:px-10 md:py-14">
          <h2 id="clients-title" className="display-m max-w-[16ch] text-balance">
            Send for your clients, <em>each on their own.</em>
          </h2>
          <p className="mt-3 max-w-[42ch] text-[15px] text-ink-muted">
            One account. Every client sends from their own domain, with their own reputation and their own do-not-send list.
          </p>
          <ScrollFx mode="enter" className="clients-tree mt-8">
            <div className="clients-root">
              <Network className="size-4" aria-hidden="true" />
              <span className="text-sm font-semibold">Your account</span>
            </div>
            <ul className="clients-branches">
              {[
                { d: "yourclient.com", score: 0.92 },
                { d: "theirshop.co", score: 0.81 },
                { d: "anotherclient.io", score: 0.67 },
              ].map((c, i) => (
                <li key={c.d} className="clients-branch sfx-step" style={{ "--t": 0.25 + i * 0.18, "--k": 6 } as CSSProperties}>
                  <span className="font-mono text-[13px]" data-fact>{c.d}</span>
                  <span className="clients-meter" aria-hidden="true"><i style={{ "--v": c.score } as CSSProperties} /></span>
                  <span className="text-[12.5px] text-ink-muted">own reputation · own do-not-send list</span>
                </li>
              ))}
            </ul>
          </ScrollFx>
        </div>
      </section>
    </div>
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

/** Where to read next: three doors, not a route table. */
export function NextDoors() {
  const doors = [
    { href: "/docs/quickstart", title: "Quickstart", body: "A key and your first send, in three steps.", icon: BookOpen },
    { href: "/docs/webhooks", title: "Webhooks", body: "Every event above, signed and replayable.", icon: Webhook },
    { href: "/docs/client-domains", title: "Client domains", body: "Add a client and verify their domain.", icon: Network },
  ];
  return (
    <nav aria-label="Read next" className="container grid gap-3 py-6 sm:grid-cols-3">
      {doors.map((d) => (
        <Link key={d.href} href={d.href} className="door-card group">
          <span className="door-icon"><d.icon className="size-4" aria-hidden="true" /></span>
          <span className="mt-4 block text-base font-semibold">{d.title}</span>
          <span className="mt-1 block text-[14px] text-ink-muted">{d.body}</span>
          <ArrowRight className="door-arrow size-4" aria-hidden="true" />
        </Link>
      ))}
    </nav>
  );
}

/** Scene 8, Start: the first thing they type, the key, and the honest limits. */
export function Start() {
  return (
    <section className="container py-10 md:py-16" aria-labelledby="start-title">
      <div className="start-card">
        <h2 id="start-title" className="display-l max-w-[16ch] text-balance">
          Your first email is <em>one request away.</em>
        </h2>
        <CopyLine command="POST https://api.rootmail.io/v1/messages" className="mt-8 text-left" />
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <CtaButton label="Get an API key" size="lg" arrow />
          <Link href="/docs" className="inline-flex min-h-11 items-center px-3 text-sm font-medium text-ink-muted hover:text-foreground">
            Read the docs
          </Link>
        </div>
        <p className="mt-8 max-w-[52ch] text-[13.5px] text-ink-muted">
          The free plan includes 3,000 sends a month with no card. During the beta, a new account sends up to 3 a day to confirmed inboxes.
        </p>
      </div>
    </section>
  );
}
