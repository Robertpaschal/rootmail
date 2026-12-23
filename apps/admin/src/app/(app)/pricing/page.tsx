import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { adminApi } from "@/lib/admin-api";
import { AddonEditor } from "./addon-editor";
import { CustomPlansCard } from "./custom-plans-card";
import { RevenueSummary } from "./revenue-summary";
import { TierEditor } from "./tier-editor";

export const metadata: Metadata = { title: "Pricing" };

export default async function PricingPage() {
  const [{ data: tiers }, { data: addons }, { data: customPlans }, billing, analytics] =
    await Promise.all([
      adminApi.listPricingTiers().catch(() => ({ data: [] })),
      adminApi.listAddons(),
      adminApi.listCustomPlans(),
      adminApi.getBillingStatus().catch(() => null),
      adminApi.analytics().catch(() => null),
    ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pricing"
        description="Wings, add-ons, sales and custom plans, edited in place. A change applies at once and the Stripe price syncs on save."
        badges={<span className="rounded-full bg-foreground/[0.08] px-2.5 py-1 text-xs font-medium text-muted-foreground">Superadmin</span>}
      >
        {analytics ? <RevenueSummary analytics={analytics} /> : null}
      </PageHeader>

      {/* Stripe / billing status */}
      {billing ? (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 py-4 text-sm">
            <span className="flex items-center gap-2">
              <span className="text-muted-foreground">Billing:</span>
              {billing.mode === "stripe" ? (
                <Badge variant={billing.live ? "witnessed" : "muted"}>
                  Stripe · {billing.live ? "LIVE" : "test"}
                </Badge>
              ) : (
                <Badge variant="muted">local (no Stripe key)</Badge>
              )}
            </span>
            <span className="text-muted-foreground">
              Embedded checkout: {billing.publishable_set ? "ready" : "no publishable key"}
            </span>
            <span className="text-muted-foreground">
              Metered overage (send blocks): {billing.overage_metered ? "live" : "not synced"}
            </span>
            <Link href="/promotions" className="panel-link ml-auto">
              Promotions and coupons
            </Link>
          </CardContent>
        </Card>
      ) : null}

      {/* THE pricing model — per-wing tiers (tx blocks / mk contact-size). */}
      <Card>
        <CardHeader>
          <CardTitle>Wing pricing</CardTitle>
        </CardHeader>
        <CardContent>
          {tiers.length === 0 ? (
            <p className="rounded-2xl bg-foreground/[0.04] px-4 py-6 text-sm text-muted-foreground">
              The database holds no pricing tiers. Run the pricing seed, then{" "}
              <code className="rounded bg-muted px-1 py-0.5">sync-wing-prices</code>.
            </p>
          ) : (
            <TierEditor tiers={tiers} />
          )}
        </CardContent>
      </Card>

      {/* Add-ons */}
      <Card>
        <CardHeader>
          <CardTitle>Add-ons</CardTitle>
        </CardHeader>
        <CardContent className="py-0">
          {addons.map((a) => (
            <AddonEditor key={a.id} addon={a} />
          ))}
        </CardContent>
      </Card>

      {/* Custom plans (bespoke subs) */}
      <Card>
        <CardHeader>
          <CardTitle>Custom plans · {customPlans.filter((c) => c.active).length} active</CardTitle>
        </CardHeader>
        <CardContent>
          <CustomPlansCard plans={customPlans} />
        </CardContent>
      </Card>
    </div>
  );
}
