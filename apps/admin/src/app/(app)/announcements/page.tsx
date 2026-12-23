import type { Metadata } from "next";
import Link from "next/link";
import { Megaphone, Plus, Users } from "lucide-react";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { buttonVariants } from "@/components/ui/button";
import { adminApi } from "@/lib/admin-api";
import type { Announcement } from "@/lib/types";
import { formatDateTime, timeAgo } from "@/lib/format";
import { SendSystemMailPreview } from "./send-preview";

export const metadata: Metadata = { title: "Announcements" };

// The archive is the page; composing is a deliberate step, not the landing state.
export default async function AnnouncementsPage() {
  let sent: Announcement[] = [];
  let error = "";
  try {
    sent = (await adminApi.listAnnouncements()).data;
  } catch (e) {
    error = e instanceof Error ? e.message : "Couldn't load announcements.";
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Announcements"
        description="Broadcasts to every account owner. Everything sent is archived here."
        actions={
          <Link
            href="/announcements/new"
            className={buttonVariants({ size: "lg" })}
          >
            <Plus className="size-4" /> New announcement
          </Link>
        }
      />

      <SendSystemMailPreview />

      {error ? (
        <p role="alert" className="rounded-2xl border border-destructive/30 bg-stopped-tint px-4 py-3 text-sm text-stopped">
          {error}
        </p>
      ) : sent.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={Megaphone}
            title="Broadcasts to account owners"
            description="Each one is kept with its subject, reach, sender and exact body."
            action={
              <Link href="/announcements/new" className={buttonVariants({ variant: "outline" })}>
                Write the first announcement
              </Link>
            }
          />
        </div>
      ) : (
        <ul className="panel ruled-rows overflow-hidden">
          {sent.map((a) => (
            <li key={a.id}>
              <Link
                href={`/announcements/${a.id}`}
                className="flex min-h-16 items-center gap-4 px-5 py-3.5 transition-colors hover:bg-foreground/[0.035]"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.95rem] font-medium">{a.subject}</p>
                  <p className="truncate text-xs text-muted-foreground">{a.body}</p>
                </div>
                <span className="flex shrink-0 items-center gap-1 rounded-full bg-foreground/[0.06] px-2 py-1 font-mono text-xs tabular-nums text-muted-foreground">
                  <Users className="size-3.5" /> {a.recipient_count.toLocaleString()}
                </span>
                <span
                  className="shrink-0 text-xs text-muted-foreground"
                  title={formatDateTime(a.created_at)}
                >
                  {timeAgo(a.created_at)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
