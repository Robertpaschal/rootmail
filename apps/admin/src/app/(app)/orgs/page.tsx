import type { Metadata } from "next";
import { Building2, CreditCard, Mail, Users } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { adminApi } from "@/lib/admin-api";
import { formatNumber } from "@/lib/format";
import { OrgsTable } from "./orgs-table";

export const metadata: Metadata = { title: "Organizations" };

export default async function OrgsPage() {
  const { data } = await adminApi.listOrgs();
  const paid = data.filter((o) => o.standing === "paid" || o.standing === "late" || o.standing === "custom").length;
  const members = data.reduce((a, o) => a + o.members, 0);
  const usage = data.reduce((a, o) => a + o.usage_this_period, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Organizations" description="Every customer account on the platform.">
      <div className="rise grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="organizations" value={formatNumber(data.length)} window="all time" method="orgs table" icon={Building2} />
        <StatCard
          label="paid"
          value={formatNumber(paid)}
          window="all time"
          method="orgs table"
          caveat={data.length ? `${Math.round((paid / data.length) * 100)}% of all orgs` : undefined}
          icon={CreditCard}
        />
        <StatCard label="members" value={formatNumber(members)} window="all time" method="members table" icon={Users} />
        <StatCard label="emails sent" value={formatNumber(usage)} window="this billing period" method="usage counter" icon={Mail} />
      </div>
      </PageHeader>

      <OrgsTable orgs={data} />
    </div>
  );
}
