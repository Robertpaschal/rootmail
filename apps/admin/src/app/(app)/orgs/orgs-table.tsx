"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/app/empty-state";
import { Pager, SortHead, type Sort } from "@/components/app/data-table";
import { formatDate, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { OrgSummary } from "@/lib/types";

const PLANS = ["all", "free", "pro", "scale", "enterprise"] as const;
const PAGE_SIZE = 25;

function planVariant(plan: string): "muted" | "default" | "secondary" {
  if (plan === "free") return "muted";
  if (plan === "enterprise") return "default";
  return "secondary";
}

type SortKey = "name" | "plan" | "members" | "usage_this_period" | "created_at";

export function OrgsTable({ orgs }: { orgs: OrgSummary[] }) {
  const [q, setQ] = useState("");
  const [plan, setPlan] = useState<(typeof PLANS)[number]>("all");
  const [sort, setSort] = useState<Sort<SortKey>>({ key: "name", dir: "asc" });
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const rows = orgs.filter(
      (o) =>
        (plan === "all" || o.plan === plan) &&
        (!needle || o.name.toLowerCase().includes(needle) || o.slug.toLowerCase().includes(needle)),
    );
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = a[sort.key];
      const y = b[sort.key];
      if (typeof x === "number" && typeof y === "number") return (x - y) * dir;
      return String(x).localeCompare(String(y)) * dir;
    });
  }, [orgs, q, plan, sort]);

  // Reset to page 1 whenever the result set changes shape.
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(start, start + PAGE_SIZE);

  function sortBy(key: SortKey) {
    setPage(1);
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  }
  function onFilterChange<T>(setter: (v: T) => void) {
    return (v: T) => {
      setPage(1);
      setter(v);
    };
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={q}
          onChange={(e) => onFilterChange(setQ)(e.target.value)}
          placeholder="Search name or slug…"
          aria-label="Search organizations by name or slug"
          className="h-11 w-full max-w-xs rounded-full bg-card px-4 shadow-e1 sm:w-72"
        />
        <div className="pill-row max-w-full rounded-full bg-card p-1 text-sm shadow-e1 ring-1 ring-white/[0.06]">
          {PLANS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onFilterChange(setPlan)(p)}
              className={cn(
                "min-h-9 shrink-0 rounded-full px-3.5 py-1.5 capitalize transition-colors duration-interaction ease-interaction",
                plan === p ? "nav-pill relative font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p}
            </button>
          ))}
        </div>
        <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">
          {filtered.length} of {orgs.length}
        </span>
      </div>

      <div className="table-frame">
        <Table>
          <TableHeader>
            <TableRow>
              <SortHead label="Name" k="name" sort={sort} onSort={sortBy} />
              <SortHead label="Plan" k="plan" sort={sort} onSort={sortBy} />
              <SortHead label="Members" k="members" sort={sort} onSort={sortBy} align="right" />
              <SortHead label="Emails (period)" k="usage_this_period" sort={sort} onSort={sortBy} align="right" />
              <SortHead label="Created" k="created_at" sort={sort} onSort={sortBy} />
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="p-0">
                  <EmptyState
                    icon={Building2}
                    title={orgs.length === 0 ? "Every customer organization lands here" : "Nothing matches that search"}
                    description={
                      orgs.length === 0
                        ? "An organization appears the moment someone signs up."
                        : "Try another name or clear the plan filter."
                    }
                  />
                </TableCell>
              </TableRow>
            ) : (
              pageRows.map((o) => (
                <TableRow key={o.id}>
                  <TableCell>
                    <Link href={`/orgs/${o.id}`} className="font-medium hover:underline">
                      {o.name}
                    </Link>
                    <div className="font-mono text-xs text-muted-foreground">{o.slug}</div>
                  </TableCell>
                  <TableCell>
                    {/* The plan name is the plan. A four-colour dot beside it
                        named nothing the label did not already name, and spent
                        blue/violet/amber on a subscription tier. */}
                    <Badge variant={planVariant(o.plan)} className="capitalize">
                      {o.plan}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{o.members}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(o.usage_this_period)}</TableCell>
                  <TableCell className="text-muted-foreground">{formatDate(o.created_at)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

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
