"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { FlaskConical, Megaphone, SearchX, Send, User, Workflow } from "lucide-react";
import { MessageFlow } from "@/components/app/message-flow";
import { Pager, SortHead, type Sort } from "@/components/app/data-table";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Message } from "@/lib/types";
import { RelativeTime } from "@/components/app/local-time";

// 20, matching the audience list — one screenful, so the pager stays in view.
const PAGE_SIZE = 20;
type SortKey = "to" | "created_at";

/** Status is already filtered server-side (the chips); this adds search over
 * recipient/subject, sorting, and paging over the fetched window. Each row shows
 * its SOURCE (campaign / sequence / one-to-one) and links the recipient to their
 * contact record — messages are the product's fabric, not a transactional silo. */
export function MessagesTable({
  messages,
  campaignNames = {},
  sequenceNames = {},
  part = false,
}: {
  messages: Message[];
  campaignNames?: Record<string, string>;
  sequenceNames?: Record<string, string>;
  /** True when these are one page of a longer history. */
  part?: boolean;
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort<SortKey>>({ key: "created_at", dir: "desc" });
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const rows = messages.filter(
      (m) =>
        !needle ||
        m.to.toLowerCase().includes(needle) ||
        (m.subject ?? "").toLowerCase().includes(needle),
    );
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) =>
      (sort.key === "to" ? a.to.localeCompare(b.to) : a.created_at.localeCompare(b.created_at)) * dir,
    );
  }, [messages, q, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);

  function sortBy(key: SortKey) {
    setPage(1);
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "created_at" ? "desc" : "asc" },
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={q}
          onChange={(e) => {
            setPage(1);
            setQ(e.target.value);
          }}
          placeholder="Search recipient or subject…"
          aria-label="Search messages by recipient or subject"
          className="h-9 max-w-xs"
        />
        <span aria-live="polite" className="ml-auto text-sm text-muted-foreground">
          {filtered.length} message{filtered.length === 1 ? "" : "s"}{part ? " on this page" : ""}
        </span>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table aria-label="Messages" className="sm:min-w-[720px]">
            <TableHeader>
              <TableRow>
                <TableHead>Status</TableHead>
                <SortHead label="To" k="to" sort={sort} onSort={sortBy} />
                <TableHead>Subject</TableHead>
                <TableHead>Source</TableHead>
                <SortHead label="Created" k="created_at" sort={sort} onSort={sortBy} align="right" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5}>
                    <div className="flex flex-col items-center gap-2 py-10 text-center">
                      <SearchX className="size-6 text-muted-foreground" />
                      <p className="text-sm font-medium">No matching messages</p>
                      <p className="text-sm text-muted-foreground">
                        Try a different search, or clear it.
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                pageRows.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell>
                      <MessageFlow message={m} />
                    </TableCell>
                    <TableCell className="font-medium max-sm:col-span-2">
                      <span className="inline-flex items-center gap-1.5">
                        <Link href={`/messages/${m.id}`} className="hover:underline">
                          {m.to}
                        </Link>
                        {m.to_contact_id ? (
                          <Link
                            href={`/contacts/${m.to_contact_id}`}
                            title="Open contact record"
                            aria-label={`Open contact record for ${m.to}`}
                            className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-brass-text"
                          >
                            <User className="size-3.5" />
                          </Link>
                        ) : null}
                        {/* A test send is real mail — say so, so nobody mistakes a
                            deliberate bounce for a deliverability problem. */}
                        {m.test_recipient ? (
                          <Link
                            href="/testing"
                            title="Test send"
                            className="inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-[12px] font-medium uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground"
                          >
                            <FlaskConical className="size-2.5" /> Test
                          </Link>
                        ) : null}
                      </span>
                    </TableCell>
                    <TableCell className="max-w-sm max-sm:col-span-2 sm:min-w-[200px]">
                      <Link href={`/messages/${m.id}`} className="block py-1 font-medium leading-relaxed hover:underline">{m.subject || "(No subject)"}</Link>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {m.campaign_id ? (
                        <Link
                          href={`/campaigns/${m.campaign_id}`}
                          className="inline-flex max-w-[170px] items-center gap-1.5 transition-colors hover:text-foreground"
                        >
                          <Megaphone className="size-3.5 shrink-0" />
                          <span className="truncate">{campaignNames[m.campaign_id] ?? "Campaign"}</span>
                        </Link>
                      ) : m.sequence_id ? (
                        <Link
                          href={`/sequences/${m.sequence_id}`}
                          className="inline-flex max-w-[170px] items-center gap-1.5 transition-colors hover:text-foreground"
                        >
                          <Workflow className="size-3.5 shrink-0" />
                          <span className="truncate">{sequenceNames[m.sequence_id] ?? "Sequence"}</span>
                        </Link>
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          <Send className="size-3.5 shrink-0" /> One-to-one
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right text-muted-foreground">
                      <RelativeTime iso={m.created_at} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Pager
        start={start}
        pageSize={PAGE_SIZE}
        total={filtered.length}
        page={current}
        pageCount={pageCount}
        onPage={setPage}
      />
    </div>
  );
}
