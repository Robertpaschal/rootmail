import { Check, HelpCircle, Minus, Stamp } from "lucide-react";
import type { CSSProperties } from "react";
import { Aurora, ScrollFx, Tilt } from "@rootmail/design";

const v = (o: Record<string, string | number>) => o as CSSProperties;

/**
 * Yours to keep: what makes the record worth having. It says which parts it
 * knows, it can be handed to someone who doesn't trust you, and it doesn't
 * depend on whoever carried the email, or on staying here.
 */
export function ProofBand() {
  return (
    <section className="cv-auto slab ground-ink ground-teal relative isolate mt-3 overflow-clip rounded-[2.5rem] md:rounded-[3.5rem]">
      <Aurora colors={["186 70% 45%", "var(--brass)", "210 70% 55%"]} alpha={0.3} size="70%" />
      <div className="container grid grid-cols-[minmax(0,1fr)] gap-12 py-16 md:py-24 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-center lg:gap-16">
        {/* The three marks land one after another as the sentence arrives. */}
        <ScrollFx mode="enter" className="min-w-0">
          <h2 className="display-l text-balance">
            A record you can <em>stand behind.</em>
          </h2>
          <p className="mt-6 max-w-xl text-lg leading-[1.75] text-ink-muted md:text-xl md:leading-[1.75]">
            If the provider told us, it says{" "}
            <span style={v({ "--t": 0.35, "--rise": "0.2em" })} className="sfx-step inline-block whitespace-nowrap"><span className="inline-flex translate-y-[-0.08em] items-center gap-1.5 rounded-xl bg-[hsl(186_70%_72%)] px-2.5 py-0.5 align-middle text-[0.85em] font-semibold text-[hsl(192_60%_10%)]">
              <Check className="size-[0.9em]" aria-hidden="true" /> confirmed
            </span>.</span> If we&apos;re guessing, it says{" "}
            <span style={v({ "--t": 0.55, "--rise": "0.2em" })} className="sfx-step inline-block whitespace-nowrap"><span className="inline-flex translate-y-[-0.08em] items-center gap-1.5 rounded-xl border border-dashed border-ink/50 px-2.5 py-0.5 align-middle text-[0.85em] font-semibold text-foreground">
              <HelpCircle className="size-[0.9em]" aria-hidden="true" /> a guess
            </span>.</span> If nobody knows, it&apos;s{" "}
            <span style={v({ "--t": 0.75, "--rise": "0.2em" })} className="sfx-step inline-block whitespace-nowrap"><span className="inline-flex translate-y-[-0.08em] items-center gap-1.5 rounded-xl bg-white/10 px-2.5 py-0.5 align-middle text-[0.85em] font-semibold text-foreground">
              <Minus className="size-[0.9em]" aria-hidden="true" /> left blank
            </span>.</span>
          </p>
          <ul className="mt-8 grid max-w-xl gap-3 sm:grid-cols-2">
            {[
              ["Change who carries it", "Everything here stays, whichever provider you move to."],
              ["Leave when you like", "Export all of it and take it with you."],
            ].map(([t, b]) => (
              <li key={t} className="rounded-2xl bg-white/[0.08] p-4">
                <p className="font-semibold">{t}</p>
                <p className="mt-1 text-[15px] leading-relaxed text-ink-muted">{b}</p>
              </li>
            ))}
          </ul>
        </ScrollFx>

        {/* The record tips up off the page and settles flat as it arrives, then
            the postmark comes down on it. */}
        <ScrollFx as="figure" mode="enter" className="relative min-w-0">
          <div className="sfx-settle">
          <div aria-hidden="true" className="absolute -inset-2 -z-10 -rotate-2 rounded-[2rem] bg-brass/20" />
          <Tilt className="rounded-[1.75rem]">
          <div className="rounded-[1.75rem] bg-card p-6 shadow-e3 [transform-style:preserve-3d]">
            <div className="flex items-start justify-between gap-4 [transform-style:preserve-3d]">
              <div>
                <p className="text-sm font-semibold">Sealed record</p>
                <p className="text-sm text-ink-muted">Three months later, someone asks.</p>
              </div>
              {/* The postmark. */}
              <span data-depth style={{ ["--d" as string]: 20 }} className="sfx-stamp grid size-16 shrink-0 -rotate-12 place-items-center rounded-full border-2 border-brass-text/70 text-center text-[9px] font-bold uppercase leading-tight tracking-wider text-brass-text">
                <span><Stamp className="mx-auto mb-0.5 size-4" aria-hidden="true" />sealed<br />09:14</span>
              </span>
            </div>
            <dl className="mt-5 space-y-2.5 text-sm">
              {[
                ["To", "ana@sunsetvillas.com"],
                ["Subject", "Your booking is confirmed"],
                ["Delivered", "Tue 09:14:06"],
                ["Content hash", "sha256:9f2c41ab…7d0e"],
                ["Signature", "ed25519:4b81…c2af"],
              ].map(([k, v]) => (
                <div key={k} className="flex gap-4 border-b border-ink/10 pb-2.5 last:border-0">
                  <dt className="w-28 shrink-0 text-ink-muted">{k}</dt>
                  <dd className="min-w-0 truncate font-mono text-[13px]">{v}</dd>
                </div>
              ))}
            </dl>
            <details className="group mt-4 rounded-2xl bg-well px-4 py-3 text-sm">
              <summary className="cursor-pointer list-none font-semibold marker:hidden">
                Check the seal <span className="text-ink-muted group-open:hidden">· what this proves</span>
              </summary>
              <p className="mt-2 leading-relaxed text-ink-muted">
                Its fingerprint is taken the moment it&apos;s sent, so a changed copy stops matching. Their lawyer, auditor
                or bank can check the signature themselves.
              </p>
            </details>
          </div>
          </Tilt>
          </div>
        </ScrollFx>
      </div>
    </section>
  );
}
