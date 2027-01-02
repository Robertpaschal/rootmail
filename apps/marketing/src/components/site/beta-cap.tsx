import type { BetaLimits } from "@/lib/pricing";

/**
 * How many emails a day a new account can send through Rootmail's own setup
 * today, from the number the API enforces. Null once nothing holds it back.
 *
 * It is a limit on our setup, never on an account: mail through a sender's own
 * provider isn't counted against it. So it is always said beside that.
 */
export function ourDailyLimit(beta: BetaLimits | undefined): number | null {
  if (!beta?.active) return null;
  return beta.open_try && typeof beta.open_try_daily_send_cap === "number" ? beta.open_try_daily_send_cap : beta.daily_send_cap;
}

/** The two ways to send, after a monthly amount. `as` is for a place already inside a paragraph. */
export function BetaCapLine({ beta, className, as: Tag = "p" }: { beta: BetaLimits | undefined; className?: string; as?: "p" | "span" }) {
  const n = ourDailyLimit(beta);
  if (n === null) return null;
  return (
    <Tag className={className}>
      Through your own provider you can send from day one, up to your limit there. Our setup takes{" "}
      <span className="font-mono text-foreground" data-fact>{n}</span> a day for now, to inboxes that have confirmed.
    </Tag>
  );
}
