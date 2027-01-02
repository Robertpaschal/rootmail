import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Building2, CreditCard, Download, Sparkles, Users } from "lucide-react";
import { emailCents, EMAILS_PER_BLOCK, formatUsd, FREE_LIMITS, PAID } from "@rootmail/core/pricing";
import { BetaQuotaNote } from "@/components/app/beta-preview-note";
import { ConnectionError as ConnectionErrorCard } from "@/components/app/connection-error";
import { LocalTime } from "@/components/app/local-time";
import { PageHeader } from "@/components/app/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { dayRoom, ourSetupToday } from "@/lib/our-setup";
import { ApiError, ConnectionError, api } from "@/lib/rootmail";
import type { Billing, Invoice } from "@/lib/types";
import { cn } from "@/lib/utils";
import { KeepPlanButton } from "./keep-plan-button";
import { Crowd, EmailBlocks, Level } from "./plan-pictures";
import { Receipt } from "./receipt";
import { SpendingLimit } from "./spending-limit";

const num = (n: number) => n.toLocaleString("en-US");

export default async function BillingPage() {
  let billing: Billing;
  try {
    billing = await api.getBilling();
  } catch (err) {
    const known = err instanceof ConnectionError || err instanceof ApiError;
    return (
      <>
        <PageHeader title="Plan & usage" />
        <ConnectionErrorCard
          message={known ? err.message : "Something went wrong on our side."}
          status={err instanceof ApiError ? err.status : undefined}
        />
      </>
    );
  }
  const { plan, limits, usage, bill } = billing;
  const invoices = billing.has_card ? await api.getInvoices().then((r) => r.data).catch(() => []) : [];
  const agreed = plan.standing === "custom";

  return (
    <>
      {plan.standing === "beta" ? <BetaQuotaNote /> : null}
      <PageHeader
        title="Plan & usage"
        description={describe(billing)}
        actions={
          <Link href={agreed ? "/contact" : "/billing/change"} className={cn(buttonVariants(), "w-full sm:w-auto")}>
            {agreed ? "Talk to us" : plan.paid ? "Change plan" : plan.standing === "beta" ? "See plans" : "Get more"}
          </Link>
        }
      />
      <Notices plan={plan} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6">
        <div className="space-y-5 lg:order-1 order-2">
          <EmailsCard billing={billing} />
          <PeopleCard billing={billing} />
          <div className="grid gap-3 sm:grid-cols-3 sm:gap-5">
            <SmallMeter
              icon={<Building2 className="size-4" />}
              name="Clients"
              used={usage.clients}
              limit={plan.paid ? null : limits.clients}
              note={plan.paid ? `${PAID.clientsIncluded} included, then $1 each` : "Each with its own domain"}
              href="/sub-tenants"
            />
            <SmallMeter
              icon={<Users className="size-4" />}
              name="Team"
              used={usage.members}
              limit={plan.paid ? null : limits.members}
              note={plan.paid ? "Add as many as you need" : "People who can sign in"}
              href="/members"
            />
            <SmallMeter
              icon={<Sparkles className="size-4" />}
              name="Assistant"
              used={usage.assistant_questions}
              limit={limits.assistant_questions}
              note="Questions this month"
              href="/assistant"
            />
          </div>
          {invoices.length ? <Invoices rows={invoices} /> : null}
        </div>

        <div className="space-y-5 lg:order-2 order-1">
          <Receipt
            title={
              plan.pending ? (
                <>
                  Your plan until <LocalTime iso={plan.pending.starts_at} mode="date" />
                </>
              ) : plan.renews_at && bill.cents > 0 ? (
                <>
                  Next bill, <LocalTime iso={plan.renews_at} mode="date" />
                </>
              ) : (
                "Your bill"
              )
            }
            lines={bill.lines}
            cents={bill.cents}
            interval={bill.interval}
            empty={agreed ? "The price we agreed with you is on your invoices." : "Free for as long as you like. No card needed."}
          >
            {usage.extra_emails > 0 ? (
              <p className="rounded-xl bg-acted-tint px-3 py-2 text-sm">
                Plus {formatUsd(usage.extra_cents)} so far for {num(usage.extra_emails)} extra emails.
              </p>
            ) : null}
            {billing.has_card ? (
              <a href="/billing/card" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-4 w-full")}>
                <CreditCard className="mr-2 size-4" /> Change card
              </a>
            ) : null}
          </Receipt>
          {plan.standing === "free" ? <NextStep paced={limits.daily_reason === "free"} /> : null}
          {plan.blocks > 0 ? (
            <Card id="spending-limit" className="scroll-mt-24 p-5 sm:p-6">
              <h2 className="font-semibold tracking-tight">Extra emails</h2>
              <p className="mb-4 mt-1 text-sm text-muted-foreground">Mail keeps going when a month runs over, up to a limit you set.</p>
              <SpendingLimit
                cents={billing.spending_limit.cents}
                defaultCents={billing.spending_limit.default_cents}
                isDefault={billing.spending_limit.is_default}
              />
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}

/** What the smallest paid plan changes, beside what Free gives. */
function NextStep({ paced }: { paced: boolean }) {
  const rows = [
    ["Emails a month", num(FREE_LIMITS.emails), num(EMAILS_PER_BLOCK)],
    // No plan lifts what Rootmail's setup takes yet, and their own provider has no
    // daily number here, so this is only for an account on Free's own pace.
    ...(!paced ? [] : [["Emails a day", num(FREE_LIMITS.emailsPerDay ?? 0), num(PAID.newAccountEmailsPerDayPerBlock)]]),
    ["Clients", num(FREE_LIMITS.clients), num(PAID.clientsIncluded)],
    ["Team", num(FREE_LIMITS.members), "Everyone"],
  ];
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="text-lg font-semibold tracking-tight">Paid starts at {formatUsd(emailCents(1))} a month</h2>
      <ul className="mt-4 space-y-1.5">
        {rows.map(([name, free, paid]) => (
          <li key={name} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 text-sm">
            <span className="text-muted-foreground">{name}</span>
            <span className="tabular-nums text-muted-foreground">{free}</span>
            <ArrowRight className="size-3.5 text-muted-foreground" aria-label="becomes" />
            <span className="min-w-[5.25rem] rounded-full bg-brass-tint px-2.5 py-1 text-center font-medium tabular-nums">{paid}</span>
          </li>
        ))}
      </ul>
      <Link href={`/billing/change?emails=${EMAILS_PER_BLOCK}`} className={cn(buttonVariants({ variant: "outline" }), "mt-5 w-full")}>
        Size your plan
      </Link>
    </Card>
  );
}

function describe({ plan, limits }: Billing): string {
  switch (plan.standing) {
    case "internal":
      return "Rootmail's own account. Everything is counted and nothing is limited.";
    case "beta":
      return "You're testing Rootmail, so every feature is open and nothing is billed.";
    case "custom":
      return "You're on a price we agreed with you.";
    case "late":
      return "You're on Free limits until your payment goes through.";
    case "paid":
      return plan.route === "own" ? "You're on Paid, sending through your own email account." : "You're on Paid.";
    default:
      return `You're on Free, with ${num(limits.emails ?? 0)} emails a month.`;
  }
}

function Notices({ plan }: { plan: Billing["plan"] }) {
  if (plan.late) {
    return (
      <div role="status" className="mb-5 flex flex-col gap-4 rounded-3xl bg-stopped-tint p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <p className="font-semibold">Your last payment didn&apos;t go through.</p>
          <p className="mt-1 text-sm">
            {plan.standing === "late" ? (
              "Your account is on Free limits. Paying brings your plan back at once."
            ) : (
              <>
                Everything keeps working until <LocalTime iso={plan.late.free_limits_at} mode="date" />. We&apos;ll keep trying your card.
              </>
            )}
          </p>
        </div>
        <a href="/billing/card" className={cn(buttonVariants(), "shrink-0")}>
          Update card
        </a>
      </div>
    );
  }
  if (plan.pending) {
    const free = plan.pending.blocks === 0 && plan.pending.people === 0;
    return (
      <div role="status" className="mb-5 flex flex-col gap-4 rounded-3xl bg-brass-tint p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <p className="font-semibold">
            {free ? "Moving to Free" : "Your plan changes"} on <LocalTime iso={plan.pending.starts_at} mode="date" />
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {free
              ? "You keep what you've paid for until then, and nothing you've made is deleted."
              : `To ${orderInWords(plan.pending)}. You keep what you've paid for until then.`}
          </p>
        </div>
        <KeepPlanButton />
      </div>
    );
  }
  return null;
}

function orderInWords(o: { blocks: number; people: number; interval: "month" | "year" }): string {
  const parts = [
    o.blocks > 0 ? `${num(o.blocks * EMAILS_PER_BLOCK)} emails` : null,
    o.people > 0 ? `${num(o.people)} people` : null,
  ].filter(Boolean);
  return `${parts.join(" and ")}, paid by the ${o.interval}`;
}

function Figure({ used, limit, unit }: { used: number; limit: number | null; unit: string }) {
  return (
    <p className="text-3xl font-semibold tracking-[-0.03em] tabular-nums sm:text-4xl">
      {num(used)}
      <span className="block text-base font-normal leading-snug tracking-normal text-muted-foreground sm:ml-2 sm:inline">
        {limit === null ? unit : `of ${num(limit)} ${unit}`}
      </span>
    </p>
  );
}

/** Today's room, and why there is a daily limit at all. */
function Today({ billing }: { billing: Billing }) {
  const { limits, plan } = billing;
  const own = plan.route === "own";
  // With their own provider, what they still send through us is worth a line once there is some.
  const ours = own && limits.daily_reason !== "own_smtp" ? ourSetupToday(billing) : null;
  const room = ours?.used ? ours : dayRoom(billing);
  if (!room) return null;
  const { used, limit } = room;
  const reason = ours?.used ? "through_ours" : (limits.daily_reason ?? "free");
  const why = {
    free: `Paid starts at ${num(PAID.newAccountEmailsPerDayPerBlock)} a day, with no daily limit after ${PAID.newAccountDays} days.`,
    beta: "That is Rootmail's setup for now, product and marketing emails together. Your own provider doesn't have this limit.",
    open_try: "That is Rootmail's setup for now, product and marketing emails together. Your own provider doesn't have this limit.",
    through_ours: "That is what went through Rootmail's setup. Your own provider doesn't have this limit.",
    new_account: `It lifts after your first ${PAID.newAccountDays} days.`,
    own_smtp: "A plain mail server can't report bounces, so it has one. Amazon SES and Mailgun don't.",
    own_disconnected: "Your own email provider is disconnected. Reconnect it to lift this.",
  }[reason];
  return (
    <p className="mt-4 text-sm text-muted-foreground">
      <span className="font-medium text-foreground">
        {num(used)} of {num(limit)} today.
      </span>{" "}
      {why}
    </p>
  );
}

function EmailsCard({ billing }: { billing: Billing }) {
  const { plan, limits, usage } = billing;
  return (
    <Card className="p-5 sm:p-7">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-semibold tracking-tight">Emails</h2>
        <p className="text-sm text-muted-foreground">
          Resets <LocalTime iso={usage.resets_at} mode="date" />
        </p>
      </div>
      <div className="mt-4">
        <Figure used={usage.emails} limit={limits.emails} unit="this month" />
      </div>
      {plan.blocks > 0 ? (
        <>
          <EmailBlocks blocks={plan.blocks} used={usage.emails} className="mt-5" />
          <p className="mt-3 text-sm text-muted-foreground">Each block holds {num(EMAILS_PER_BLOCK)} emails.</p>
        </>
      ) : limits.emails !== null ? (
        <Level used={usage.emails} limit={limits.emails} className="mt-5 h-3" />
      ) : null}
      <Today billing={billing} />
    </Card>
  );
}

function PeopleCard({ billing: { limits, usage } }: { billing: Billing }) {
  const over = limits.people !== null && usage.people > limits.people;
  return (
    <Card className="p-5 sm:p-7">
      <h2 className="font-semibold tracking-tight">People you market to</h2>
      <div className="mt-4">
        <Figure used={usage.people} limit={limits.people} unit={usage.people === 1 && limits.people === null ? "person" : "people"} />
      </div>
      {limits.people !== null ? <Crowd share={usage.people / limits.people} className="mt-5" /> : null}
      {over ? (
        <p className="mt-4 rounded-xl bg-acted-tint px-3 py-2 text-sm">
          Everyone is saved. New campaigns wait until your plan covers them all.
        </p>
      ) : null}
      <div className="mt-6 flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
        <span className="whitespace-nowrap font-medium">Marketing emails</span>
        <span className="tabular-nums text-muted-foreground">
          {num(usage.marketing_emails)}
          {limits.marketing_emails === null ? "" : ` of ${num(limits.marketing_emails)}`}
          <span className="hidden sm:inline"> this month</span>
        </span>
      </div>
      {limits.marketing_emails !== null ? <Level used={usage.marketing_emails} limit={limits.marketing_emails} className="mt-2" /> : null}
    </Card>
  );
}

function SmallMeter({
  icon,
  name,
  used,
  limit,
  note,
  href,
}: {
  icon: ReactNode;
  name: string;
  used: number;
  limit: number | null;
  note: string;
  href: string;
}) {
  return (
    <Link href={href} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-2xl bg-card p-4 shadow-e1 transition-shadow hover:shadow-e2 sm:block sm:p-5">
      <span className="flex items-center justify-between text-sm font-medium">
        <span className="flex items-center gap-2">
          <span className="text-brass-text">{icon}</span> {name}
        </span>
        <ArrowUpRight className="hidden size-4 text-muted-foreground opacity-0 sm:block transition-opacity group-hover:opacity-100" />
      </span>
      <span className="block text-xl font-semibold tracking-tight tabular-nums sm:mt-3 sm:text-2xl">
        {num(used)}
        {limit === null ? null : <span className="text-base font-normal text-muted-foreground"> of {num(limit)}</span>}
      </span>
      {limit === null ? null : <Level used={used} limit={limit} className="col-span-2 mt-3 h-1.5" />}
      <span className="col-span-2 mt-1.5 block text-sm sm:mt-3 text-muted-foreground">{note}</span>
    </Link>
  );
}

function Invoices({ rows }: { rows: Invoice[] }) {
  return (
    <Card className="p-3 sm:p-4">
      <h2 className="px-2 pb-3 pt-2 font-semibold tracking-tight">Invoices</h2>
      <ul>
        {rows.map((i) => (
          <li key={i.id} className="flex items-center gap-3 rounded-xl px-2 py-2.5 text-sm odd:bg-ink/[0.035]">
            <span className="min-w-0 flex-1">
              <span className="block font-medium">
                <LocalTime iso={i.created_at} mode="date" />
              </span>
              <span className="block truncate text-muted-foreground">{i.status === "open" ? "Waiting to be paid" : i.number}</span>
            </span>
            <span className="font-medium tabular-nums">{formatUsd(i.cents)}</span>
            {i.pdf_url ?? i.url ? (
              <a
                href={i.pdf_url ?? i.url ?? ""}
                className="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-ink/5 hover:text-foreground"
                aria-label={`Download invoice ${i.number ?? ""}`}
              >
                <Download className="size-4" />
              </a>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}
