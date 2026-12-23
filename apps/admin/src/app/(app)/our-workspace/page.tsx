import type { Metadata } from "next";
import { AlertTriangle, Inbox, Mail, ShieldOff, Users } from "lucide-react";
import { OpenDoor } from "./open-door";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { Badge } from "@/components/ui/badge";
import { adminApi } from "@/lib/admin-api";
import type { InternalSummary } from "@/lib/types";
import { timeAgo } from "@/lib/format";

export const metadata: Metadata = { title: "Our workspace" };
export const dynamic = "force-dynamic";

/**
 * rootmail's own rootmail account.
 *
 * We sell a product for reaching customers by email, and for a long time
 * reached our own customers with something else — a bespoke sender bolted onto
 * this console, invisible to our own deliverability page, unable to receive a
 * reply. That is the sharpest version of not trusting your own product.
 *
 * So: we are a tenant of ourselves. The numbers below are read from our own
 * workspace with the same tables that answer a customer's dashboard, and every
 * ACTION is a door into the real product. Nothing here is a staff-only
 * capability. If reaching our customers is awkward, it is awkward for everyone
 * paying us, and we will feel it first.
 */

const KIND_LABEL: Record<string, string> = {
  security: "Security",
  transactional: "Account",
  marketing: "Marketing",
};

export default async function OurWorkspacePage() {
  let s: InternalSummary | null = null;
  let error = "";
  try {
    s = await adminApi.internalSummary();
  } catch (e) {
    error = e instanceof Error ? e.message : "Couldn't read our workspace.";
  }

  const bad = (s?.sends_30d.bounced ?? 0) + (s?.sends_30d.complained ?? 0);
  const total = s?.sends_30d.total ?? 0;
  const badRate = total > 0 ? (bad / total) * 100 : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Our workspace"
        description="Our own customer email runs in a regular rootmail workspace, managed in the dashboard."
        actions={<OpenDoor compact />}
      >
        {s ? (
          <div className="rise grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              icon={Users}
              label="customers reachable"
              value={s.audience.active.toLocaleString()}
              window="now"
              method="our contacts"
              caveat={
                s.audience.total !== s.audience.active
                  ? `${(s.audience.total - s.audience.active).toLocaleString()} unsubscribed or bounced`
                  : undefined
              }
            />
            <StatCard
              icon={Mail}
              label="sent to them"
              value={total.toLocaleString()}
              window="30d"
              method="our workspace"
              threshold={`${s.sends_30d.sent.toLocaleString()} delivered`}
              caveat={
                s.sends_30d.tests > 0
                  ? `${s.sends_30d.tests.toLocaleString()} test ${s.sends_30d.tests === 1 ? "send" : "sends"} excluded`
                  : undefined
              }
            />
            <StatCard
              icon={AlertTriangle}
              label="bounced or complained"
              value={bad.toLocaleString()}
              window="30d"
              method="provider feedback"
              threshold={total > 0 ? `${badRate.toFixed(1)}% of real sends · throttled at 2%` : "nothing sent yet"}
            />
            <StatCard
              icon={Inbox}
              label="replies waiting"
              value={s.open_threads.toLocaleString()}
              window="now"
              method="our inbox"
              threshold={s.open_threads > 0 ? "open threads" : "nothing unanswered"}
            />
          </div>
        ) : null}
      </PageHeader>

      {error ? (
        <p role="alert" className="rounded-2xl border border-destructive/30 bg-stopped-tint px-4 py-3 text-sm text-stopped">
          {error}
        </p>
      ) : s ? (
        <>

          {/* We hold customers to CAN-SPAM. The address is left empty rather
              than invented, so this is the nudge that gets a real one in. */}
          {!s.postal_address ? (
            <div className="flex items-start gap-3 rounded-2xl border border-brass/30 bg-brass-tint p-4">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-brass-text" />
              <p className="text-sm text-foreground">
                <span className="font-medium">Our marketing footers have no postal address.</span>{" "}
                CAN-SPAM requires one on commercial email, the same rule we enforce for every
                customer. Add rootmail&apos;s real address in the dashboard under Settings →
                Business.
              </p>
            </div>
          ) : null}

          {/* The bounce rate that matters is our own. Say it where staff look. */}
          {badRate >= 2 ? (
            <div className="flex items-start gap-3 rounded-2xl border border-destructive/30 bg-stopped-tint p-4">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
              <p className="text-sm text-destructive">
                <span className="font-medium">Our own bounce and complaint rate is {badRate.toFixed(1)}%.</span>{" "}
                Above 2%, mailbox providers start throttling. Open Deliverability below.
              </p>
            </div>
          ) : null}

          <section className="space-y-3">
            <div>
              <h2 className="panel-title">Do it in the product</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Opens the dashboard signed in as rootmail.
              </p>
            </div>
            <OpenDoor />
          </section>

          <section className="panel overflow-hidden">
            <header className="panel-head">
              <h2 className="panel-title">Last sent</h2>
              <span className="text-xs text-muted-foreground">
                {s.suppressed.toLocaleString()} address{s.suppressed === 1 ? "" : "es"} suppressed
              </span>
            </header>
            {s.recent.length === 0 ? (
              <p className="mx-4 mb-4 rounded-2xl bg-foreground/[0.04] px-4 py-8 text-center text-sm text-muted-foreground">
                Our first email to a customer from this workspace lands here.
              </p>
            ) : (
              <ul className="ruled-rows">
                {s.recent.map((m) => (
                  <li key={m.id} className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                    {m.status === "suppressed" ? (
                      <ShieldOff className="size-3.5 shrink-0 text-acted" />
                    ) : (
                      <Mail className="size-3.5 shrink-0 text-ink-muted/60" />
                    )}
                    <span className="min-w-0 flex-1 truncate text-sm">{m.subject}</span>
                    <span className="hidden max-w-[16rem] truncate font-mono text-xs text-ink-muted sm:block">
                      {m.to_email}
                    </span>
                    {m.kind ? (
                      <Badge variant="muted" className="shrink-0 text-[12px]">
                        {KIND_LABEL[m.kind] ?? m.kind}
                      </Badge>
                    ) : null}
                    <span className="shrink-0">
                      <StatusBadge status={m.status} />
                    </span>
                    <time className="shrink-0 font-mono text-xs text-ink-muted">
                      {timeAgo(m.created_at)}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
