import { Building2, Code2, School, ShoppingBag, Users } from "lucide-react";
import Link from "next/link";

/**
 * Who it's for: five postcards, each slightly tilted, straightening up and
 * lifting under the pointer. Each names a real kind of sender and the one
 * thing Rootmail does for them.
 */
const CARDS = [
  {
    Icon: ShoppingBag,
    who: "Shops and brands",
    line: "Announce the drop, and let your site send its own order confirmations.",
    tone: "bg-brass text-brass-ink",
    tilt: "-rotate-2",
  },
  {
    Icon: Building2,
    who: "Software that emails for its customers",
    line: "Every customer sends from their own domain, with their own score. One bad list stops only them.",
    tone: "bg-foreground text-background",
    tilt: "rotate-1",
  },
  {
    Icon: Users,
    who: "Agencies",
    line: "Run every client from one login, and hand an account back cleanly at the end.",
    tone: "bg-card text-foreground",
    tilt: "-rotate-1",
  },
  {
    Icon: Code2,
    who: "People building products",
    line: "One API key and a POST. Retries never double-send. Templates stay editable in the dashboard.",
    tone: "bg-witnessed-tint text-foreground",
    tilt: "rotate-2",
  },
  {
    Icon: School,
    who: "Schools, clubs and small teams",
    line: "The term dates, the fixture change, the one email every parent has to get.",
    tone: "bg-card text-foreground",
    tilt: "-rotate-1",
  },
];

export function WhoCards() {
  return (
    <section className="cv-auto relative isolate overflow-hidden py-16 md:py-28">
      <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-10 opacity-60 [mask-image:linear-gradient(transparent,black_30%,black_70%,transparent)]" />
      <div className="container">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="display-l text-balance">
            If somebody is waiting on your email, <em>it fits.</em>
          </h2>
          <p className="lead mt-5 text-ink-muted">Five very different senders. Same product underneath.</p>
        </div>

        <ul className="mx-auto mt-14 grid max-w-6xl gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {CARDS.map(({ Icon, who, line, tone, tilt }, i) => (
            <li key={who} className={i === 3 ? "lg:col-start-1 lg:translate-x-1/2" : i === 4 ? "lg:translate-x-1/2" : undefined}>
              <article
                className={`${tone} ${tilt} group relative h-full rounded-[1.75rem] p-6 shadow-e3 ring-1 ring-ink/5 transition-transform duration-narrative ease-narrative hover:rotate-0 hover:-translate-y-1.5 motion-reduce:rotate-0 motion-reduce:transition-none sm:p-7`}
              >
                {/* A perforated stamp edge in the corner: the postcard. */}
                <span aria-hidden="true" className="absolute right-5 top-5 grid size-11 place-items-center rounded-md border-2 border-dashed border-current opacity-40">
                  <Icon className="size-5" />
                </span>
                <p className="pr-14 text-xl font-semibold leading-snug tracking-heading">{who}</p>
                <p className="mt-3 text-[15px] leading-relaxed opacity-80">{line}</p>
              </article>
            </li>
          ))}
        </ul>
        <p className="mt-10 text-center text-sm text-ink-muted">
          None of these? A council office sending twelve emails a week fits too.{" "}
          <Link href="/pricing" className="font-medium text-foreground underline underline-offset-4">The free plan is sized for it.</Link>
        </p>
      </div>
    </section>
  );
}
