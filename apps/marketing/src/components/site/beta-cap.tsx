import type { PublicPricing } from "@/lib/pricing";

/**
 * What an account can send today, in one sentence, from the same numbers the
 * API enforces. While open try-out is on, an account made without a code has
 * its own smaller cap, so quoting the tester cap to everyone would be untrue.
 */
export function betaCap(beta: PublicPricing["beta"]): { lead: string; n: number; tail: string; n2?: number; tail2?: string } | null {
  if (!beta?.active) return null;
  if (beta.open_try && typeof beta.open_try_daily_send_cap === "number") {
    return {
      lead: "While Rootmail is in beta, a new account sends up to ",
      n: beta.open_try_daily_send_cap,
      tail: " emails a day to confirmed inboxes, and a beta tester up to ",
      n2: beta.daily_send_cap,
      tail2: ".",
    };
  }
  return { lead: "During the closed beta every account can send up to ", n: beta.daily_send_cap, tail: " emails a day." };
}

export function BetaCapLine({ beta, className }: { beta: PublicPricing["beta"]; className?: string }) {
  const c = betaCap(beta);
  if (!c) return null;
  return (
    <p className={className}>
      {c.lead}
      <span className="font-mono text-foreground" data-fact>{c.n}</span>
      {c.tail}
      {c.n2 !== undefined ? (
        <>
          <span className="font-mono text-foreground" data-fact>{c.n2}</span>
          {c.tail2}
        </>
      ) : null}
    </p>
  );
}
