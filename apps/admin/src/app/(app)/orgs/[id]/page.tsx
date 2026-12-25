import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Inbox, Mail, Network, Square } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { adminApi, ApiError } from "@/lib/admin-api";
import { StatCard } from "@/components/app/stat-card";
import { Badge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/format";
import { dashboardUrl } from "@/lib/urls";
import { STANDING_LABEL } from "@/lib/types";
import { OrgTabs } from "./org-tabs";
import { PlanPanel } from "./plan-panel";

export const metadata: Metadata = { title: "Organization" };

export default async function OrgDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let org;
  try {
    org = await adminApi.getOrg(id);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const { data: messages } = await adminApi.listOrgMessages(id, 25);
  const { data: suppressions } = await adminApi.listOrgSuppressions(id, 50);
  // Invoices come from the payment company, which may be slow or away.
  const billing = await adminApi.getOrgBilling(id).catch(() => null);
  // Our own outreach to this customer. Non-fatal: the bridge is a read, and a
  // hiccup here must not take down the customer record staff came to see.
  const outreach = await adminApi.getOrgOutreach(id).catch(() => null);
  // Open leads (for the "convert from lead" picker on the agreed-price form).
  const leadResp = await adminApi.listLeads().catch(() => null);
  const openLeads = (leadResp?.data ?? [])
    .filter((l) => l.status !== "won" && l.status !== "lost")
    .map((l) => ({ id: l.id, label: l.company ? `${l.company} · ${l.name}` : l.name }));

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/orgs", label: "Organizations" }}
        title={org.name}
        badges={
          <>
            <Badge variant={org.standing === "free" ? "muted" : "default"}>{STANDING_LABEL[org.standing === "late" ? "paid" : org.standing]}</Badge>
            {org.billing.past_due_since ? <Badge variant="stopped">{STANDING_LABEL.late}</Badge> : null}
          </>
        }
        meta={<>{org.id} · {org.slug}</>}
      >
        <div className="rise grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="emails sent" value={formatNumber(org.usage_this_period)} window="this billing period" method="usage counter" icon={Mail} />
          <StatCard label="messages" value={formatNumber(org.total_messages)} window="all time" method="messages table" icon={Inbox} />
          <StatCard label="workspaces" value={formatNumber(org.workspaces.length)} window="all time" method="orgs table" icon={Square} />
          <StatCard label="client domains" value={formatNumber(org.sub_tenants)} window="all time" method="sub_tenants table" icon={Network} />
        </div>
      </PageHeader>

      <PlanPanel org={org} />

      <OrgTabs org={org} messages={messages} suppressions={suppressions} billing={billing} openLeads={openLeads} outreach={outreach} dashboardUrl={dashboardUrl()} />
    </div>
  );
}
