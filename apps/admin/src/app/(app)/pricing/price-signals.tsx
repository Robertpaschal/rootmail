import type { AdminAnalytics } from "@/lib/types";

const share = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "None yet");

/** Whether demand says a price should move. The rules are on docs page 6. */
export function PriceSignals({ signals: s }: { signals: AdminAnalytics["price_signals"] }) {
  const rows = [
    { name: "Reach a Free limit and pay", value: share(s.of_those_upgraded, s.free_accounts_at_a_limit), detail: `${s.of_those_upgraded} of ${s.free_accounts_at_a_limit} accounts` },
    { name: "Stop paying", value: share(s.stopped_paying, s.ever_paid), detail: `${s.stopped_paying} of ${s.ever_paid} who ever paid` },
    { name: "Ask us about price", value: String(s.sales_questions_30_days), detail: "in 30 days" },
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-3">
      {rows.map((r) => (
        <div key={r.name} className="rounded-2xl bg-well/60 p-4">
          <dt className="text-sm text-muted-foreground">{r.name}</dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{r.value}</dd>
          <dd className="mt-0.5 text-sm text-muted-foreground">{r.detail}</dd>
        </div>
      ))}
    </dl>
  );
}
