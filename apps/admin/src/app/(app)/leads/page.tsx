import type { Metadata } from "next";
import Link from "next/link";
import { Contact, Sparkles, TrendingUp, Trophy } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { adminApi } from "@/lib/admin-api";
import { formatNumber } from "@/lib/format";
import { LEAD_STATUS_LABEL } from "@/lib/leads";
import { LEAD_STATUSES, type LeadStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { LeadsTable } from "./leads-table";

export const metadata: Metadata = { title: "Leads" };

function isStatus(v: string | undefined): v is LeadStatus {
  return !!v && (LEAD_STATUSES as string[]).includes(v);
}

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status: raw } = await searchParams;
  const active = isStatus(raw) ? raw : undefined;
  const { data, counts } = await adminApi.listLeads(active);
  const c = (s: LeadStatus) => counts[s] ?? 0;
  const total = (Object.values(counts) as number[]).reduce((a, b) => a + b, 0);
  const pipeline = c("contacted") + c("qualified") + c("proposal");

  const tabs: { key: LeadStatus | "all"; label: string; count: number; href: string }[] = [
    { key: "all", label: "All", count: total, href: "/leads" },
    ...LEAD_STATUSES.map((s) => ({
      key: s,
      label: LEAD_STATUS_LABEL[s],
      count: counts[s] ?? 0,
      href: `/leads?status=${s}`,
    })),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leads"
        description="Enterprise and custom-plan enquiries from the contact form."
      >
      <div className="rise grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="leads" value={formatNumber(total)} window="all time" method="leads table" icon={Contact} />
        <StatCard
          label="new"
          value={formatNumber(c("new"))}
          window="all time"
          method="leads table"
          caveat="awaiting triage"
          icon={Sparkles}
        />
        <StatCard label="in pipeline" value={formatNumber(pipeline)} window="all time" method="leads table" icon={TrendingUp} />
        <StatCard label="won" value={formatNumber(c("won"))} window="all time" method="leads table" icon={Trophy} />
      </div>
      </PageHeader>

      <nav aria-label="Lead status" className="pill-row -mx-3 px-3 sm:mx-0 sm:flex-wrap sm:px-0">
        {tabs.map((t) => {
          const isActive = (t.key === "all" && !active) || t.key === active;
          return (
            <Link
              key={t.key}
              href={t.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium shadow-e1 transition-colors duration-interaction ease-interaction",
                isActive
                  ? "bg-foreground text-background"
                  : "bg-card text-muted-foreground ring-1 ring-white/[0.06] hover:text-foreground",
              )}
            >
              {t.label}
              <span
                className={cn(
                  "rounded-full px-1.5 font-mono text-xs tabular-nums",
                  isActive ? "bg-background/15" : "bg-foreground/[0.07]",
                )}
              >
                {t.count}
              </span>
            </Link>
          );
        })}
      </nav>

      <LeadsTable leads={data} />
    </div>
  );
}
