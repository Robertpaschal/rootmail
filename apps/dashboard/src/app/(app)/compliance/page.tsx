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

// Exports and retention are the Compliance pack. The API's refusal carries its
// name, price and link, so this page can't disagree with the price list.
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
          <PageHeader title="Compliance" description="A signed record of everything you sent, and when, that anyone can check." />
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
        description="A signed record of everything you sent, and when, that anyone can check."
      />

      {locked ? (
        <Reveal>
          <FeatureLocked info={locked} />
        </Reveal>
      ) : (
        <div className="space-y-6">
          <Reveal className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Signed export</CardTitle>
                <CardDescription>
                  One file of every email between two dates and what happened to each, signed by Rootmail.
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
                  Anyone can check it
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm text-muted-foreground">
                <p>Change one letter of the file and the signature no longer fits.</p>
                <p>
                  Your developer can check one with{" "}
                  <Link href="/docs/compliance" className="font-medium text-brass-text hover:underline">
                    the steps in the docs
                  </Link>
                  .
                </p>
              </CardContent>
            </Card>
          </Reveal>

          {retention ? (
            <Reveal delay={0.06}>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Clock className="size-4 text-muted-foreground" />
                    How long mail is kept
                  </CardTitle>
                  <CardDescription>
                    Empty or delete old messages on a schedule you set.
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
                    Where your data lives
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <p>
                    <span className="font-medium">{REGION_LABELS[org.data_region] ?? org.data_region}</span>
                  </p>
                  <p className="text-muted-foreground">
                    That&apos;s the only place today. If you need somewhere else,{" "}
                    <Link href="/contact" className="font-medium text-brass-text hover:underline">
                      tell us
                    </Link>
                    .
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
