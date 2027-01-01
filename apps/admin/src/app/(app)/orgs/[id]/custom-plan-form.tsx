"use client";

import { startTransition, useActionState, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { SubmitButton } from "@/components/app/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CustomPlan } from "@/lib/types";
import {
  billCustomPlan,
  type BillState,
  type CustomPlanState,
  deactivateCustomPlan,
  saveCustomPlan,
} from "./actions";
import { ActionNote } from "@/components/app/action-note";

const fieldClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

type OpenLead = { id: string; label: string };

/** Present an agreed price as data first, with an Edit toggle; creating a
 * new one goes straight to the form (there's nothing to view yet). */
export function CustomPlanForm({
  orgId,
  plan,
  openLeads,
  billed,
}: {
  orgId: string;
  plan: CustomPlan | null;
  openLeads: OpenLead[];
  billed: boolean;
}) {
  const [editing, setEditing] = useState(false);

  return (
    <div className="space-y-5">
      {editing ? (
        <CustomPlanFields orgId={orgId} plan={plan} openLeads={openLeads} onCancel={() => setEditing(false)} />
      ) : plan ? (
        <CustomPlanSummary plan={plan} onEdit={() => setEditing(true)} />
      ) : (
        <div className="flex flex-col items-start gap-2 rounded-md border border-dashed p-4">
          <p className="text-sm text-muted-foreground">
            For more than the price list sells, or a customer who pays by invoice.
          </p>
          <Button variant="outline" size="sm" onClick={() => setEditing(true)} className="gap-1.5">
            <Plus className="size-4" /> Agree a price
          </Button>
        </div>
      )}

      {plan ? <BillingControls orgId={orgId} plan={plan} billed={billed} /> : null}
    </div>
  );
}

function CustomPlanSummary({ plan, onEdit }: { plan: CustomPlan; onEdit: () => void }) {
  const cap = (n: number) => (n === -1 ? "No limit" : n.toLocaleString());
  const stats: [string, string][] = [
    ["Price", `$${(plan.price_cents / 100).toLocaleString()}/${plan.interval === "year" ? "yr" : "mo"}`],
    ["Included emails", plan.monthly_quota.toLocaleString()],
    ["People", cap(plan.people)],
    ["Clients", cap(plan.included_sub_tenants)],
    ["Members", cap(plan.seats)],
    ["Assistant questions", cap(plan.ai_credits)],
    ["Extra emails", plan.allow_overage ? `$${(plan.overage_per_1000_cents / 100).toFixed(2)} for 1,000` : "Stop"],
  ];
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-medium">{plan.name}</div>
          <div className="text-xs text-muted-foreground">A change applies as soon as it is saved</div>
        </div>
        <Button variant="outline" size="sm" onClick={onEdit} className="shrink-0 gap-1.5">
          <Pencil className="size-3.5" /> Edit
        </Button>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        {stats.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="mt-0.5 text-sm font-medium tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function CustomPlanFields({
  orgId,
  plan,
  openLeads,
  onCancel,
}: {
  orgId: string;
  plan: CustomPlan | null;
  openLeads: OpenLead[];
  onCancel?: () => void;
}) {
  const [state, action, saving] = useActionState<CustomPlanState, FormData>(saveCustomPlan, {});

  return (
    // Sent by hand rather than with `action`, which clears the form after every try: a refused price keeps what was typed.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const typed = new FormData(e.currentTarget);
        startTransition(() => action(typed));
      }}
      className="space-y-4"
    >
      <input type="hidden" name="orgId" value={orgId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Plan name" htmlFor="name">
          <Input id="name" name="name" required maxLength={80} defaultValue={plan?.name ?? ""} placeholder="Acme" />
        </Field>
        <Field label="Price (USD)" htmlFor="price">
          <Input
            id="price"
            name="price"
            type="number"
            step="0.01"
            min="0"
            required
            defaultValue={plan ? (plan.price_cents / 100).toString() : ""}
            placeholder="2000"
          />
        </Field>
        <Field label="Paid" htmlFor="interval">
          <select id="interval" name="interval" defaultValue={plan?.interval ?? "month"} className={fieldClass}>
            <option value="month">Monthly</option>
            <option value="year">Yearly</option>
          </select>
        </Field>
        <Field label="Emails a month" htmlFor="monthly_quota">
          <Input
            id="monthly_quota"
            name="monthly_quota"
            type="number"
            min="0"
            required
            defaultValue={plan?.monthly_quota?.toString() ?? ""}
            placeholder="5000000"
          />
        </Field>
        <Field label="Extra emails, for 1,000 (USD)" htmlFor="overage_per_1000">
          <Input
            id="overage_per_1000"
            name="overage_per_1000"
            type="number"
            step="0.01"
            min="0"
            defaultValue={plan ? (plan.overage_per_1000_cents / 100).toString() : "0.40"}
          />
        </Field>
        <Field label="Clients (-1 for no limit)" htmlFor="included_sub_tenants">
          <Input
            id="included_sub_tenants"
            name="included_sub_tenants"
            type="number"
            min="-1"
            defaultValue={plan?.included_sub_tenants?.toString() ?? "-1"}
          />
        </Field>
        <Field label="People for marketing (-1 for no limit)" htmlFor="people">
          <Input id="people" name="people" type="number" min="-1" defaultValue={plan?.people?.toString() ?? "-1"} />
        </Field>
        <Field label="Members (-1 for no limit)" htmlFor="seats">
          <Input id="seats" name="seats" type="number" min="-1" defaultValue={plan?.seats?.toString() ?? "-1"} />
        </Field>
        <Field label="Assistant questions a month (-1 for no limit)" htmlFor="ai_credits">
          <Input id="ai_credits" name="ai_credits" type="number" min="-1" defaultValue={plan?.ai_credits?.toString() ?? "-1"} />
        </Field>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="allow_overage"
          defaultChecked={plan ? plan.allow_overage : true}
          className="size-4 rounded border-input"
        />
        Keep sending past the plan and bill the extra
      </label>

      {!plan && openLeads.length > 0 ? (
        <Field label="Convert from lead (optional)" htmlFor="lead_id">
          <select id="lead_id" name="lead_id" defaultValue="" className={fieldClass}>
            <option value="">None</option>
            {openLeads.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </Field>
      ) : null}

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={saving}>{saving ? "Saving…" : plan ? "Save changes" : "Save this price"}</Button>
        {onCancel ? (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            {state.ok ? "Done" : "Cancel"}
          </Button>
        ) : null}
        {state.error ? <p className="text-sm text-destructive">{state.error}</p> : null}
        {state.ok ? (
          <ActionNote>Saved.</ActionNote>
        ) : null}
      </div>
    </form>
  );
}

function BillingControls({ orgId, plan, billed }: { orgId: string; plan: CustomPlan; billed: boolean }) {
  const [bill, billAction] = useActionState<BillState, FormData>(billCustomPlan, {});
  const [ended, endAction] = useActionState<BillState, FormData>(deactivateCustomPlan, {});
  if (!plan.active) return <p className="text-sm text-muted-foreground">This price has ended.</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{billed ? "They are being invoiced, on 30-day terms." : "The limits apply now. Nothing is invoiced until you start it."}</p>
      <div className="flex flex-wrap items-center gap-3">
        {billed ? null : (
          <form action={billAction}>
            <input type="hidden" name="orgId" value={orgId} />
            <SubmitButton pendingLabel="Starting…">Start invoicing</SubmitButton>
          </form>
        )}
        <form action={endAction}>
          <input type="hidden" name="orgId" value={orgId} />
          <SubmitButton variant="outline" pendingLabel="Ending…">
            End this price
          </SubmitButton>
        </form>
        {bill.error ?? ended.error ? <p className="text-sm text-destructive">{bill.error ?? ended.error}</p> : null}
      </div>
    </div>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={htmlFor} className="text-xs text-muted-foreground">
        {label}
      </Label>
      {children}
    </div>
  );
}
