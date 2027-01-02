import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CreditCard,
  FileText,
  Megaphone,
  Send,
  Sparkles,
  TriangleAlert,
  Upload,
  Users,
  Zap,
} from "lucide-react";
import { formatUsd } from "@rootmail/core/pricing";
import { Aurora, Fact, Metric } from "@rootmail/design";
import { ChangeFeed } from "@/components/app/change-feed";
import { ConnectionError as ConnectionErrorCard } from "@/components/app/connection-error";
import { Greeting } from "@/components/app/greeting";
import { HeadSheet } from "@/components/app/head-sheet";
import { PageKicker } from "@/components/app/page-kicker";
import { Reveal } from "@/components/app/motion";
import { MessageFlow } from "@/components/app/message-flow";
import { OnboardingChecklist } from "@/components/app/onboarding-checklist";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { loadChanges } from "@/lib/changes";
import { recentWorkspaceActions } from "@/lib/notification-items";
import { dayRoom } from "@/lib/our-setup";
import { api } from "@/lib/rootmail";
import { cn } from "@/lib/utils";
import { RelativeTime } from "@/components/app/local-time";
import { CAMPAIGN_STATUS } from "../campaigns/phase";

// Tolerate a missing number: the dashboard and API deploy separately, so a
// newer page must never white-screen against a field an older API hasn't
// started sending yet.
const fmt = (n: number | undefined | null) => (n ?? 0).toLocaleString("en-US");

/** A funnel figure. The two-arm union is what makes it impossible to render an
 *  inference without the caveat naming its bias — `Metric` requires one. */
type FunnelStat =
  | { value: string; label: string; window: string; method: string; threshold?: string; inferred?: false; caveat?: undefined }
  | { value: string; label: string; window: string; method: string; threshold?: string; inferred: true; caveat: string };
const pct = (n: number) => `${Math.round(n)}%`;

/**
 * Five hardcoded palettes (emerald / lime / amber / orange / red), none of them
 * with a dark counterpart that worked, became three: this system has exactly
 * three signal colours and they mean *witnessed*, *we intervened* and
 * *stopped*. A grade is not a fourth thing; it is a compression of the same
 * numbers, so it borrows their colours or it gets ink.
 */
function gradeTone(grade: string | null): string {
  switch (grade) {
    case "A":
    case "B":
      // Fine is ink. Green is kept for mail that arrived.
      return "bg-foreground/[0.08] text-foreground";
    case "C":
    case "D":
      return "bg-acted-tint text-acted";
    case "F":
      return "bg-stopped-tint text-stopped";
    default:
      return "bg-secondary text-muted-foreground";
  }
}

