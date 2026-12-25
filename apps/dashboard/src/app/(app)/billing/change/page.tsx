import { EXTRA_IDS, type ExtraId } from "@rootmail/core/pricing";
import { redirect } from "next/navigation";
import { ConnectionError as ConnectionErrorCard } from "@/components/app/connection-error";
import { PageHeader } from "@/components/app/page-header";
import { ApiError, api } from "@/lib/rootmail";
import { PlanBuilder } from "./plan-builder";

/**
 * The one place a plan is chosen, changed or cancelled.
 *
 * `?extra=` switches an extra on, `?emails=` and `?people=` size the plan, so
 * anything in the app that runs out can land here with the answer filled in.
 */
export default async function ChangePlanPage({
  searchParams,
}: {
  searchParams: Promise<{ extra?: string; emails?: string; people?: string; to?: string }>;
}) {
  const q = await searchParams;
  const [bill, clients, members] = await Promise.allSettled([api.getBilling(), api.listSubTenants(), api.getMembers()]);
  if (bill.status === "rejected") {
    return (
      <>
        <PageHeader title="Choose your plan" backHref="/billing" backLabel="Plan & usage" />
        <ConnectionErrorCard
          message={bill.reason instanceof Error ? bill.reason.message : "Something went wrong on our side."}
          status={bill.reason instanceof ApiError ? bill.reason.status : undefined}
        />
      </>
    );
  }
  // A price agreed with us is changed with us.
  if (bill.value.plan.standing === "custom") redirect("/contact");
  const extra = (EXTRA_IDS as readonly string[]).includes(q.extra ?? "") ? (q.extra as ExtraId) : null;
  return (
    <>
      <PageHeader
        title="Choose your plan"
        description="Pay for the emails you send and the people you reach. Everything else is included."
        backHref="/billing"
        backLabel="Plan & usage"
      />
      <PlanBuilder
        billing={bill.value}
        startWith={{ extra, emails: Number(q.emails) || 0, people: Number(q.people) || 0, free: q.to === "free" }}
        clients={clients.status === "fulfilled" ? clients.value.data.map((c) => ({ id: c.id, name: c.name, detail: c.sending_domain })) : []}
        members={
          members.status === "fulfilled"
            ? members.value.members.map((m) => ({ id: m.id, name: m.name ?? m.email, detail: m.role === "owner" ? "Owner" : m.email, owner: m.role === "owner" }))
            : []
        }
      />
    </>
  );
}
