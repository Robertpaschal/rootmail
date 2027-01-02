import type { BetaLimits } from "@/lib/pricing";

/**
 * How many emails a day an account can send through Rootmail's own setup
 * today, from the number the API enforces. Null once nothing holds it back.
 *
 * It is a limit on our setup, never on an account: mail through a sender's own
 * provider isn't counted against it. So it is always said beside that.
 */
export function ourDailyLimit(beta: BetaLimits | undefined): number | null {
  return beta?.active ? beta.daily_send_cap : null;
}

/** The two ways to send, after a monthly amount. `as` is for a place already inside a paragraph. */
export function BetaCapLine({ beta, className, as: Tag = "p" }: { beta: BetaLimits | undefined; className?: string; as?: "p" | "span" }) {
  const n = ourDailyLimit(beta);
  if (n === null) return null;
  return (
    <Tag className={className}>
      Through your own provider you can send all your plan includes from day one. Our setup takes up to{" "}
      <span className="font-mono text-foreground" data-fact>{n}</span> a day for now, to inboxes that have confirmed.
    </Tag>
  );
}
