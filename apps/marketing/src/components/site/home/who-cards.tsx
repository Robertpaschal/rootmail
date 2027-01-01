import Link from "next/link";
import { WhoScroll } from "./who-scroll";

/**
 * Who it's for: five kinds of platform as scenes that slide past sideways while you
 * scroll (who-scroll.tsx). The section clips sideways with `overflow-x: clip`
 * rather than `hidden`, because `hidden` would make it a scroll container and
 * stop the pinned scene from sticking.
 */
export function WhoCards() {
  return (
    <section className="relative isolate overflow-x-clip py-16 md:py-24">
      <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-10 opacity-60 [mask-image:linear-gradient(transparent,black_15%,black_85%,transparent)]" />
      <WhoScroll />
      <p className="container mt-10 text-center text-sm text-ink-muted">
        Only sending for yourself? That works too.{" "}
        <Link href="/pricing" className="font-medium text-foreground underline underline-offset-4">The free plan has room for it.</Link>
      </p>
    </section>
  );
}
