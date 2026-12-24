"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, LayoutDashboard, Menu, X } from "lucide-react";
import { BetaTag } from "./beta-notice";
import { Logo } from "./logo";
import { NavIsland } from "./nav-island";
import { ThemeToggle } from "./theme-toggle";
import { buttonVariants } from "@/components/ui/button";
import { dashboardUrl, loginUrl, readSignedInHint, signupUrl } from "@/lib/links";
import { cn } from "@/lib/utils";

const MAIN_SITE = "https://rootmail.io";

/**
 * The developer site's bar, built the way the marketing bar is.
 *
 * Wide screens: the mark, Docs and Pricing in a recess, then the theme
 * toggle, Sign in and Get an API key. Phones: the mark and two round buttons,
 * theme and menu, and nothing else, so the bar never runs wider than the
 * screen. The menu is a full-screen sheet behind the bar with the same
 * destinations, the most-read docs pages, and the two actions at the bottom.
 *
 * It used to put Docs and Pricing on a second row under the bar on phones.
 * That row had no background of its own, so once the page scrolled it sat on
 * top of whatever was underneath, and Get an API key ran past the bar's edge.
 */
const links = [
  { href: "/docs", label: "Docs", prefix: true },
  { href: `${MAIN_SITE}/pricing`, label: "Pricing" },
] as const;

const MORE = [
  { href: "/docs/quickstart", label: "Quickstart" },
  { href: "/docs/messages", label: "Send a message" },
  { href: "/docs/webhooks", label: "Webhooks" },
  { href: "/docs/sdk", label: "Node SDK" },
  { href: `${MAIN_SITE}/changelog`, label: "Changelog" },
];

export function DevNavbar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => setSignedIn(readSignedInHint()), []);
  useEffect(() => setOpen(false), [pathname]);
  // While the sheet is open the page under it stays still.
  useEffect(() => {
    if (!open) return;
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = prev;
    };
  }, [open]);

  const isCurrent = (l: { href: string; prefix?: boolean }) =>
    "prefix" in l && l.prefix ? pathname === l.href || pathname.startsWith(`${l.href}/`) : pathname === l.href;

  return (
    <header
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
      className="sticky top-[var(--beta-notice-h,0px)] isolate z-40 w-full"
    >
      <div className="px-3 py-2 sm:px-5">
        <NavIsland className="mx-auto flex h-[3.25rem] max-w-7xl items-center justify-between gap-3 pl-4 pr-2 sm:pl-5">
          <div className="flex min-w-0 shrink-0 items-center gap-2">
            <Link href="/" aria-label="rootmail developers home" className="flex shrink-0 items-center gap-2">
              <Logo />
              <span className="hidden font-mono text-[12.5px] text-ink-muted lg:inline" data-fact>
                developers
              </span>
            </Link>
            <BetaTag />
          </div>

          <nav aria-label="Main navigation" className="nav-group hidden items-center gap-0.5 p-1 md:flex">
            {links.map((l) => {
              const current = isCurrent(l);
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "inline-flex h-9 items-center rounded-full px-3.5 text-sm font-medium transition-colors duration-interaction ease-interaction",
                    current ? "bg-foreground text-background shadow-e1" : "text-ink-muted hover:bg-foreground/10 hover:text-foreground",
                  )}
                >
                  {l.label}
                </Link>
              );
            })}
          </nav>

          <div className="hidden items-center gap-1 md:flex">
            <ThemeToggle />
            {signedIn ? (
              <Link href={dashboardUrl} className={cn(buttonVariants({ size: "sm" }), "ml-1 gap-1.5")}>
                <LayoutDashboard className="size-4" /> Dashboard
              </Link>
            ) : (
              <>
                <Link href={loginUrl} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "ml-1")}>Sign in</Link>
                <Link href={signupUrl} className={buttonVariants({ size: "sm" })}>Get an API key</Link>
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-0.5 md:hidden">
            <ThemeToggle />
            <button
              ref={toggle}
              type="button"
              className="inline-flex size-11 items-center justify-center rounded-full text-foreground"
              onClick={() => setOpen((v) => !v)}
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              aria-controls="dev-site-menu"
            >
              {open ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </NavIsland>
      </div>

      {open && (
        <nav
          id="dev-site-menu"
          aria-label="Site menu"
          className="menu-sheet fixed inset-0 z-[-1] flex flex-col overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-24 md:hidden"
        >
          <ul className="flex flex-col">
            {[...links, ...MORE].map((l, i) => {
              const current = isCurrent(l);
              const big = i < links.length;
              return (
                <li key={l.href} data-i style={{ ["--i" as string]: i }}>
                  <Link
                    href={l.href}
                    onClick={() => setOpen(false)}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "group flex items-center justify-between font-semibold tracking-[-0.03em]",
                      big ? "min-h-16 text-[2.5rem] leading-none" : "min-h-12 text-xl text-ink-muted",
                      current && "text-brass-text",
                    )}
                  >
                    {l.label}
                    {big && <ArrowUpRight className="size-6 text-ink-muted transition-transform duration-interaction group-active:translate-x-1" aria-hidden="true" />}
                  </Link>
                  {i === links.length - 1 && <div className="h-6" />}
                </li>
              );
            })}
          </ul>
          <div className="mt-auto flex flex-col gap-3 pt-10" data-i style={{ ["--i" as string]: links.length + MORE.length }}>
            {signedIn ? (
              <Link href={dashboardUrl} onClick={() => setOpen(false)} className={cn(buttonVariants({ size: "lg" }), "w-full gap-1.5")}>
                <LayoutDashboard className="size-4" /> Go to dashboard
              </Link>
            ) : (
              <>
                <Link href={signupUrl} onClick={() => setOpen(false)} className={cn(buttonVariants({ size: "lg" }), "w-full")}>Get an API key</Link>
                <Link href={loginUrl} onClick={() => setOpen(false)} className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full")}>Sign in</Link>
              </>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