// The Overview sits ABOVE the wing switcher, so it's the ONE product-wide view:
// shared sending health up top (deliverability + the whole funnel), then each
// wing on its own terms with its own action — never one wing's compose button
// leaking onto the other — then shortcuts, recent activity, and the workspace
// (the product the user is in) with its billing.
// Furniture, not home. Signed-in landing is Mail at /messages.
export default async function OverviewPage() {
  const [meR, billR, anaR, txR, mkR, delR, msgR, listR, tplR, cmpR] = await Promise.allSettled([
    api.me(),
    api.getBilling(),
    api.getAnalytics({ window_days: 30 }),
    api.getAnalytics({ window_days: 30, type: "transactional" }),
    api.getAnalytics({ window_days: 30, type: "marketing" }),
    api.getDeliverability({ window_days: 30 }),
    api.listMessages({ limit: 100 }),
    api.listLists(),
    api.listTemplates(),
    api.listCampaigns(),
  ]);
  // Owner revision: only recent, attributable work earns Overview space.
  // Standing conditions and the full history live behind the notification bell.
  const { changes } = await loadChanges(20);
  const handled = recentWorkspaceActions(changes);
  const ok = <T,>(r: PromiseSettledResult<T>) => (r.status === "fulfilled" ? r.value : null);

  const me = ok(meR);
  if (!me) {
    return <ConnectionErrorCard message="We couldn't load your overview just now." />;
  }

  const billing = ok(billR);
  const analytics = ok(anaR);
  const txStats = ok(txR);
  const mkStats = ok(mkR);
  const deliver = ok(delR);
  const messages = ok(msgR)?.data ?? [];
  const lists = ok(listR)?.data ?? [];
  const templates = ok(tplR)?.data ?? [];
  const campaigns = ok(cmpR)?.data ?? [];

  const firstName = me.user.name?.trim().split(" ")[0] || me.user.email.split("@")[0];
  const workspace = me.active_workspace ?? me.workspaces[0] ?? null;
  const usage = billing?.usage;
  const limits = billing?.limits;
  /** Percent of a limit used; 0 when there is no limit to fill. */
  const share = (n = 0, limit: number | null = null) => (limit ? Math.min(100, Math.round((n / limit) * 100)) : 0);
  const of = (limit: number | null, noun: string) => (limit === null ? `${noun} this month` : `of ${fmt(limit)} ${noun}`);
  const today = (kind: "emails" | "marketing") => {
    const room = billing && dayRoom(billing, kind);
    return room ? { label: room.shared ? "Today, both kinds" : "Today", text: `${fmt(room.used)} of ${fmt(room.limit)} a day`, pct: share(room.used, room.limit), over: room.used >= room.limit } : null;
  };
  // The count above leaves test addresses out, so this one does too.
  const sentCount = analytics?.funnel.sent ?? messages.length;
  const problems = messages.filter((m) => ["bounced", "complained", "failed"].includes(m.status) && !m.to.endsWith("@test.rootmail.dev")).length;
  // Latest 10 — a glance at what's moving, never a page-swallowing table.
  const recent = messages.slice(0, 10);

  // The 30-day journey of ALL your email, as a connected flow — each stage carries
  // its count AND the rate from the stage before, ending in a sender-health chip.
  // Four figures at four identical weights was the industry's founding lie
  // shipped on our own overview: "delivered" is a provider confirmation and
  // "opened" is a tracking pixel firing, and roughly a third of those are a
  // mail client prefetching an image. `Metric` takes a required window and
  // method, and an `inferred` number REQUIRES a caveat naming the bias — so
  // this array cannot be written dishonestly without editing the design
  // package. See docs/design/00-PHILOSOPHY.md §5.3.
  const funnel: FunnelStat[] | null = analytics
    ? [
        { value: fmt(analytics.funnel.sent), label: "sent", window: "30d", method: "api+worker" },
        {
          value: fmt(analytics.funnel.delivered),
          label: "delivered",
          window: "30d",
          method: "provider confirmation",
          threshold: `${pct(analytics.rates.delivery)} of sent`,
        },
        {
          value: fmt(analytics.funnel.opened),
          label: "opened",
          window: "30d",
          method: "tracking pixel",
          inferred: true,
          caveat: "undercounts blocked images, overcounts prefetch",
          threshold: `${pct(analytics.rates.open)} of delivered`,
        },
        {
          value: fmt(analytics.funnel.clicked),
          label: "clicked",
          window: "30d",
          method: "link redirect",
          inferred: true,
          caveat: "a scanner following a link counts as a person",
          threshold: `${pct(analytics.rates.click)} of delivered`,
        },
      ]
    : null;
  const bounceRate = analytics?.rates.bounce ?? 0;

  // Each wing, on its own terms: transactional is metered by send volume, marketing
  // by audience size — so their headline numbers are deliberately different.
  const txSent30 = txStats?.funnel.sent ?? 0;
  const txDelivery = txStats?.rates.delivery ?? 0;
  // Keep the transactional panel's "recent" line to its OWN wing (marketing/sales
  // sends live in the marketing panel), so neither wing borrows the other's data.
  const lastMessage = messages.find((m) => m.type === "transactional") ?? null;

  const mkSent30 = mkStats?.funnel.sent ?? 0;
  const mkOpen = mkStats?.rates.open ?? 0;
  const lastCampaign = campaigns[0] ?? null;

  const usedPct = share(usage?.emails, limits?.emails);
  const mkMonthlyPct = share(usage?.marketing_emails, limits?.marketing_emails);

  const quickActions = [
    { href: "/contacts?add=import", label: "Import people", icon: Upload },
    { href: "/templates/new", label: "Design a template", icon: FileText },
    { href: "/analytics?scope=all", label: "View analytics", icon: BarChart3 },
    { href: "/assistant", label: "Ask the assistant", icon: Sparkles },
  ];

  return (
    <div className="space-y-6">
      <HeadSheet
        className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between"
        light={<Aurora colors={["41 90% 60%", "16 95% 78%", "150 40% 62%"]} alpha={0.28} size="70%" />}
      >
        <div className="relative min-w-0">
          <PageKicker />
          <h1 className="text-[2.125rem] font-semibold leading-[1.08] tracking-[-0.03em] md:text-[2.75rem]">
            <Greeting name={firstName} />
          </h1>
          {/* "This period" is not a window, and the card below it said 30
              days while the billing meters below THAT were a calendar month —
              three periods and one undefined word. A number without a window is
              not a number. */}
          <p className="mt-3 max-w-xl text-base leading-relaxed text-muted-foreground md:text-[1.0625rem]">
            {sentCount === 0 ? (
              <>
                {workspace?.name ?? "Your workspace"} hasn&apos;t sent anything in the last <Fact>30 days</Fact>.
              </>
            ) : (
              <>
                {workspace?.name ?? "Your workspace"} sent <Fact>{fmt(sentCount)}</Fact> {sentCount === 1 ? "message" : "messages"} in the last{" "}
                <Fact>30 days</Fact>.{" "}
                {problems > 0 ? (
                  <>
                    <Fact className="text-stopped">{fmt(problems)}</Fact> of them {problems === 1 ? "needs" : "need"} you.
                  </>
                ) : (
                  <>None of them stopped.</>
                )}
              </>
            )}
          </p>
        </div>
        <Link href="/assistant" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "relative min-h-11 bg-card shadow-e1")}>
          <Sparkles className="size-4" /> Ask the assistant
        </Link>
      </HeadSheet>

      <Suspense fallback={null}>
        <OnboardingChecklist />
      </Suspense>

      {handled.length > 0 ? <section className="rounded-2xl border bg-card p-5 shadow-e1 sm:p-6">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Rootmail acted for {workspace?.name ?? "your workspace"}</h2>
          <Link href="/activity" className="inline-flex items-center gap-1 text-sm hover:underline">
            Activity log <ArrowRight className="size-3.5" />
          </Link>
        </div>
        <p className="mb-4 text-sm text-muted-foreground">Recorded actions on your senders in the last 24 hours.</p>
        <ChangeFeed changes={handled} quiet="" />
      </section> : null}

      {/* Shared sending health — reputation + the whole funnel belong to the
          workspace, not a wing, so they lead. */}
      {/* SENDING HEALTH, AS ONE STATEMENT — not two boxes of numbers.
          The score and the funnel are the same measurement read at two zoom
          levels, so they sit on one band under one rule: the grade, then the
          journey those sends took, then the share that ended badly. Two Cards
          made them look like two unrelated readings you have to reconcile. */}
      <Reveal delay={0.03}>
        <section className="rounded-2xl border bg-card p-5 shadow-e1 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-1">
            <h2 className="text-lg font-semibold">Sending overview <span className="text-sm font-normal text-muted-foreground">· 30 days</span></h2>
            <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Link
                href="/messages?status=bounced"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors duration-interaction ease-interaction",
                  bounceRate > 5
                    ? "border-stopped/40 bg-stopped-tint text-stopped"
                    : bounceRate > 2
                      ? "border-acted/40 bg-acted-tint text-acted"
                      : "text-muted-foreground hover:text-foreground",
                )}
                title="Bounces + spam complaints as a share of everything sent"
              >
                <TriangleAlert className="size-3.5" /> {pct(bounceRate)} bounced / spam
              </Link>
              <Link href="/deliverability" className="text-sm text-brass-text hover:underline">
                Deliverability <ArrowRight className="inline size-3.5" />
              </Link>
              <Link href="/analytics?scope=all" className="text-sm text-brass-text hover:underline">
                Analytics <ArrowRight className="inline size-3.5" />
              </Link>
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 pt-5 sm:grid-cols-2 xl:grid-cols-5">
            {/* The grade, as the first fact on the band rather than its own card. */}
            <Link href="/deliverability" className="flex min-w-0 flex-col items-start gap-3 rounded-xl border bg-secondary/30 p-4 transition-colors hover:bg-secondary/60">
              {deliver && deliver.score != null ? (
                <>
                  <span
                    className={cn(
                      "display-num grid size-9 shrink-0 place-items-center rounded-full text-base",
                      gradeTone(deliver.grade),
                    )}
                  >
                    {deliver.grade ?? "?"}
                  </span>
                  <Metric
                    value={`${deliver.score}/100`}
                    label={deliver.status.replace("_", " ")}
                    window={`${deliver.window_days}d`}
                    method="bounces, complaints and your do-not-send list"
                    threshold={deliver.confidence === "high" ? undefined : `${deliver.confidence} confidence`}
                  />
                </>
              ) : (
                // "A few" is the wrong number and there is a right one: the
                // scorer damps below 20 judged sends and refuses to score with
                // none (packages/core/src/deliverability.ts).
                <span className="max-w-sm text-sm text-muted-foreground">
                  Not enough sending to score yet. Scores start at about <Fact>20</Fact> emails that arrived, bounced or were reported.
                </span>
              )}
            </Link>

            {funnel ? (
              /* Separate cards retain stage order and each metric's evidence. */
              <>
                {funnel.map((s) => (
                    <Link
                      key={s.label}
                      href="/analytics?scope=all"
                      className="min-w-0 rounded-xl border bg-secondary/30 p-4 transition-colors hover:bg-secondary/60"
                    >
                      {s.inferred ? (
                        <Metric
                          value={s.value}
                          label={s.label}
                          window={s.window}
                          method={s.method}
                          threshold={s.threshold}
                          inferred
                          caveat={s.caveat}
                        />
                      ) : (
                        <Metric
                          value={s.value}
                          label={s.label}
                          window={s.window}
                          method={s.method}
                          threshold={s.threshold}
                        />
                      )}
                    </Link>
                ))}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Sent, delivered, opened and clicked show up here once you send.
              </p>
            )}
          </div>

          {deliver?.recommendations?.length ? (
            <p className="mt-4 max-w-3xl text-sm text-muted-foreground">{deliver.recommendations[0]}</p>
          ) : null}
        </section>
      </Reveal>

      {/* The two wings, each self-contained: its own metric, its own compose action,
          its own handoff. Neither borrows the other's buttons. */}
      <Reveal delay={0.08} className="grid gap-4 lg:grid-cols-2">
        {/* No accent colour. The wings used to be violet and amber, and amber
            now means "we intervened" — spending the alarm colour on a noun
            means the day it fires nobody looks up. State outranks navigation
            (docs/design/00-PHILOSOPHY.md §9.7); the wings are told apart by
            their name, their icon and their metric. */}
        <WingCard
          icon={Zap}
          name="Transactional"
          blurb="Receipts, resets and alerts your app sends one person at a time."
          headline={
            usage
              ? {
                  value: fmt(usage.emails),
                  of: of(billing.limits.emails, "emails"),
                  pct: usedPct,
                  over: billing.limits.emails !== null && usage.emails >= billing.limits.emails,
                }
              : null
          }
          secondary={today("emails")}
          headlineEmpty="Usage appears here once you start sending."
          stats={[
            { label: "Delivered", note: "Last 30 days, from provider confirmation", value: txStats ? pct(txDelivery) : "—" },
            { label: "Sent", note: "Last 30 days, counted as we send", value: fmt(txSent30) },
          ]}
          recent={
            lastMessage ? (
              <Link
                href={`/messages/${lastMessage.id}`}
                className="block min-w-0 space-y-2 hover:text-foreground"
              >
                <span className="flex flex-wrap items-center justify-between gap-2"><MessageFlow message={lastMessage} /><span className="shrink-0 text-xs"><RelativeTime iso={lastMessage.created_at} /></span></span>
                <span className="block break-words text-sm font-medium text-foreground">{lastMessage.subject || lastMessage.to}</span>
              </Link>
            ) : null
          }
          primary={{ href: "/messages/new", label: "Send email", icon: Send }}
          analyticsHref="/analytics?scope=transactional"
          openHref="/messages"
        />

        <WingCard
          icon={Megaphone}
          name="Marketing"
          blurb="Campaigns, newsletters and promos you send to an audience."
          headline={
            usage
              ? {
                  value: fmt(usage.marketing_emails),
                  of: of(billing.limits.marketing_emails, "marketing emails"),
                  pct: mkMonthlyPct,
                  over: billing.limits.marketing_emails !== null && usage.marketing_emails >= billing.limits.marketing_emails,
                }
              : null
          }
          secondary={today("marketing")}
          headlineEmpty="Grow an audience to start marketing."
          stats={[
            // An open rate is a tracking pixel firing. It says so, at the same
            // size as the number, forever.
            { label: "Opened, inferred", note: "Last 30 days, from a tracking pixel", value: mkStats ? pct(mkOpen) : "—", inferred: true },
            {
              label: "People",
              note: "In your audiences now",
              value: usage ? `${fmt(usage.people)}${limits?.people ? ` / ${fmt(limits.people)}` : ""}` : fmt(0),
            },
          ]}
          recent={
            lastCampaign ? (
              <Link
                href={`/campaigns/${lastCampaign.id}`}
                className="flex min-w-0 flex-wrap items-center gap-2 hover:text-foreground"
              >
                <Megaphone className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 break-words">{lastCampaign.name}</span>
                <span className="ml-auto shrink-0 text-xs">{CAMPAIGN_STATUS[lastCampaign.status].label}</span>
              </Link>
            ) : null
          }
          primary={{ href: "/campaigns/new", label: "New campaign", icon: Megaphone }}
          analyticsHref="/analytics?scope=marketing"
          openHref="/campaigns"
        />
      </Reveal>

      {/* The owner's requested contained shortcuts, with all destinations intact. */}
      <Reveal delay={0.12} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {quickActions.map((a) => (
          <Link
            key={a.href}
            href={a.href}
            className="flex min-h-16 items-center gap-3 rounded-2xl border bg-card p-4 text-sm font-medium shadow-e1 transition-colors hover:bg-secondary"
          >
            <a.icon className="size-4" /> {a.label}
          </Link>
        ))}
      </Reveal>

      {/* Recent activity + the workspace (the product you're in) with its billing. */}
      <Reveal delay={0.16} className="grid gap-6 lg:grid-cols-3">
        <section className="min-w-0 rounded-2xl border bg-card p-5 shadow-e1 lg:col-span-2">
          <div className="flex items-baseline justify-between gap-2 pb-1">
            <h2 className="text-base font-semibold">Latest messages</h2>
            <Link href="/messages" className="text-sm text-brass-text hover:underline">
              View all <ArrowRight className="inline size-3.5" />
            </Link>
          </div>
          {recent.length === 0 ? (
            <div className="flex flex-col items-center px-4 py-10 text-center">
              {/* Three ghost rows: the shape of what will land here. */}
              <div aria-hidden="true" className="w-full max-w-sm space-y-2">
                {[0.9, 0.7, 0.5].map((o, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-3 rounded-xl border border-dashed border-border bg-well px-3 py-2.5"
                    style={{ opacity: o }}
                  >
                    <span className="size-2 rounded-full bg-foreground/20" />
                    <span className="h-2 flex-1 rounded-full bg-foreground/10" />
                    <span className="h-2 w-10 rounded-full bg-foreground/10" />
                  </div>
                ))}
              </div>
              <p className="mt-5 max-w-sm text-sm text-muted-foreground">
                Your messages show up here, with how far each one got.
              </p>
              <Link href="/messages/new" className={cn(buttonVariants({ size: "sm" }), "mt-4")}>
                <Send className="size-4" /> Send your first email
              </Link>
            </div>
          ) : (
            /* The same object as /messages, at ten rows: the line leads, the
               recipient identifies, the subject is secondary. A four-column
               table here and a register there would be two vocabularies for
               one thing. */
            <ul className="mt-1">
              {recent.map((m) => (
                <li key={m.id} className="border-b border-rule">
                  <Link
                    href={`/messages/${m.id}`}
                    className="-mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg px-2 py-3 transition-colors duration-interaction ease-interaction hover:bg-secondary/40"
                  >
                    <MessageFlow message={m} />
                    <span className="col-start-1 row-start-2 min-w-0 truncate text-sm font-medium">{m.to}</span>
                    <span className="col-span-2 col-start-1 row-start-3 min-w-0 truncate text-sm text-muted-foreground">
                      {m.subject || "(no subject)"}
                    </span>
                    <span
                      className="col-start-2 row-start-1 shrink-0 whitespace-nowrap font-mono text-xs text-muted-foreground"
                      data-fact
                    >
                      <RelativeTime iso={m.created_at} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* The workspace IS the product the user has — so it's titled by its name,
            and carries both the at-a-glance contents and the billing. */}
        <Card className="min-w-0 rounded-2xl shadow-e1">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <CardTitle className="flex min-w-0 items-center gap-2 text-base">
              <span className="truncate">{workspace?.name ?? "Workspace"}</span>
              {workspace?.environment ? (
                <Badge variant={workspace.environment === "test" ? "secondary" : "on"} className="shrink-0">
                  {workspace.environment === "test" ? "Sandbox" : "Live"}
                </Badge>
              ) : null}
            </CardTitle>
            <Link href="/settings" className="text-sm text-brass-text hover:underline">
              Manage
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            <Link
              href="/billing"
              className="-mx-2 flex items-center justify-between rounded-md px-2 py-2 transition-colors hover:bg-secondary/60"
            >
              <span className="flex items-center gap-2 text-sm text-muted-foreground">
                <CreditCard className="size-4" /> Your bill
              </span>
              <span className="flex items-center gap-1 text-sm font-semibold">
                {!billing ? "—" : billing.plan.standing === "custom" ? "Agreed price" : `${formatUsd(billing.bill.cents)} a ${billing.bill.interval}`}
                <ArrowRight className="size-3.5 text-muted-foreground" />
              </span>
            </Link>

            <div className="space-y-1 pt-1">
              <SnapshotRow icon={Users} label="Audiences" value={lists.length} href="/contacts?tab=audiences" />
              <SnapshotRow icon={FileText} label="Templates" value={templates.length} href="/templates" />
              <SnapshotRow
                icon={TriangleAlert}
                label="Delivery problems"
                value={problems}
                href="/messages?status=bounced"
                tone={problems > 0 ? "text-stopped" : undefined}
              />
            </div>
          </CardContent>
        </Card>
      </Reveal>
    </div>
  );
}

type WingStat = { label: string; note: string; value: string; inferred?: boolean };

function WingCard({
  icon: Icon,
  name,
  blurb,
  headline,
  secondary,
  headlineEmpty,
  stats,
  recent,
  primary,
  analyticsHref,
  openHref,
}: {
  icon: typeof Zap;
  name: string;
  blurb: string;
  headline: { value: string; of: string; pct: number; over: boolean } | null;
  /** A slim second meter under the headline (e.g. the marketing DAILY cap). */
  secondary?: { label: string; text: string; pct: number; over: boolean } | null;
  headlineEmpty: string;
  stats: WingStat[];
  recent: React.ReactNode;
  primary: { href: string; label: string; icon: typeof Send };
  analyticsHref: string;
  openHref: string;
}) {
  return (
    <Card className="flex min-w-0 flex-col rounded-2xl shadow-e1">
      <CardContent className="flex min-w-0 flex-1 flex-col gap-4 p-5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-md border text-foreground">
            <Icon className="size-4" />
          </span>
          <div className="min-w-0">
            <Link href={openHref} className="font-semibold hover:underline">
              {name}
            </Link>
            <p className="text-sm leading-relaxed text-muted-foreground">{blurb}</p>
          </div>
        </div>

        {headline ? (
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-3xl font-bold tracking-tight">{headline.value}</span>
              <span className="text-sm text-muted-foreground">{headline.of}</span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-secondary">
              <div
                className={cn(
                  "h-full rounded-full",
                  headline.over ? "bg-stopped" : headline.pct > 80 ? "bg-acted" : "bg-ink",
                )}
                style={{ width: `${headline.pct}%` }}
              />
            </div>
            {secondary ? (
              <div className="mt-2.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{secondary.label}</span>
                  <span className={cn(secondary.over && "font-medium text-stopped")}>
                    {secondary.text}
                  </span>
                </div>
                <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-secondary">
                  <div
                    className={cn(
                      "h-full rounded-full",
                      secondary.over ? "bg-stopped" : secondary.pct > 80 ? "bg-acted" : "bg-ink/60",
                    )}
                    style={{ width: `${secondary.pct}%` }}
                  />
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{headlineEmpty}</p>
        )}

        <div className="grid grid-cols-2 gap-3">
          {stats.map((s) => (
            <div key={s.label} className="rounded-xl bg-muted/50 p-3">
              <div
                className={cn("text-xl font-semibold tabular-nums", s.inferred && "text-ink-muted")}
                data-fact
              >
                {s.value}
              </div>
              <div className="mt-0.5 text-sm font-medium">{s.label}</div>
              <div className="text-xs leading-snug text-muted-foreground">{s.note}</div>
            </div>
          ))}
        </div>

        {recent ? (
          <div className="min-w-0 rounded-xl border bg-secondary/30 p-3 text-sm text-muted-foreground">{recent}</div>
        ) : null}

        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          <Link href={primary.href} className={cn(buttonVariants({ size: "sm" }), "gap-1.5")}>
            <primary.icon className="size-4" /> {primary.label}
          </Link>
          <Link
            href={analyticsHref}
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "gap-1 text-muted-foreground")}
          >
            Analytics <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

function SnapshotRow({
  icon: Icon,
  label,
  value,
  href,
  tone,
}: {
  icon: typeof Users;
  label: string;
  value: number;
  href: string;
  tone?: string;
}) {
  return (
    <Link
      href={href}
      className="-mx-2 flex items-center justify-between rounded-md px-2 py-2 transition-colors hover:bg-secondary/60"
    >
      <span className="flex items-center gap-2 text-sm text-muted-foreground">
        <Icon className="size-4" /> {label}
      </span>
      <span className={cn("text-sm font-semibold", tone)}>{fmt(value)}</span>
    </Link>
  );
}
