import Link from "next/link";
import { WhoPicker } from "./who-picker";

/**
 * Who it's for: pick yourself in one sentence and see the first emails you'd
 * send and what you'd set up (who-picker.tsx).
 */

export function WhoCards() {
  return (
    <section className="cv-auto relative isolate overflow-hidden py-16 md:py-28">
      <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-10 opacity-60 [mask-image:linear-gradient(transparent,black_30%,black_70%,transparent)]" />
      <div className="container">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="display-l text-balance">
            If somebody is waiting on your email, <em>it fits.</em>
          </h2>
          <p className="lead mt-5 text-ink-muted">Pick who you send for, and see what you&apos;d send first.</p>
        </div>

        <WhoPicker />
        <p className="mt-10 text-center text-sm text-ink-muted">
          None of these? A council office sending twelve emails a week fits too.{" "}
          <Link href="/pricing" className="font-medium text-foreground underline underline-offset-4">The free plan is sized for it.</Link>
        </p>
      </div>
    </section>
  );
}
