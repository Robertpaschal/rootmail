import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app/page-header";
import { Users } from "lucide-react";
import { adminApi } from "@/lib/admin-api";
import { formatDateTime } from "@/lib/format";
import { AnnouncementPreview } from "../announcement-preview";

export const metadata: Metadata = { title: "Announcement" };

// Read-only archive record: what went out, exactly as it looked, and to whom.
export default async function AnnouncementDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { data } = await adminApi.listAnnouncements();
  const a = data.find((x) => x.id === id);
  if (!a) notFound();

  return (
    <div className="space-y-6">
      <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        back={{ href: "/announcements", label: "Announcements" }}
        title={a.subject}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{formatDateTime(a.created_at)}</span>
            <span className="flex items-center gap-1">
              <Users className="size-3.5" /> {a.recipient_count.toLocaleString()} recipient
              {a.recipient_count === 1 ? "" : "s"}
            </span>
            {a.sent_by_email ? <span>by {a.sent_by_email}</span> : null}
          </span>
        }
      />

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          As delivered to each owner
        </p>
        <AnnouncementPreview body={a.body} />
      </div>
      </div>
    </div>
  );
}
