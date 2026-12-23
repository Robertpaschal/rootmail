import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { adminApi } from "@/lib/admin-api";
import type { SupportTicketDetail } from "@/lib/types";
import { ReplyBox } from "./reply-box";

export const metadata: Metadata = { title: "Support ticket" };

export default async function SupportTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let ticket: SupportTicketDetail;
  try {
    ticket = await adminApi.getSupportTicket(id);
  } catch {
    notFound();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/support", label: "All support" }}
        title={ticket.subject || "Support request"}
        badges={<Badge variant={ticket.status === "open" ? "secondary" : "muted"}>{ticket.status}</Badge>}
        description={
          <>
            {ticket.name || ticket.email} · {ticket.email}
            {ticket.organization_name ? ` · ${ticket.organization_name}` : ""}
          </>
        }
      />

      <ol aria-label="Conversation" className="mx-auto max-w-3xl space-y-4">
        {ticket.messages.map((m) => {
          const staff = m.author === "staff";
          return (
            <li key={m.id} className={staff ? "ml-6 sm:ml-16" : "mr-6 sm:mr-16"}>
              <div className={`mb-1.5 flex items-center gap-2 text-xs text-muted-foreground ${staff ? "justify-end" : ""}`}>
                <span
                  aria-hidden
                  className={`grid size-6 place-items-center rounded-full text-[11px] font-semibold ${
                    staff ? "bg-brass/15 text-brass-text" : "bg-foreground/[0.08] text-foreground"
                  }`}
                >
                  {(staff ? "S" : (ticket.name || ticket.email).charAt(0)).toUpperCase()}
                </span>
                {staff ? "Staff" : ticket.name || "Customer"} · {new Date(m.created_at).toLocaleString()}
              </div>
              <div
                className={`whitespace-pre-wrap rounded-[1.25rem] p-4 text-[0.95rem] leading-relaxed shadow-e1 ${
                  staff
                    ? "rounded-tr-md border border-brass/20 bg-brass-tint text-foreground"
                    : "rounded-tl-md border border-white/[0.06] bg-card"
                }`}
              >
                {m.body}
              </div>
            </li>
          );
        })}
      </ol>

      <ReplyBox id={ticket.id} status={ticket.status} />
    </div>
  );
}
