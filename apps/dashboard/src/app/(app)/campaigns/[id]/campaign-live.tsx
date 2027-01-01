"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Eye,
  Loader2,
  MousePointerClick,
  RefreshCw,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cancelCampaign, refreshCampaign } from "../actions";
import { askConfirm } from "@/components/app/ask-dialog";
import { Button } from "@/components/ui/button";
import { FunnelCard } from "@/components/app/funnel-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Campaign, CampaignAnalytics, CampaignRecipient } from "@/lib/types";
import { LocalTime, RelativeTime } from "@/components/app/local-time";

// The campaign as a live record: while it's sending, the progress band + recipient
// rows update on their own; once sent, opens and clicks keep trickling in (SES
// reports them asynchronously), so we keep polling for a few minutes and offer a
// manual refresh after. Deliberately NOT the single-message journey — each row
// links out to that; here it's the whole audience at a glance.

type RecipTone = "click" | "open" | "delivered" | "sent" | "bad" | "muted";
const RECIP_META: Record<string, { label: string; tone: RecipTone }> = {
  clicked: { label: "Clicked", tone: "click" },
  opened: { label: "Opened", tone: "open" },
  delivered: { label: "Delivered", tone: "delivered" },
  sent: { label: "Sent", tone: "sent" },
  queued: { label: "Queued", tone: "sent" },
  sending: { label: "Sending", tone: "sent" },
  bounced: { label: "Bounced", tone: "bad" },
  complained: { label: "Spam", tone: "bad" },
  failed: { label: "Failed", tone: "bad" },
  suppressed: { label: "Not sent", tone: "muted" },
};
const TONE_BADGE: Record<RecipTone, "success" | "secondary" | "warning" | "destructive" | "muted" | "outline"> = {
  // Opens and clicks are INFERRED. They used to be "success" while `delivered`
  // was only "secondary", so a guess rendered louder than the thing a provider
  // actually confirmed — the ranking was upside down.
  click: "outline",
  open: "outline",
  delivered: "success",
  sent: "outline",
  bad: "destructive",
  muted: "muted",
};

function shortUrl(u: string): string {
  try {
    const url = new URL(u);
    const p = url.pathname === "/" ? "" : url.pathname;
    return `${url.hostname}${p}`.replace(/\/$/, "");
  } catch {
    return u;
  }
}

interface LiveData {
  campaign: Campaign;
  analytics: CampaignAnalytics | null;
  recipients: CampaignRecipient[];
  total: number;
}

