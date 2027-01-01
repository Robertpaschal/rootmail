import { getBetaLimits } from "@/lib/pricing";
import { fmt, MODEL } from "@/lib/plan-model";
import { betaCap } from "../beta-cap";
import { TwoWaysScene } from "./two-ways-scene";

/**
 * How it leaves: through Rootmail's setup, through an account you already have,
 * or both at once (owner, 1 Jan 2027). What our own setup takes today comes
 * from the API and is said on its card, before anybody picks it.
 */
export async function TwoWays() {
  const beta = await getBetaLimits();
  const cap = betaCap(beta)?.n ?? null;
  return (
    <section aria-labelledby="two-ways" className="relative isolate overflow-x-clip pb-20 pt-10 md:pb-32 md:pt-14">
      <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-10 opacity-60 [mask-image:linear-gradient(transparent,black_25%,black_75%,transparent)]" />
      <div className="container">
        <div className="mx-auto max-w-2xl text-center">
          <h2 id="two-ways" className="display-l text-balance">
            Use our setup, your own, <em>or both.</em>
          </h2>
          <p className="lead mt-5 text-pretty text-ink-muted">
            Already send through Amazon? Connect it, and keep the account you have. Starting fresh? Ours is
            ready. You see the same thing either way.
          </p>
        </div>
        <TwoWaysScene cap={cap} freeMonthly={fmt(MODEL.free.emailsPerMonth)} />
      </div>
    </section>
  );
}
