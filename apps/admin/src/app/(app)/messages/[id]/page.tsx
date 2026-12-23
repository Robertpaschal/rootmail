import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { adminApi, ApiError } from "@/lib/admin-api";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Message" };

export default async function MessagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let m;
  try {
    m = await adminApi.getMessage(id);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        back={m.organization ? { href: `/orgs/${m.organization.id}`, label: m.organization.name } : { href: "/orgs", label: "Organizations" }}
        title={m.subject}
        badges={
          <>
            <StatusBadge status={m.status} />
            <Badge variant="secondary">{m.type}</Badge>
            {m.sandbox ? <Badge variant="muted">sandbox</Badge> : null}
          </>
        }
        meta={m.id}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader>
          <CardTitle>Delivery</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <Row label="To">{m.to}</Row>
          <Row label="From">
            {m.from.name ? `${m.from.name} <${m.from.email}>` : m.from.email}
          </Row>
          <Row label="Reply-To">{m.reply_to ?? <span className="text-muted-foreground">Not set</span>}</Row>
          <Row label="Provider">
            {m.provider ?? <span className="text-muted-foreground">Not handed over yet</span>}
            {m.provider_message_id ? (
              <span className="font-mono text-xs"> · {m.provider_message_id}</span>
            ) : null}
          </Row>
          <Row label="Created">{formatDateTime(m.created_at)}</Row>
          {m.error ? (
            <Row label="Error">
              <span className="text-destructive">{m.error}</span>
            </Row>
          ) : null}
          <Row label="Content hash">
            {m.content_hash ? (
              <span className="inline-flex items-center gap-1.5 font-mono text-xs">
                <ShieldCheck className="size-3.5 text-witnessed" />
                {m.content_hash}
              </span>
            ) : (
              <span className="text-muted-foreground">No proof bundle</span>
            )}
          </Row>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Audit trail</CardTitle>
        </CardHeader>
        <CardContent>
          {m.audit.length === 0 ? (
            <p className="rounded-2xl bg-foreground/[0.04] px-4 py-6 text-center text-sm text-muted-foreground">Every step this message takes is recorded here.</p>
          ) : (
            <ol className="relative space-y-4 pl-6 before:absolute before:inset-y-1 before:left-[0.3rem] before:w-px before:bg-rule">
              {m.audit.map((a, i) => (
                <li key={`${a.event}-${i}`} className="relative">
                  <span className="absolute -left-[1.4rem] top-1.5 size-2.5 rounded-full bg-brass shadow-[0_0_0_4px_hsl(var(--card))]" />
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{a.event}</span>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(a.timestamp)}
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {a.actor}
                    {a.ip ? ` · ${a.ip}` : ""}
                    {a.provider ? ` · ${a.provider}` : ""}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
      <span className="w-32 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 break-words">{children}</span>
    </div>
  );
}
