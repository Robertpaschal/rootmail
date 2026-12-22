import { Line, type Station } from "@rootmail/design";
import { Logo } from "@/components/app/logo";

/**
 * The frame every signed-out page shares (§14): the form on the left, and on
 * a wide screen a plum panel on the right that shows what the product is for
 * — one message walking its line, with the honest gap drawn honestly.
 *
 * The panel is illustration, not data: it is labelled as an example and the
 * inferred station is hollow, exactly as it would be in the product. On a
 * phone or tablet the panel is left out so the form is the first thing on
 * screen, with the call to action above the fold.
 */
const EXAMPLE: Station[] = [
  { label: "Queued", state: "witnessed", at: "09:14:02" },
  { label: "Sent", state: "witnessed", at: "09:14:03" },
  { label: "Delivered", state: "witnessed", at: "09:14:07" },
  { label: "Opened", state: "inferred", at: "09:41:55" },
  { label: "Replied", state: "unknown" },
];

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex min-h-screen flex-col px-5 py-6 sm:px-10">
        <Logo className="text-lg" />
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[26rem] animate-fade-rise">{children}</div>
        </div>
      </div>

      <aside
        aria-label="What rootmail records"
        className="plum-panel relative hidden overflow-hidden lg:m-3 lg:flex lg:flex-col lg:justify-between lg:rounded-[2rem] lg:p-12 xl:p-16"
      >
        {/* Two soft lights and a faint orbit: decoration only. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -left-24 -top-24 size-[28rem] rounded-full bg-[radial-gradient(closest-side,hsl(var(--brass)/0.22),transparent)]" />
          <div className="absolute -bottom-32 right-0 size-[32rem] rounded-full bg-[radial-gradient(closest-side,hsl(268_80%_70%/0.18),transparent)]" />
          <div className="absolute right-[-10rem] top-1/3 size-[36rem] rounded-full border border-ink/10" />
        </div>

        <p className="eyebrow relative text-ink-muted">Business email, accounted for</p>

        <div className="relative">
          <h2 className="max-w-[14ch] text-[clamp(2.25rem,3.4vw,3.25rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
            Every email, <em className="font-accent font-normal italic">accounted for.</em>
          </h2>
          <p className="mt-5 max-w-md text-base leading-relaxed text-ink-muted">
            Send receipts, resets and newsletters from your own address, and see what happened to each
            one, step by step.
          </p>

          <figure className="mt-10 rounded-3xl bg-card p-6 shadow-e2">
            <div className="flex items-center justify-between gap-4 font-mono text-xs text-ink-muted">
              <span>msg_01J9Q7F2XKB4M0RV</span>
              <span>example</span>
            </div>
            <p className="mt-3 text-sm font-medium">Your booking is confirmed</p>
            <p className="text-sm text-ink-muted">to ana@sunsetvillas.com</p>
            <div className="mt-6 overflow-x-auto">
              <Line stations={EXAMPLE} scale="page" />
            </div>
            <figcaption className="mt-5 text-sm leading-relaxed text-ink-muted">
              Filled means the mail provider confirmed it. Hollow means it&apos;s an inference, like an
              open. Dotted means nothing has happened yet.
            </figcaption>
          </figure>
        </div>

        <p className="relative text-sm text-ink-muted">In beta</p>
      </aside>
    </div>
  );
}
