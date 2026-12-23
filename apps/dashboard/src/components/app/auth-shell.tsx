import { Aurora } from "@rootmail/design";
import { Logo } from "@/components/app/logo";

/**
 * The frame every signed-out page shares (§14): the form on the left, and on
 * a wide screen a plum panel on the right that shows what the product is for
 * — one example message, step by step, with guesses labelled as guesses.
 *
 * The panel is illustration, not data: the inferred step carries a dashed
 * "a guess" chip, never a solid one, exactly as in the product. On a
 * phone or tablet the panel is left out so the form is the first thing on
 * screen, with the call to action above the fold.
 */
const STEPS = [
  { at: "09:14:02", text: "Sent from your address", guess: false },
  { at: "09:14:06", text: "Accepted by Ana's mail provider", guess: false },
  { at: "09:41:55", text: "Ana probably opened it", guess: true },
  { at: "11:47:10", text: "Ana replied", guess: false },
];

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-ground relative isolate grid min-h-screen overflow-hidden lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* The homepage hero's light, drifting slowly behind the form. */}
      <Aurora colors={["41 90% 60%", "16 95% 76%", "150 40% 62%"]} alpha={0.34} size="75%" />
      <div className="relative flex min-h-screen flex-col px-5 pb-0 pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-10">
        <Logo className="text-lg" />
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="auth-slot w-full max-w-[26rem] animate-fade-rise">{children}</div>
        </div>
        {/* The wordmark every rootmail site ends on, quiet under the form. */}
        <p aria-hidden="true" className="auth-wordmark">rootmail</p>
      </div>

      <aside
        aria-label="What rootmail tells you"
        className="plum-panel relative isolate hidden overflow-hidden lg:m-3 lg:flex lg:flex-col lg:justify-between lg:rounded-[2rem] lg:p-12 xl:p-16"
      >
        {/* Two soft lights and a faint orbit: decoration only. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -left-24 -top-24 size-[28rem] rounded-full bg-[radial-gradient(closest-side,hsl(var(--brass)/0.22),transparent)]" />
          <div className="absolute -bottom-32 right-0 size-[32rem] rounded-full bg-[radial-gradient(closest-side,hsl(150_40%_55%/0.14),transparent)]" />
          <div className="absolute right-[-10rem] top-1/3 size-[36rem] rounded-full border border-ink/10" />
        </div>

        <p className="relative inline-flex w-fit items-center gap-2 rounded-full border border-ink/15 px-3 py-1 text-xs font-medium text-ink-muted"><span className="size-1.5 rounded-full bg-brass" aria-hidden="true" /> Beta</p>

        <div className="relative">
          <h2 className="max-w-[14ch] text-[clamp(2.25rem,3.4vw,3.25rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
            Send it. <em className="font-accent font-normal italic">See what happens next.</em>
          </h2>
          <p className="mt-5 max-w-md text-base leading-relaxed text-ink-muted">
            Send receipts, resets and newsletters from your own address, and see what happened to each
            one, step by step.
          </p>

          <figure className="mt-10 rounded-[1.75rem] bg-card p-5 shadow-e3 ring-1 ring-brass/30">
            <div className="flex items-center justify-between gap-4 text-xs text-ink-muted">
              <span className="font-medium text-foreground">Your booking is confirmed</span>
              <span>to Ana</span>
            </div>
            <ol className="mt-4 space-y-2">
              {STEPS.map((st) => (
                <li key={st.text} className="flex items-center gap-3 rounded-2xl bg-well px-3.5 py-2.5 text-sm">
                  <span className="w-16 shrink-0 font-mono text-[11px] text-ink-muted">{st.at}</span>
                  <span className="min-w-0 flex-1 font-medium">{st.text}</span>
                  <span
                    className={
                      st.guess
                        ? "shrink-0 rounded-full border border-dashed border-ink/35 px-2 py-0.5 text-[11px] font-semibold text-ink-muted"
                        : "shrink-0 rounded-full bg-witnessed-tint px-2 py-0.5 text-[11px] font-semibold text-witnessed"
                    }
                  >
                    {st.guess ? "A guess" : "Confirmed"}
                  </span>
                </li>
              ))}
            </ol>
          </figure>
        </div>

        <span aria-hidden="true" />
      </aside>
    </div>
  );
}
