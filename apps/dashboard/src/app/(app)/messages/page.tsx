import { Fragment } from "react";
import Link from "next/link";
import { Mail, Plus } from "lucide-react";
import { ConnectionError as ConnectionErrorCard } from "@/components/app/connection-error";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { buttonVariants } from "@/components/ui/button";
import { ApiError, ConnectionError, api } from "@/lib/rootmail";
import type { Message, MessageStatus } from "@/lib/types";
import { statusWord } from "@/lib/status-words";
import { cn } from "@/lib/utils";
import { MessagesTable } from "./messages-table";

/**
 * The filters, grouped by what they MEAN rather than listed by enum order.
 *
 * All nine used to render as identical round pills, so a bounce and a delivery
 * were the same visual object and the one filter an operator urgently needs —
 * "what went wrong" — was the sixth from the left, looking like the other
 * eight. Colour asserts state in this system or it is ink, and these are
 * states: the four that stopped are drawn stopped.
 */
const STATUSES = [
  "all",
  "delivered",
  "sent",
  "queued",
  "sending",
  "bounced",
  "complained",
  "failed",
  "suppressed",
] as const;

/** The four that ended. Everything else is still on its way, or arrived. */
const STOPPED = new Set(["bounced", "complained", "failed", "suppressed"]);

function pageHref(status: string, before?: string): string {
  const q = new URLSearchParams();
  if (status !== "all") q.set("status", status);
  if (before) q.set("before", before);
  return q.size ? `/messages?${q}` : "/messages";
}

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; before?: string }>;
}) {
  const { status, before } = await searchParams;
  const active = status && (STATUSES as readonly string[]).includes(status) ? status : "all";

  let messages: Message[] = [];
  let older: string | null = null;
  let failed: string | null = null;
  let errStatus: number | undefined;
  try {
    const res = await api.listMessages({
      limit: 100, // the most one request may ask for; "Older messages" asks for the next
      cursor: before,
      status: active === "all" ? undefined : (active as MessageStatus),
    });
    messages = res.data;
    older = res.next_cursor ?? null;
  } catch (err) {
    if (err instanceof ConnectionError || err instanceof ApiError) {
      failed = err.message;
      errStatus = err instanceof ApiError ? err.status : undefined;
    } else {
      failed = "An unexpected error occurred.";
    }
  }

  // Resolve source names (campaign / sequence) so each row says WHERE the email
  // came from, not just its metering type. Best-effort — the table falls back to
  // a generic label if either lookup fails.
  const [cmpR, seqR] = await Promise.allSettled([api.listCampaigns(), api.listSequences()]);
  const campaignNames = Object.fromEntries(
    (cmpR.status === "fulfilled" ? cmpR.value.data : []).map((c) => [c.id, c.name]),
  );
  const sequenceNames = Object.fromEntries(
    (seqR.status === "fulfilled" ? seqR.value.data : []).map((s) => [s.id, s.name]),
  );

  return (
    <>
      <PageHeader
        title="Messages"
        description="Track one-to-one emails, campaigns and sequence sends. Open a message for its delivery record."
        actions={
          <Link href="/messages/new" className={cn(buttonVariants({ size: "sm" }))}>
            <Plus className="size-4" /> Write
          </Link>
        }
      />

      <nav aria-label="Filter messages by status" className="phone-scroll-row mb-5 flex flex-wrap items-center gap-2">
        {STATUSES.map((s, i) => (
          <Fragment key={s}>
            {/* A rule where the meaning changes: everything to the left is mail
                that is arriving or has arrived; everything to the right stopped. */}
            {STOPPED.has(s) && !STOPPED.has(STATUSES[i - 1] ?? "all") ? (
              <span aria-hidden className="mx-1 h-4 w-px bg-rule" />
            ) : null}
            <Link
              href={pageHref(s)}
              aria-current={active === s ? "page" : undefined}
              className={cn(
                "inline-flex min-h-10 items-center rounded-md border px-3 py-2 text-sm font-medium transition-colors duration-interaction ease-interaction",
                active === s
                  ? "border-brass-text bg-brass-tint text-brass-text"
                  : "border-border bg-card text-muted-foreground hover:border-ink-muted hover:text-foreground",
              )}
            >
              {s === "all" ? "All" : statusWord(s)}
            </Link>
          </Fragment>
        ))}
      </nav>

      {failed ? (
        <ConnectionErrorCard message={failed} status={errStatus} />
      ) : messages.length === 0 ? (
        /* "Send a test email" was the wrong first move to offer. This page is
           the record of real mail to real people; a product that opens by
           suggesting you fake it teaches you not to trust what you see here.
           Filtered-to-empty is a different situation from never-sent, and it
           needs a way back rather than a call to action. */
        <EmptyState scene="letters"
          icon={<Mail className="size-6" />}
          title={active === "all" ? "Your sent mail" : `Nothing is ${active} right now`}
          description={
            active === "all"
              ? "Every email you send, from here, a campaign, a sequence or the API, shows up with its full record."
              : `Everything you have sent is under “All”.`
          }
          action={
            active === "all" ? (
              <Link href="/messages/new" className={cn(buttonVariants({ size: "sm" }))}>
                <Plus className="size-4" /> Write an email
              </Link>
            ) : (
              <Link href="/messages" className={cn(buttonVariants({ size: "sm", variant: "outline" }))}>
                Show all messages
              </Link>
            )
          }
        />
      ) : (
        <>
          <MessagesTable messages={messages} campaignNames={campaignNames} sequenceNames={sequenceNames} part={Boolean(older || before)} />
          {older || before ? (
            <nav aria-label="Older and newer messages" className="mt-5 flex flex-wrap justify-center gap-2">
              {before ? (
                <Link href={pageHref(active)} className={cn(buttonVariants({ size: "sm", variant: "outline" }))}>
                  Back to the newest
                </Link>
              ) : null}
              {older ? (
                <Link href={pageHref(active, older)} className={cn(buttonVariants({ size: "sm", variant: "outline" }))}>
                  Older messages
                </Link>
              ) : null}
            </nav>
          ) : null}
        </>
      )}
    </>
  );
}
