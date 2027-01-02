import { getBetaLimits } from "@/lib/pricing";
import { fmt, MODEL } from "@/lib/plan-model";
import { ourDailyLimit } from "../beta-cap";
import { CarriersScene } from "./carriers-scene";

/**
 * The idea the page stands on: whoever carries your email, the record of it is
 * yours. Rootmail's setup and the providers people already have are the same
 * size here because they do the same job. What our own setup takes today comes
 * from the API and is said on its card, before anybody picks it.
 */
export async function Carriers() {
  const beta = await getBetaLimits();
  const cap = ourDailyLimit(beta);
  return (
    <section aria-labelledby="carriers" className="slab ground-sky relative isolate mt-3 overflow-clip rounded-[2.5rem] md:rounded-[3.5rem]">
      <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-10 opacity-60 [mask-image:radial-gradient(70%_60%_at_50%_50%,black,transparent)]" />
      <div className="container py-16 md:py-24">
        <div className="mx-auto max-w-3xl text-center">
          <h2 id="carriers" className="display-l text-balance">
            Anyone can carry it. <em>The record stays yours.</em>
          </h2>
          <p className="lead mx-auto mt-5 max-w-2xl text-balance text-ink-muted">
            Use our setup, the provider you already have, or both at once. Change your mind and your contacts,
            templates, replies and history stay where they are.
          </p>
        </div>
        <CarriersScene cap={cap} freeMonthly={fmt(MODEL.free.emailsPerMonth)} />
      </div>
    </section>
  );
}
