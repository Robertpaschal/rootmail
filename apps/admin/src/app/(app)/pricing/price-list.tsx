import { cn } from "@/lib/utils";
import type { PriceList } from "@/lib/types";
import { formatMoney, formatNumber } from "@/lib/format";

/**
 * What everything costs, as customers are charged. Nothing here can be edited:
 * the list is written once in the code, so this console, the pricing page and a
 * bill can't disagree.
 */
export function PriceListView({ list }: { list: PriceList }) {
  const own = list.emails.steps.own;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-2">
        <Steps
          title="Emails"
          note={`A block is ${formatNumber(list.emails.per_block)} emails a month`}
          head="Blocks"
          rows={list.emails.steps.rootmail.map((s, i) => [range(list.emails.steps.rootmail, i, 1), s.cents, own.find((o) => o.upTo >= s.upTo)?.cents ?? own.at(-1)!.cents])}
          foot={`Past the plan: ${formatMoney(list.emails.extra_cents_per_1000)} for 1,000, up to the customer's spending limit`}
        />
        <Steps
          title="People"
          note={`Each 1,000 people a month, with ${list.people.marketing_emails_each} marketing emails for each person`}
          head="People"
          rows={list.people.steps.rootmail.map((s, i) => [range(list.people.steps.rootmail, i, list.people.unit), s.cents, null])}
          foot={`Own account: ${list.people.steps.own.map((s) => formatMoney(s.cents)).join(", then ")}`}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Clients">
          <p className="text-sm">
            {list.clients.included_paid} included, then {formatMoney(list.clients.cents_each)} each, never more than {formatMoney(list.clients.ceiling_cents)} a month.
          </p>
        </Panel>
        <Panel title="Free">
          <p className="text-sm">
            {formatNumber(list.free.emails)} emails a month ({formatNumber(list.free.emailsPerDay)} a day through our setup), {formatNumber(list.free.people)} people, {list.free.clients} clients, {list.free.members} members.
          </p>
        </Panel>
        <Panel title="Yearly">
          <p className="text-sm">{list.yearly_free_months} months free, paid once.</p>
        </Panel>
      </div>
      <Panel title="Extras">
        <ul className="grid gap-2 sm:grid-cols-2">
          {list.extras.map((e) => (
            <li key={e.id} className="flex items-baseline justify-between gap-4 rounded-xl bg-foreground/[0.04] px-3 py-2.5 text-sm">
              <span>{e.name}</span>
              <span className="font-medium tabular-nums">{formatMoney(e.cents)}</span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

const range = (steps: { upTo: number }[], i: number, unit: number) => {
  const from = (i === 0 ? 0 : steps[i - 1].upTo) * unit + 1;
  return `${formatNumber(from)} to ${formatNumber(steps[i].upTo * unit)}`;
};

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-well/60 p-4">
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      {children}
    </div>
  );
}

function Steps({ title, note, head, rows, foot }: { title: string; note: string; head: string; rows: [string, number, number | null][]; foot: string }) {
  const both = rows.some((r) => r[2] !== null);
  return (
    <Panel title={title}>
      <p className="mb-3 text-sm text-muted-foreground">{note}</p>
      <dl className="space-y-2 text-sm">
        <div className={cn("grid gap-3 text-xs text-muted-foreground", both ? "grid-cols-[1fr_5rem_6rem]" : "grid-cols-[1fr_5rem]")}>
          <span>{head}</span>
          <span className="text-right">Through us</span>
          {both ? <span className="text-right">Own account</span> : null}
        </div>
        {rows.map(([label, ours, own]) => (
          <div key={label} className={cn("grid gap-3 tabular-nums", both ? "grid-cols-[1fr_5rem_6rem]" : "grid-cols-[1fr_5rem]")}>
            <dt>{label}</dt>
            <dd className="text-right font-medium">{formatMoney(ours)}</dd>
            {both ? <dd className="text-right">{own === null ? "" : formatMoney(own)}</dd> : null}
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm text-muted-foreground">{foot}</p>
    </Panel>
  );
}
