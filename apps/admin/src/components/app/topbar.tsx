"use client";

import { usePathname } from "next/navigation";
import { logout } from "@/app/actions";
import { SubmitButton } from "@/components/app/submit-button";
import { Logo } from "@/components/app/logo";
import type { StaffUser } from "@/lib/types";

const SECTION: Record<string, string> = {
  "": "Overview",
  orgs: "Organizations",
  leads: "Leads",
  support: "Support",
  pricing: "Pricing",
  promotions: "Promotions",
  content: "Content",
  announcements: "Announcements",
  analytics: "Analytics",
  staff: "Staff",
  "our-workspace": "Our workspace",
};

function initials(staff: StaffUser): string {
  const base = (staff.name?.trim() || staff.email).trim();
  const parts = base.split(/[\s@._-]+/).filter(Boolean);
  const first = parts[0]?.[0] ?? base[0] ?? "?";
  const second = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + second).toUpperCase();
}

export function Topbar({ staff }: { staff: StaffUser }) {
  const pathname = usePathname();
  const section = SECTION[pathname.split("/")[1] ?? ""] ?? "Console";

  return (
    <header className="console-top sticky top-0 z-30 flex min-h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
      <div className="md:hidden">
        <Logo />
      </div>
      <div className="hidden min-w-0 items-center gap-x-2 text-sm md:flex">
        <span className="text-muted-foreground">Staff console</span>
        <span aria-hidden="true" className="text-muted-foreground/60">/</span>
        <span className="truncate font-medium">{section}</span>
      </div>
      <div className="flex items-center gap-2 sm:gap-3">
        <div className="hidden items-center gap-2 rounded-full bg-card py-1 pl-1 pr-3 shadow-e1 ring-1 ring-white/[0.06] sm:flex">
          <span className="grid size-7 place-items-center rounded-full bg-brass/15 text-[12px] font-semibold text-brass-text">
            {initials(staff)}
          </span>
          <span className="max-w-[14rem] truncate text-xs font-medium">{staff.name ?? staff.email}</span>
          <span className="rounded-full bg-foreground/[0.07] px-2 py-0.5 text-[11px] font-medium capitalize text-muted-foreground">
            {staff.role}
          </span>
        </div>
        <form action={logout}>
          <SubmitButton variant="outline" size="sm" pendingLabel="Signing out…" className="min-h-11 sm:min-h-9">
            Sign out
          </SubmitButton>
        </form>
      </div>
    </header>
  );
}
