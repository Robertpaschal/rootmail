import { Check, HelpCircle, Minus, Stamp } from "lucide-react";
import { Tilt } from "@rootmail/design";

/**
 * The warm-ink band: what Rootmail promises about the truth, said once, big,
 * with the three kinds of answer marked inline the way the product marks them.
 * Beside it, the sealed record you can hand to someone who doesn't trust you.
 */
export function ProofBand() {
  return (
    <section className="cv-auto slab ground-ink relative isolate overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute -left-32 -top-40 -z-10 size-[40rem] rounded-full bg-[radial-gradient(closest-side,hsl(var(--brass)/0.22),transparent)]" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 right-0 -z-10 size-[34rem] rounded-full bg-[radial-gradient(closest-side,hsl(150_40%_50%/0.14),transparent)]" />
      <div className="container grid gap-12 py-16 md:py-24 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-center lg:gap-16">
        <blockquote className="text-[clamp(1.6rem,3vw,2.6rem)] font-semibold leading-[1.3] tracking-[-0.025em]">
          If the provider told us, we say{" "}
          <span className="inline-flex translate-y-[-0.08em] items-center gap-1.5 rounded-xl bg-[hsl(152_45%_22%)] px-2.5 py-0.5 align-middle text-[0.7em] text-[hsl(150_60%_86%)]">
            <Check className="size-[0.9em]" aria-hidden="true" /> confirmed
          </span>
          . If we&apos;re guessing, we say{" "}
          <span className="inline-flex translate-y-[-0.08em] items-center gap-1.5 rounded-xl border border-dashed border-ink/40 px-2.5 py-0.5 align-middle text-[0.7em] text-ink-muted">
            <HelpCircle className="size-[0.9em]" aria-hidden="true" /> a guess
          </span>
          . If we don&apos;t know, we{" "}
          <span className="inline-flex translate-y-[-0.08em] items-center gap-1.5 rounded-xl bg-muted px-2.5 py-0.5 align-middle text-[0.7em] text-ink-muted">
            <Minus className="size-[0.9em]" aria-hidden="true" /> leave it blank
          </span>
          .
          <footer className="mt-6 text-base font-normal tracking-normal text-ink-muted">
            The house rule behind every screen in rootmail. Most email tools show an open the same way as a
            delivery. We don&apos;t.
          </footer>
        </blockquote>

        <figure className="relative">
          <div aria-hidden="true" className="absolute -inset-2 -z-10 -rotate-2 rounded-[2rem] bg-brass/20" />
          <Tilt className="rounded-[1.75rem]">
          <div className="rounded-[1.75rem] bg-card p-6 shadow-e3 [transform-style:preserve-3d]">
            <div className="flex items-start justify-between gap-4 [transform-style:preserve-3d]">
              <div>
                <p className="text-sm font-semibold">Sealed record</p>
                <p className="text-sm text-ink-muted">Three weeks later, someone asks.</p>
              </div>
              {/* The postmark. */}
              <span data-depth style={{ ["--d" as string]: 60 }} className="grid size-16 shrink-0 -rotate-12 place-items-center rounded-full border-2 border-brass-text/70 text-center text-[9px] font-bold uppercase leading-tight tracking-wider text-brass-text">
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
                It was sealed the moment it was sent, so nobody, including us, can change it afterwards. Their lawyer,
                auditor or bank can check the signature themselves.
              </p>
            </details>
          </div>
          </Tilt>
        </figure>
      </div>
    </section>
  );
}
