import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Inbox, Mail, Network, Square } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { adminApi, ApiError } from "@/lib/admin-api";
import { StatCard } from "@/components/app/stat-card";
import { Badge } from "@/components/ui/badge";
import { formatNumber } from "@/lib/format";
import { dashboardUrl } from "@/lib/urls";
import { OrgTabs } from "./org-tabs";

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
  // Billing pulls from Stripe — never let a Stripe hiccup break the whole page.
  const billing = await adminApi.getOrgBilling(id).catch(() => null);
  // Our own outreach to this customer. Non-fatal: the bridge is a read, and a
  // hiccup here must not take down the customer record staff came to see.
  const outreach = await adminApi.getOrgOutreach(id).catch(() => null);
  // Open leads (for the "convert from lead" picker on the custom-plan form).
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
            <Badge variant={org.plan === "free" ? "muted" : "default"} className="capitalize">
              {org.plan}
            </Badge>
            <Badge variant="outline">{org.plan_status}</Badge>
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

      {/* Per-wing billing topology — what they're on and which sub bills each piece. */}
      {org.billing ? (
        <div className="panel p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Wing billing · {org.billing.interval}ly
          </p>
          <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-2xl bg-well/60 p-4">
              <p className="font-medium">
                Transactional:{" "}
                {org.billing.transactional_blocks > 0
                  ? `${formatNumber(org.billing.transactional_blocks)} blocks (${formatNumber(org.billing.transactional_blocks * 25_000)} sends/mo)`
                  : (org.billing.transactional_tier ?? "free allowance")}
              </p>
              <p className="font-mono text-[12.5px] text-muted-foreground">
                sub: {org.billing.subscriptions.transactional ?? "none"}
                {org.billing.subscriptions.overage ? ` · overage: ${org.billing.subscriptions.overage}` : ""}
              </p>
            </div>
            <div className="rounded-2xl bg-well/60 p-4">
              <p className="font-medium">
                Marketing:{" "}
                {org.billing.marketing_contacts > 0
                  ? `${org.billing.marketing_tier} · ${formatNumber(org.billing.marketing_contacts)} contacts`
                  : (org.billing.marketing_tier ?? "free")}
              </p>
              <p className="font-mono text-[12.5px] text-muted-foreground">
                sub: {org.billing.subscriptions.marketing ?? "none"}
              </p>
            </div>
            <div className="rounded-2xl bg-well/60 p-4">
              <p className="font-medium">
                Add-ons:{" "}
                {org.billing.addons.length === 0
                  ? "none"
                  : org.billing.addons.map((a) => `${a.addon_id} ×${a.quantity}`).join(" · ")}
              </p>
              <p className="font-mono text-[12.5px] text-muted-foreground">
                sub: {org.billing.subscriptions.addons ?? "none"}
                {org.billing.subscriptions.legacy ? ` · legacy: ${org.billing.subscriptions.legacy}` : ""}
              </p>
            </div>
          </div>
        </div>
      ) : null}

      <OrgTabs org={org} messages={messages} suppressions={suppressions} billing={billing} openLeads={openLeads} outreach={outreach} dashboardUrl={dashboardUrl()} />
    </div>
  );
}
