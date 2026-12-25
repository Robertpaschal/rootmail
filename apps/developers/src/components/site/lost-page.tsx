import type { ReactNode } from "react";
import { Aurora, Line, type Station } from "@rootmail/design";

/**
 * The page for an address with nothing at it, or for a page that broke. Told
 * the way the product tells an email that stopped: the line runs solid to
 * where it ended, ends in a short bar, and prints why beside it, then gives
 * the way forward. A big outline code sits behind it.
 */
export function LostPage({
  code,
  title,
  body,
  stations,
  children,
}: {
  code: string;
  title: ReactNode;
  body: string;
  stations: Station[];
  children: ReactNode;
}) {
  return (
    <section className="relative isolate -mx-3 -mt-16 min-h-[80svh] overflow-x-clip px-3 pb-16 pt-28 sm:-mx-5 sm:px-5 sm:pt-36">
      <Aurora colors={["var(--brass)", "262 70% 66%", "14 90% 64%"]} alpha={0.22} size="75%" className="[mask-image:linear-gradient(black_60%,transparent)]" />
      <div aria-hidden="true" className="dev-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_60%_at_50%_30%,black,transparent)]" />
      <p
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-24 -z-10 text-center font-semibold leading-none tracking-[-0.05em] text-transparent [-webkit-text-stroke:1.5px_hsl(var(--ink)/0.12)] [font-size:clamp(9rem,34vw,24rem)]"
      >
        {code}
      </p>
      <div className="container text-center">
        <h1 className="display-xl mx-auto max-w-[14ch] text-balance">{title}</h1>
        <p className="lead mx-auto mt-6 max-w-md text-balance text-ink-muted">{body}</p>
      </div>
      <div className="container mt-10">
        <div className="mx-auto max-w-2xl overflow-x-auto rounded-[2rem] bg-card p-6 shadow-e2 md:p-8">
          <Line stations={stations} scale="page" />
        </div>
      </div>
      <div className="container mt-8 flex flex-wrap items-center justify-center gap-3">{children}</div>
    </section>
  );
}
