import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import type { OrgDetail } from "@/lib/types";

const of = (used: number, limit: number | null) => (limit === null ? formatNumber(used) : `${formatNumber(used)} of ${formatNumber(limit)}`);

/** What the account pays for beside what it has used, so one look answers a billing question. */
export function PlanPanel({ org }: { org: OrgDetail }) {
  const { billing: b, limits: l, usage: u } = org;
  const ours = u.emailsRootmailToday + u.marketingRootmailToday;
  const used: [string, string, number | null][] = [
    ["Emails this month", of(u.emails, l.emails), l.emails === null ? null : u.emails / Math.max(1, l.emails)],
    ["Emails today", of(u.emailsToday, l.emailsPerDay), l.emailsPerDay === null ? null : u.emailsToday / Math.max(1, l.emailsPerDay)],
    ...(l.rootmailPerDay === null ? [] : [["Through our setup today", of(ours, l.rootmailPerDay), ours / Math.max(1, l.rootmailPerDay)] as [string, string, number]]),
    ["People", of(u.people, l.people), l.people === null ? null : u.people / Math.max(1, l.people)],
    ["Marketing emails", of(u.marketing, l.marketingEmails), l.marketingEmails === null ? null : u.marketing / Math.max(1, l.marketingEmails)],
    ["Clients", of(u.clients, l.clients), l.clients === null ? null : u.clients / Math.max(1, l.clients)],
    ["Assistant questions", of(u.questions, l.assistantQuestions), l.assistantQuestions === null ? null : u.questions / Math.max(1, l.assistantQuestions)],
  ];
  const facts = [
    b.route === "own" ? "Sends through their own account" : null,
    b.paid_since ? `Paying since ${formatDate(b.paid_since)}` : null,
    b.pending ? "A smaller plan starts then" : null,
    b.spending_limit_cents !== null ? `Extra emails stop at ${formatMoney(b.spending_limit_cents)}` : null,
    u.extra_cents > 0 ? `${formatMoney(u.extra_cents)} of extra emails so far` : null,
  ].filter(Boolean);
  return (
    <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <section className="panel p-5">
        <h2 className="text-sm text-muted-foreground">{b.renews_at && b.cents > 0 ? `${b.pending ? "Until" : "Next bill,"} ${formatDate(b.renews_at)}` : "Their bill"}</h2>
        <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">
          {org.standing === "custom" && org.custom_plan ? formatMoney(org.custom_plan.price_cents) : formatMoney(b.cents)}
          <span className="ml-1 text-sm font-normal text-muted-foreground">a {org.standing === "custom" && org.custom_plan ? org.custom_plan.interval : b.interval}</span>
        </p>
        <ul className="mt-4 space-y-1.5 text-sm">
          {b.lines.map((x) => (
            <li key={x.key} className="flex justify-between gap-3">
              <span>
                {x.label} <span className="text-muted-foreground">{x.detail}</span>
              </span>
              <span className="tabular-nums">{formatMoney(x.cents)}</span>
            </li>
          ))}
        </ul>
        {facts.length ? <p className="mt-4 text-sm text-muted-foreground">{facts.join(". ")}.</p> : null}
        {b.subscription_id ? (
          <p className="mt-3 break-all font-mono text-[12px] text-muted-foreground">
            {b.subscription_id}
            <br />
            {b.customer_id}
          </p>
        ) : null}
      </section>
      <section className="panel grid content-start gap-x-8 gap-y-5 p-5 sm:grid-cols-2">
        {used.map(([name, text, share]) => (
          <div key={name}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-muted-foreground">{name}</span>
              <span className="font-medium tabular-nums">{text}</span>
            </div>
            {share === null ? null : (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-foreground/[0.07]">
                <div className={share >= 1 ? "h-full rounded-full bg-acted" : "h-full rounded-full bg-ink/75"} style={{ width: `${Math.min(100, share * 100)}%` }} />
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
