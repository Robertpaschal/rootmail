import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { adminApi } from "@/lib/admin-api";
import { CustomPlansCard } from "./custom-plans-card";
import { RevenueSummary } from "./revenue-summary";
import { PriceListView } from "./price-list";
import { PriceSignals } from "./price-signals";

export const metadata: Metadata = { title: "Pricing" };

export default async function PricingPage() {
  const [list, { data: customPlans }, billing, analytics] = await Promise.all([
    adminApi.priceList(),
    adminApi.listCustomPlans(),
    adminApi.getBillingStatus().catch(() => null),
    adminApi.analytics().catch(() => null),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pricing"
        description="What we charge, what it earns and the prices agreed one by one."
      >
        {analytics ? <RevenueSummary analytics={analytics} /> : null}
      </PageHeader>

      {billing ? (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm sm:px-6">
            <Badge variant={billing.purchases_open ? "witnessed" : "muted"}>{billing.purchases_open ? "Paid plans are open" : "Paid plans aren't open"}</Badge>
            <span className="text-muted-foreground">
              {billing.provider === "local" ? "No payment company is set up" : `Payments through Stripe, ${billing.live ? "live" : "in test mode"}`}
            </span>
            {billing.provider === "stripe" && !billing.publishable_set ? <span className="text-stopped">Checkout key missing</span> : null}
            {billing.provider === "stripe" && !billing.notices_set ? <span className="text-stopped">Payment news can&apos;t be read</span> : null}
            <Link href="/promotions" className="panel-link ml-auto">
              Promotions and coupons
            </Link>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Price list</CardTitle>
        </CardHeader>
        <CardContent>
          <PriceListView list={list} />
        </CardContent>
      </Card>

      {analytics ? (
        <Card>
          <CardHeader>
            <CardTitle>Is the price right?</CardTitle>
          </CardHeader>
          <CardContent>
            <PriceSignals signals={analytics.price_signals} />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Agreed prices · {customPlans.filter((c) => c.active).length} active</CardTitle>
        </CardHeader>
        <CardContent>
          <CustomPlansCard plans={customPlans} />
        </CardContent>
      </Card>
    </div>
  );
}
