"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * On a phone a table becomes a stack of rows: the first cell is the row's
 * title and every other cell sits under its column's name, two to a line
 * (globals.css, "phone-table"). This labels each cell with its column's
 * heading so the stack can show it, and keeps the labels right when rows
 * change.
 */
function useCellLabels(wrap: React.RefObject<HTMLDivElement | null>) {
  React.useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const label = () => {
      const heads = Array.from(el.querySelectorAll("thead th")).map((th) =>
        // A heading only a screen reader gets is for the buttons column, which needs no name on a phone.
        th.querySelector(".sr-only") ? "" : (th.textContent ?? "").trim(),
      );
      el.querySelectorAll("tbody tr").forEach((tr) => {
        Array.from(tr.children).forEach((td, i) => {
          const name = heads[i] ?? "";
          if (td.getAttribute("data-label") !== name) td.setAttribute("data-label", name);
        });
      });
    };
    label();
    const mo = new MutationObserver(label);
    mo.observe(el, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [wrap]);
}

const Table = React.forwardRef<HTMLTableElement, React.HTMLAttributes<HTMLTableElement>>(
  ({ className, ...props }, ref) => {
    const wrap = React.useRef<HTMLDivElement>(null);
    useCellLabels(wrap);
    return (
      <div ref={wrap} className="phone-table relative w-full overflow-x-auto">
        <table ref={ref} className={cn("w-full caption-bottom text-sm", className)} {...props} />
      </div>
    );
  },
);
Table.displayName = "Table";

const TableHeader = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>(
  ({ className, ...props }, ref) => <thead ref={ref} className={cn("[&_tr]:border-b", className)} {...props} />,
);
TableHeader.displayName = "TableHeader";

const TableBody = React.forwardRef<HTMLTableSectionElement, React.HTMLAttributes<HTMLTableSectionElement>>(
  ({ className, ...props }, ref) => (
    <tbody ref={ref} className={cn("[&_tr:last-child]:border-0", className)} {...props} />
  ),
);
TableBody.displayName = "TableBody";

const TableRow = React.forwardRef<HTMLTableRowElement, React.HTMLAttributes<HTMLTableRowElement>>(
  ({ className, ...props }, ref) => (
    <tr
      ref={ref}
      className={cn("border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted", className)}
      {...props}
    />
  ),
);
TableRow.displayName = "TableRow";

const TableHead = React.forwardRef<HTMLTableCellElement, React.ThHTMLAttributes<HTMLTableCellElement>>(
  ({ className, ...props }, ref) => (
    <th
      ref={ref}
      className={cn(
        "h-11 px-4 text-left align-middle text-xs font-medium uppercase tracking-wide text-muted-foreground",
        className,
      )}
      {...props}
    />
  ),
);
TableHead.displayName = "TableHead";

const TableCell = React.forwardRef<HTMLTableCellElement, React.TdHTMLAttributes<HTMLTableCellElement>>(
  ({ className, ...props }, ref) => (
    <td ref={ref} className={cn("px-4 py-3 align-middle", className)} {...props} />
  ),
);
TableCell.displayName = "TableCell";

export { Table, TableHeader, TableBody, TableRow, TableHead, TableCell };
