import type { Metadata } from "next";
import { PageHeader } from "@/components/app/page-header";
import { adminApi } from "@/lib/admin-api";
import { SupportTable } from "./support-table";

export const metadata: Metadata = { title: "Support" };

export default async function SupportPage() {
  let tickets: Awaited<ReturnType<typeof adminApi.listSupportTickets>>["data"] = [];
  let error = "";
  try {
    tickets = (await adminApi.listSupportTickets()).data;
  } catch (e) {
    error = e instanceof Error ? e.message : "Couldn't load support tickets.";
  }
  const open = tickets.filter((t) => t.status === "open").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support"
        description="Tickets filed from the dashboard. Your reply is emailed to the customer."
        badges={<span className="rounded-full bg-brass/15 px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-brass-text">{open} open</span>}
      />

      {error ? (
        <p role="alert" className="rounded-2xl border border-destructive/30 bg-stopped-tint px-4 py-3 text-sm text-stopped">
          {error}
        </p>
      ) : (
        <SupportTable tickets={tickets} />
      )}
    </div>
  );
}
