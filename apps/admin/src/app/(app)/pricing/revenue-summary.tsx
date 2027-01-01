import { CreditCard, Gauge, TrendingUp, Users, Zap } from "lucide-react";
import { StatCard } from "@/components/app/stat-card";
import { formatNumber } from "@/lib/format";
import type { AdminAnalytics } from "@/lib/types";

// A stream is a category, not a state, so its bar is ink and its label tells it apart (§9.7).
const STREAMS: { key: keyof AdminAnalytics["revenue"]["by_stream"]; label: string }[] = [
  { key: "emails", label: "Emails" },
  { key: "people", label: "People" },
  { key: "clients", label: "Clients" },
  { key: "extras", label: "Extras" },
  { key: "agreed", label: "Agreed prices" },
];

/** What the prices earn, by what is being paid for, and how that has grown. */
export function RevenueSummary({ analytics }: { analytics: AdminAnalytics }) {
  const r = analytics.revenue;
  const paid = analytics.orgs.paid;
  const streams = STREAMS.map((s) => ({ ...s, rev: r.by_stream[s.key] }));
  const maxRev = Math.max(1, ...streams.map((s) => s.rev));
  const trend = r.trend ?? [];
  const trendMax = Math.max(1, ...trend.map((t) => t.mrr));

  const tiles: {
    label: string;
    value: string;
    window: string;
    method: string;
    caveat?: string;
    icon: typeof CreditCard;
  }[] = [
    { label: "recurring revenue", value: `$${formatNumber(r.mrr_estimate)}`, window: "a month", method: "what each account holds", caveat: "estimate", icon: CreditCard },
    { label: "extra emails", value: `$${formatNumber(r.extra_emails)}`, window: "this month", method: "sent past people's plans", icon: Zap },
    { label: "run-rate", value: `$${formatNumber(r.arr)}`, window: "12mo", method: "recurring × 12", caveat: "assumes nobody churns", icon: TrendingUp },
    { label: "paying accounts", value: formatNumber(paid), window: "now", method: "accounts paying something", icon: Users },
    { label: "revenue per account", value: `$${formatNumber(r.arpa)}/mo`, window: "this period", method: "recurring ÷ paid orgs", icon: Gauge },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((t) => (
          <StatCard
            key={t.label}
            label={t.label}
            value={t.value}
            window={t.window}
            method={t.method}
            caveat={t.caveat}
            icon={t.icon}
          />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel p-4">
          <h3 className="text-sm font-medium tracking-heading">Revenue by stream</h3>
          <p className="mt-0.5 font-mono text-[12.5px] text-muted-foreground">
            dollars · {analytics.period} · what each org holds
          </p>
          <div className="mt-3 space-y-3">
            {streams.map((s) => {
              const total = r.mrr_estimate > 0 ? r.mrr_estimate : 1;
              const share = Math.round((s.rev / total) * 100);
              return (
                <div key={s.key}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span className="font-medium">
                      {s.label}
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      ${formatNumber(s.rev)}/mo · {share}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden bg-secondary">
                    <div
                      className="h-full bg-ink"
                      style={{ width: `${Math.round((s.rev / maxRev) * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="panel p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h3 className="text-sm font-medium tracking-heading">Recurring revenue over time</h3>
            <span className="font-mono text-[12.5px] text-muted-foreground">
              dollars · by signup month · estimate
            </span>
          </div>
          <div className="mt-4 flex items-end gap-2">
            {trend.map((t) => {
              const h = Math.max(4, Math.round((t.mrr / trendMax) * 84));
              return (
                <div key={t.period} className="flex flex-1 flex-col items-center gap-1">
                  <span className="font-mono text-[12px] tabular-nums text-muted-foreground">
                    ${formatNumber(t.mrr)}
                  </span>
                  <div className="w-full bg-ink" style={{ height: `${h}px` }} />
                  <span className="text-[12px] text-muted-foreground">{t.period.slice(5)}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