export function CampaignLive({ initial }: { initial: LiveData }) {
  const [data, setData] = useState<LiveData>(initial);
  const [polling, setPolling] = useState(false);
  const sentPollsRef = useRef(0);
  const { campaign, analytics, recipients, total } = data;

  // Pressing Send re-renders the page around this panel with a new status; take
  // it, or the panel would sit on "draft" until someone reloads.
  useEffect(() => setData(initial), [initial.campaign.status]); // eslint-disable-line react-hooks/exhaustive-deps
  // And the other way: when the last one goes, the rest of the page should say so.
  const router = useRouter();
  useEffect(() => {
    if (campaign.status !== initial.campaign.status) router.refresh();
  }, [campaign.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const poll = useCallback(async () => {
    setPolling(true);
    const res = await refreshCampaign(initial.campaign.id, 100);
    setPolling(false);
    if (res.campaign) {
      setData({
        campaign: res.campaign,
        analytics: res.analytics ?? null,
        recipients: res.recipients ?? [],
        total: res.total ?? 0,
      });
    }
  }, [initial.campaign.id]);

  // Auto-refresh: fast while sending; a slower, capped window after sent so early
  // opens/clicks appear without polling forever.
  useEffect(() => {
    if (campaign.status === "sending") {
      const t = setInterval(poll, 3000);
      return () => clearInterval(t);
    }
    if (campaign.status === "sent" && sentPollsRef.current < 20) {
      const t = setInterval(() => {
        sentPollsRef.current += 1;
        poll();
      }, 12000);
      return () => clearInterval(t);
    }
    return undefined;
  }, [campaign.status, poll]);

  const [stopping, startStop] = useTransition();
  const stop = async () => {
    const yes = await askConfirm({
      title: "Stop this campaign?",
      body: "It stops within a few seconds. Anyone it has already gone to keeps it, and it can't be started again.",
      action: "Stop sending",
      danger: true,
    });
    if (!yes) return;
    startStop(async () => {
      const res = await cancelCampaign(campaign.id);
      if (res.error) toast.error(res.error);
      await poll();
    });
  };

  const s = campaign.stats;
  const recipients_total = s.recipients || total || 0;
  const live = campaign.status === "sending" || (campaign.status === "sent" && sentPollsRef.current < 20);

  return (
    <div className="space-y-6">
      {/* Status band — the headline state of the send. */}
      {campaign.status === "sending" ? (
        <Card>
          <CardContent className="p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Loader2 className="size-4 animate-spin text-brass-text" />
              <p className="font-medium">Sending…</p>
              <span className="text-sm text-muted-foreground">
                {s.sent.toLocaleString("en-US")} of {recipients_total.toLocaleString("en-US")} sent
                {s.suppressed ? ` · ${s.suppressed} skipped` : ""}
              </span>
              <Button size="sm" variant="outline" className="ml-auto" disabled={stopping} onClick={stop}>
                {stopping ? <Loader2 className="animate-spin" /> : null}
                {stopping ? "Stopping…" : "Stop sending"}
              </Button>
            </div>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${recipients_total ? Math.min(100, Math.round(((s.sent + s.suppressed) / recipients_total) * 100)) : 0}%` }}
              />
            </div>
          </CardContent>
        </Card>
      ) : campaign.status === "cancelled" && campaign.sent_at ? (
        <Card>
          <CardContent className="p-5">
            <p className="font-medium">You stopped this campaign</p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {s.sent.toLocaleString("en-US")} of {recipients_total.toLocaleString("en-US")} had already gone. Nobody else gets it. To reach the rest,
              make a new campaign for them.
            </p>
          </CardContent>
        </Card>
      ) : null}

      {/* Engagement funnel — live for the first few minutes after send. */}
      {campaign.status === "sending" || campaign.sent_at ? (
        <FunnelCard
          stats={analytics ?? { total: 0, by_status: {}, funnel: { sent: 0, delivered: 0, opened: 0, clicked: 0 }, rates: { delivery: 0, open: 0, click: 0, click_to_open: 0, bounce: 0 } }}
          title="Engagement"
        >
          <div className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              {live ? (
                <><span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-brass opacity-75" /><span className="relative inline-flex size-2 rounded-full bg-brass" /></span> Live</>
              ) : (
                "Opens and clicks are reported by mailbox providers over time."
              )}
            </span>
            <button type="button" onClick={poll} disabled={polling} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 font-medium hover:bg-accent disabled:opacity-60">
              {polling ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />} Refresh
            </button>
          </div>
        </FunnelCard>
      ) : null}

      {/* Per-recipient engagement — who got it and exactly what they did. */}
      {recipients.length > 0 ? (
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-base">Recipients</CardTitle>
            <span className="text-xs text-muted-foreground">
              {total > recipients.length ? `Showing ${recipients.length} of ${total.toLocaleString("en-US")}` : `${total.toLocaleString("en-US")} ${total === 1 ? "person" : "people"}`} · most engaged first
            </span>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y">
              {recipients.map((r) => {
                // Opens/clicks are engagement, not a status — reflect the furthest
                // the person got: clicked > opened > their delivery status.
                const effective = r.clicked_at ? "clicked" : r.opened_at ? "opened" : r.status;
                const meta = RECIP_META[effective] ?? { label: r.status, tone: "muted" as RecipTone };
                return (
                  <li key={r.message_id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm">
                    <span className="min-w-0 flex-1">
                      <Link href={`/messages/${r.message_id}`} className="font-medium hover:underline">
                        {r.name ? `${r.name}` : r.email}
                      </Link>
                      {r.name ? <span className="ml-2 text-xs text-muted-foreground">{r.email}</span> : null}
                    </span>

                    {/* What they did — the engagement story for this person. */}
                    <span className="flex items-center gap-3 text-xs text-muted-foreground">
                      {r.clicked_at ? (
                        <span className="flex items-center gap-1" title={r.clicked_url ?? undefined}>
                          <MousePointerClick className="size-3.5" />
                          {r.clicked_url ? shortUrl(r.clicked_url) : "clicked"} · <RelativeTime iso={r.clicked_at} />
                        </span>
                      ) : r.opened_at ? (
                        <span className="flex items-center gap-1 text-muted-foreground">
                          <Eye className="size-3.5" /> opened · <RelativeTime iso={r.opened_at} />
                        </span>
                      ) : null}
                    </span>

                    <Badge variant={TONE_BADGE[meta.tone]} className="shrink-0">{meta.label}</Badge>
                    <Link href={`/messages/${r.message_id}`} className="shrink-0 text-muted-foreground hover:text-foreground" aria-label="Open message">
                      <ArrowUpRight className="size-4" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      ) : campaign.status === "sent" ? (
        <Card>
          <CardContent className="p-6 text-center text-sm text-muted-foreground">No recipients recorded for this send.</CardContent>
        </Card>
      ) : null}
    </div>
  );
}
