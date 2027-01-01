import type { Metadata } from "next";
import { ActionForm } from "@/components/app/action-form";
import { notFound } from "next/navigation";
import { Trash2 } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { LocalTime } from "@/components/app/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ApiError, api } from "@/lib/rootmail";
import { campaignGaps } from "@/lib/campaign-gaps";
import type { Campaign, CampaignAnalytics, CampaignPreviewRecipient, CampaignRecipient } from "@/lib/types";
import { deleteCampaign } from "../actions";
import { CampaignLive } from "./campaign-live";
import { PreFlight } from "./pre-flight";
import { FollowUp } from "./follow-up";
import { CampaignJourney, LaunchPanel, type Blocker } from "./launch";
import { CAMPAIGN_STATUS, notYetSent, phaseFor } from "../phase";
import { getClientContext } from "@/lib/client-context";

export const metadata: Metadata = { title: "Campaign" };

// The campaign as a live record: what it is (facts) + what's happening across the
// whole audience (CampaignLive — status, funnel, per-recipient engagement, live).
export default async function CampaignDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let campaign: Campaign;
  try {
    campaign = await api.getCampaign(id);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }
  const open = notYetSent(campaign);
  const [analytics, recipientsRes, sendersRes, sequencesRes, org, access, client, previewRes] = await Promise.all([
    api.campaignAnalytics(id).catch(() => null as CampaignAnalytics | null),
    api.campaignRecipients(id, { limit: 100 }).catch(() => ({ data: [] as CampaignRecipient[], total: 0 })),
    api.listSenders().catch(() => ({ data: [] })),
    api.listSequences().catch(() => ({ data: [] })),
    open ? api.getOrganization().catch(() => null) : null,
    open ? api.sendingAccess().catch(() => null) : null,
    getClientContext(),
    // Pre-flight only matters before it goes out — afterwards, the real messages
    // are the record and CampaignLive shows them.
    open
      ? api.campaignPreview(id, 25).catch(() => ({ data: [] as CampaignPreviewRecipient[], total: 0 }))
      : Promise.resolve({ data: [] as CampaignPreviewRecipient[], total: 0 }),
  ]);

  // The address the campaign sends from (and replies go to): its own, else the
  // client's domain it belongs to, else the org's default verified sender.
  const verified = sendersRes.data.filter((s) => s.status === "verified");
  const def = verified.find((s) => s.is_default) ?? verified[0];
  const ownFrom =
    campaign.from_email ??
    (client.active
      ? client.active.status === "verified"
        ? `no-reply@${client.active.sending_domain}`
        : null
      : def
        ? def.display_name
          ? `${def.display_name} <${def.email}>`
          : def.email
        : null);
  const fromLabel = ownFrom ?? "an address you haven't set up yet";
  const replyLabel = org?.reply_mode === "own_mailbox" ? (def?.email ?? "your mailbox") : "your Rootmail inbox";

  // What still stands between this draft and a send: everything the API would
  // refuse, named before anyone presses, with the fix beside it.
  const audienceSize = previewRes.total ?? previewRes.data.length;
  const blockers: Blocker[] = [];
  if (!campaign.list_id) {
    blockers.push({ what: "No audience chosen.", fix: { href: "/campaigns/new", label: "Start again with one" } });
  }
  if (!campaign.template_id) {
    blockers.push({ what: "This campaign has no email in it yet.", fix: { href: "/campaigns/new", label: "Start again with one" } });
  }
  if (!ownFrom) {
    blockers.push(
      client.active
        ? { what: `${client.active.sending_domain} isn't verified yet.`, fix: { href: `/sub-tenants/${client.active.id}`, label: "Verify it" } }
        : { what: "You have no address to send from yet.", fix: { href: "/settings/sender", label: "Set one up" } },
    );
  }
  if (org && !org.postal_address?.trim()) {
    blockers.push({ what: "Marketing email has to carry your business's postal address. Add it once and it goes on every campaign.", fix: "postal-address" });
  }
  // On Rootmail's own setup, mail only reaches inboxes that have confirmed.
  if (access?.required && !access.sandbox && !access.verification_unavailable) {
    const confirmed = new Set(access.data.filter((r) => r.status === "verified").map((r) => r.email.toLowerCase()));
    const waiting = previewRes.data.filter((r) => !confirmed.has(r.email.toLowerCase())).length;
    if (waiting > 0) {
      const more = audienceSize > previewRes.data.length ? ` of the first ${previewRes.data.length}` : "";
      blockers.push({
        what: `${waiting}${more} ${waiting === 1 && !more ? "person hasn't" : "people haven't"} confirmed their inbox. For now, Rootmail's setup only sends to inboxes that have.`,
        fix: { href: "/testing#test-inboxes", label: "Confirm inboxes" },
      });
    }
  }

  for (const gap of campaignGaps(previewRes.data, audienceSize)) {
    blockers.push({ what: gap.what, fix: { href: `/templates/${campaign.template_id}`, label: "Edit the email" } });
  }

  const facts: [string, string][] = [
    ["Subject", campaign.subject ?? "the template's subject"],
    ["From", fromLabel],
    ["Replies go to", replyLabel],
    ["Audience", campaign.segment_tag ? `contacts tagged “${campaign.segment_tag}”` : "everyone on the list"],
  ];

  return (
    <>
      <PageHeader
        title={campaign.name}
        backHref="/campaigns"
        backLabel="Campaigns"
        // Sending moved into the LaunchPanel below: it needs the audience count,
        // the readiness checks and a confirm step, none of which fit a header
        // button that was always enabled and reported nothing.
        actions={
          <div className="flex items-center gap-2">
            <ActionForm action={deleteCampaign} confirm={{ title: `Delete “${campaign.name}”?`, body: "Emails it has already sent stay in Messages. One that hasn't gone out won't.", action: "Delete campaign" }}>
              <input type="hidden" name="id" value={campaign.id} />
              <Button type="submit" variant="ghost" size="sm" aria-label={`Delete ${campaign.name}`} className="text-muted-foreground hover:text-destructive">
                <Trash2 className="size-4" />
              </Button>
            </ActionForm>
          </div>
        }
      />

      <CampaignJourney phase={phaseFor(campaign)} />

      {/* Before it goes: is it ready, who does it reach, and say so out loud. */}
      {open ? (
        <LaunchPanel
          campaignId={campaign.id}
          audienceSize={audienceSize}
          fromLabel={fromLabel}
          blockers={blockers}
          scheduledAt={campaign.status === "scheduled" ? campaign.scheduled_at : null}
          cancelled={campaign.status === "cancelled"}
        />
      ) : null}

      {/* What it is — the facts, compact. */}
      <Card className="mb-6">
        <CardContent className="p-4">
          <div className="mb-3 flex items-center gap-2">
            <Badge variant={CAMPAIGN_STATUS[campaign.status].badge}>{CAMPAIGN_STATUS[campaign.status].label}</Badge>
            <span className="text-xs text-muted-foreground">
              Created <LocalTime iso={campaign.created_at} />
              {campaign.sent_at ? <> · {campaign.status === "cancelled" ? "stopped" : "sent"} <LocalTime iso={campaign.sent_at} /></> : null}
            </span>
          </div>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
            {facts.map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-3 py-0.5">
                <dt className="shrink-0 text-xs text-muted-foreground">{k}</dt>
                <dd className="min-w-0 text-right [overflow-wrap:anywhere] text-sm font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          {campaign.variants.length > 0 ? (
            <div className="mt-3 border-t pt-3">
              <p className="mb-1.5 text-xs font-semibold text-muted-foreground">A/B variants (first matching tag wins)</p>
              <ul className="space-y-1 text-xs text-muted-foreground">
                {campaign.variants.map((v, i) => (
                  <li key={i}>
                    tagged <span className="font-medium text-foreground">“{v.tag}”</span> → their own template
                    {v.subject ? <> · subject “{v.subject}”</> : null}
                  </li>
                ))}
                <li>everyone else → the base message</li>
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Before it goes: read each person's actual copy. */}
      {open ? (
        <PreFlight campaignId={campaign.id} canEdit={campaign.status !== "cancelled"} recipients={previewRes.data} total={previewRes.total} fromLabel={fromLabel} />
      ) : null}

      {/* What's happening — live status, funnel, and per-recipient engagement. */}
      <CampaignLive
        initial={{
          campaign,
          analytics,
          recipients: recipientsRes.data,
          total: recipientsRes.total ?? recipientsRes.data.length,
        }}
      />

      {/* Turn the send into a nurture — enroll engaged (or cold) people into a sequence. */}
      {campaign.status === "sent" ? (
        <div className="mt-6">
          <FollowUp campaignId={campaign.id} sequences={sequencesRes.data.map((s) => ({ id: s.id, name: s.name }))} />
        </div>
      ) : null}
    </>
  );
}
