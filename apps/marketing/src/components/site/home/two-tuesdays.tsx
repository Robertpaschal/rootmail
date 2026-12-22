import { Check, HelpCircle, Sparkles } from "lucide-react";

/**
 * The same email, sent two ways, side by side: the usual setup goes quiet
 * after "sent", Rootmail keeps telling you. Wispr Flow's keyboard-versus-voice
 * comparison, translated: the difference is felt in one glance, not argued.
 */
const USUAL = [
  { at: "09:14", text: "Sent", note: "That's the last thing you'll hear." },
  { at: "—", text: "Did it arrive?", note: "No way to tell." },
  { at: "—", text: "Did she reply?", note: "It went to a no-reply address." },
  { at: "3 weeks later", text: "“I never got my confirmation.”", note: "You find out from an unhappy customer." },
];
const OURS = [
  { at: "09:14", text: "Sent from bookings@sunsetvillas.com", kind: "confirmed" },
  { at: "09:14", text: "Accepted by Ana's mail provider", kind: "confirmed" },
  { at: "11:47", text: "Ana replied about a late checkout", kind: "confirmed" },
  { at: "11:47", text: "Tomorrow's reminder cancelled itself", kind: "rootmail" },
  { at: "3 weeks later", text: "You download a sealed record of it", kind: "rootmail" },
] as const;

export function TwoTuesdays() {
  return (
    <section className="cv-auto slab ground-ink relative isolate overflow-hidden rounded-[2.5rem] md:rounded-[3.5rem]">
      <div aria-hidden="true" className="pointer-events-none absolute -left-40 top-0 -z-10 h-[30rem] w-[40rem] rounded-full bg-[radial-gradient(closest-side,hsl(var(--brass)/0.22),transparent)]" />
      <div className="container py-16 md:py-28">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="display-l text-balance">
            One email, <em>two very different Tuesdays.</em>
          </h2>
          <p className="lead mt-5 text-ink-muted">
            Most email tools stop at &ldquo;sent&rdquo;. Rootmail keeps going until there is nothing left to tell you.
          </p>
        </div>

        <div className="mx-auto mt-12 grid max-w-5xl gap-4 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="rounded-[1.75rem] border border-dashed border-ink/25 p-6 sm:p-8">
            <p className="text-sm font-semibold text-ink-muted">The usual way</p>
            <p className="mt-4 flex items-baseline gap-3">
              <span className="display-num text-7xl leading-none text-ink-muted">1</span>
              <span className="text-ink-muted">thing you hear</span>
            </p>
            <ol className="mt-8 space-y-5">
              {USUAL.map((r, i) => (
                <li key={i} className="flex gap-4">
                  <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border border-dashed border-ink/30 text-ink-muted">
                    <HelpCircle className="size-3.5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-mono text-xs text-ink-muted">{r.at}</p>
                    <p className="font-medium text-ink-muted">{r.text}</p>
                    <p className="text-sm text-ink-muted/80">{r.note}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="rounded-[1.75rem] bg-card p-6 text-foreground shadow-[0_0_80px_-12px_hsl(var(--brass)/0.45)] ring-1 ring-brass/40 sm:p-8">
            <p className="text-sm font-semibold">With rootmail</p>
            <p className="mt-4 flex items-baseline gap-3">
              <span className="display-num text-7xl leading-none">{OURS.length}</span>
              <span className="text-ink-muted">things you know, in plain words</span>
            </p>
            <ol className="mt-8 space-y-5">
              {OURS.map((r, i) => (
                <li key={i} className="flex gap-4">
                  <span
                    className={
                      r.kind === "confirmed"
                        ? "mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-witnessed-tint text-witnessed"
                        : "mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-brass-tint text-brass-text"
                    }
                  >
                    {r.kind === "confirmed" ? <Check className="size-3.5" aria-hidden="true" /> : <Sparkles className="size-3.5" aria-hidden="true" />}
                  </span>
                  <div>
                    <p className="font-mono text-xs text-ink-muted">{r.at}</p>
                    <p className="font-medium">{r.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
