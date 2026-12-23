import Link from "next/link";
import { Clock, Globe2, ShieldCheck } from "lucide-react";
import { ConnectionError as ConnectionErrorCard } from "@/components/app/connection-error";
import { FeatureLocked, type FeatureLockedInfo, asFeatureLocked } from "@/components/app/feature-locked";
import { PageHeader } from "@/components/app/page-header";
import { Reveal } from "@/components/app/motion";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiError, ConnectionError, api } from "@/lib/rootmail";
import type { Organization, RetentionPolicy } from "@/lib/types";
import { ExportForm } from "./export-form";
import { RetentionForm } from "./retention-form";

// Human labels for the regions rootmail can pin an org's data to.
const REGION_LABELS: Record<string, string> = {
  "us-east-1": "United States, US East (N. Virginia)",
};

// Signed exports + retention unlock via the Proof exports add-on. Probe the
// gated endpoint and let the API's 402 payload drive the lock screen — it
// carries the real add-on name, price, and purchase deep-link, so this page
// can never drift from the live catalog.
export default async function CompliancePage() {
  let retention: RetentionPolicy | null = null;
  let org: Organization | null = null;
  let locked: FeatureLockedInfo | null = null;
  try {
    retention = await api.getRetention();
    org = await api.getOrganization().catch(() => null);
  } catch (err) {
    if (err instanceof ApiError && err.code === "feature_locked") locked = asFeatureLocked(err.details);
    else {
      return (
        <>
          <PageHeader title="Compliance" description="Signed records of everything you sent, verifiable by anyone." />
          <ConnectionErrorCard
            message={
              err instanceof ConnectionError || err instanceof ApiError ? err.message : "An unexpected error occurred."
            }
            status={err instanceof ApiError ? err.status : undefined}
          />
        </>
      );
    }
  }

  return (
    <>
      <PageHeader
        title="Compliance"
        description="A signed record of everything you sent, and when, that anyone can verify."
      />

      {locked ? (
        <Reveal>
          <FeatureLocked
            info={locked}
            blurb="Signed compliance exports across any date range, plus automated data retention."
          />
        </Reveal>
      ) : (
        <div className="space-y-6">
          <Reveal className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Signed compliance export</CardTitle>
                <CardDescription>
                  A JSON bundle of every message in the range with its content hash and full delivery audit
                  trail, signed with rootmail&apos;s Ed25519 key.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ExportForm />
              </CardContent>
            </Card>

            <Card className="h-fit lg:col-span-1">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="size-4 text-muted-foreground" />
                  Tamper-evident
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm text-muted-foreground">
                <p>
                  Anyone can verify a bundle hasn&apos;t been altered by posting its <code>bundle</code> and{" "}
                  <code>signature</code> to <code className="font-mono text-xs">/v1/proof/verify</code>.
                </p>
                <p>The signature covers a canonical serialization, so re-ordering or editing any field breaks it.</p>
              </CardContent>
            </Card>
          </Reveal>

          {retention ? (
            <Reveal delay={0.06}>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Clock className="size-4 text-muted-foreground" />
                    Data retention
                  </CardTitle>
                  <CardDescription>
                    Redact or delete messages older than a set window, for data minimization and erasure
                    requests.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <RetentionForm policy={retention} />
                </CardContent>
              </Card>
            </Reveal>
          ) : null}

          {org ? (
            <Reveal delay={0.12}>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Globe2 className="size-4 text-muted-foreground" />
                    Data residency
                  </CardTitle>
                  <CardDescription>
                    Where this organization&apos;s messages, contacts and audit trail are stored and
                    processed.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <p>
                    <span className="font-medium">{REGION_LABELS[org.data_region] ?? org.data_region}</span>{" "}
                    <span className="font-mono text-xs text-muted-foreground">({org.data_region})</span>
                  </p>
                  {/* This used to pitch the "Data residency add-on". That add-on was
                      retired as unsellable (sellable: false — single-region infra
                      can't honour it), so it no longer appears in the catalog and
                      the CTA led nowhere. Say the true thing instead: one region
                      today, and talk to us if you need another. */}
                  <p className="text-muted-foreground">
                    We run a single region today. If you need your data somewhere specific,{" "}
                    <Link href="/contact" className="font-medium text-brass-text hover:underline">
                      talk to us
                    </Link>{" "}
                    and we&apos;ll scope it with you.
                  </p>
                </CardContent>
              </Card>
            </Reveal>
          ) : null}
        </div>
      )}
    </>
  );
}
