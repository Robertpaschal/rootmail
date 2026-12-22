"use client";

import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGroup, motion, useReducedMotion } from "framer-motion";
import {
  BarChart3,
  BookOpen,
  ChevronRight,
  Ellipsis,
  CreditCard,
  FileCheck2,
  FileText,
  FlaskConical,
  Gauge,
  House,
  Inbox,
  KeyRound,
  Mail,
  Megaphone,
  Network,
  Plus,
  Send,
  Settings,
  UserCog,
  Users,
  Webhook,
  Workflow,
  X,
} from "lucide-react";
import { Logo } from "./logo";
import { useSidebar } from "./sidebar-shell";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The sidebar's width in px — shared by the slide animation and the shell inset. */
export const SIDEBAR_W = 256;

type NavItem = { href: string; label: string; icon: typeof Mail; exact?: boolean; badge?: number };
type NavGroup = {
  /** Remembers a folded group's open state across visits. */
  id?: string;
  label?: string;
  items: NavItem[];
  /** Folded away until asked for — see the Developers group. */
  collapsible?: boolean;
  /** One line under the group header, shown while it's folded. */
  hint?: string;
};

/**
 * The menu reads as the five things people come here to do, in the order
 * they do them: see where things stand (Home), answer people (Inbox), send
 * (Send), look after who they send to (People), and see how it went
 * (Results). The account behind it (the workspace group) and the developer
 * tools fold away, because most visits never need them. The assistant lives
 * in the top bar next to Search, since it answers questions about any page.
 *
 * Transactional vs marketing stays a pricing and metering dimension (billing
 * pages, analytics scopes, usage meters), never a navigation wall. Sections
 * that only work against real infrastructure (deliverability, client domains)
 * hide in the sandbox, so the menu always reflects what can actually work.
 *
 * Approved by the owner, Dec 22 2026 (menu plan: Home, Inbox, Send, People,
 * Results, folding Workspace and Developers, phone bottom bar).
 */
function buildGroups(opts: { sandbox: boolean; workspaceName: string | null; inboxCount?: number }): NavGroup[] {
  const { sandbox, workspaceName, inboxCount = 0 } = opts;
  return [
    {
      items: [
        // `/` redirects to the signed-in home, so Home is linked at its real path.
        { href: "/overview", label: "Home", icon: House },
        // The count is conversations waiting on a reply, not unread mail: a
        // number you can bring to zero by answering people.
        { href: "/inbox", label: "Inbox", icon: Inbox, badge: inboxCount },
      ],
    },
    {
      // Everything that sends: one-offs, bulk, automated, and the designs they share.
      label: "Send",
      items: [
        { href: "/messages", label: "Messages", icon: Mail },
        { href: "/campaigns", label: "Campaigns", icon: Megaphone },
        { href: "/sequences", label: "Sequences", icon: Workflow },
        { href: "/templates", label: "Templates", icon: FileText },
      ],
    },
    {
      // The people mail goes to. Lists, imports and segments live inside.
      label: "People",
      items: [{ href: "/contacts", label: "Audience", icon: Users }],
    },
    {
      // How it went, and the proof of it. Both analytics pages scope by wing
      // inside. Reputation needs real sends, so it's live-only.
      label: "Results",
      items: [
        { href: "/analytics", label: "Analytics", icon: BarChart3 },
        ...(sandbox ? [] : [{ href: "/deliverability", label: "Deliverability", icon: Gauge }]),
        { href: "/compliance", label: "Proof & compliance", icon: FileCheck2 },
      ],
    },
    {
      // The account behind the product, titled by the workspace the user is
      // actually in ("Production", not the abstract "Workspace"). Folded until
      // asked for; it opens itself when you're inside it.
      id: "workspace",
      label: workspaceName ?? "Workspace",
      collapsible: true,
      hint: "Plan, team and settings",
      items: [
        { href: "/billing", label: "Plan & usage", icon: CreditCard },
        { href: "/members", label: "Team", icon: UserCog },
        ...(sandbox ? [] : [{ href: "/sub-tenants", label: "Client domains", icon: Network }]),
        { href: "/settings", label: "Settings", icon: Settings },
      ],
    },
    {
      // LAST, and folded away by default: most people who send email here never
      // touch an API key. It opens itself when you're inside it, and stays open
      // once you've opened it.
      id: "developers",
      label: "Developers",
      collapsible: true,
      hint: "API keys, webhooks, docs, sandbox",
      items: [
        { href: "/api-keys", label: "API keys", icon: KeyRound },
        { href: "/webhooks", label: "Webhooks", icon: Webhook },
        { href: "/docs", label: "Docs", icon: BookOpen },
        // Testing is the hub: the everyday half (send yourself a real test) is
        // surfaced in the composer and studio; the sandbox lives in here.
        { href: "/testing", label: "Testing & sandbox", icon: FlaskConical },
      ],
    },
  ];
}

/** "3", or "9+" once there are more than the menu fetched. */
function badgeText(n: number) {
  return n > 9 ? "9+" : String(n);
}

function useIsActive() {
  const pathname = usePathname();
  return (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

/** A nav row with a GLIDING active pill — the highlight physically travels to the
 * item you open (shared layoutId), so navigation reads as one continuous motion. */
function NavLink({
  item,
  isActive,
  indicatorId,
  onNavigate,
}: {
  item: NavItem;
  isActive: (h: string, e?: boolean) => boolean;
  indicatorId: string;
  /** Called on click — lets a floating sidebar dismiss itself after you pick. */
  onNavigate?: () => void;
}) {
  const active = isActive(item.href, item.exact);
  const reduce = useReducedMotion();
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "ui-nav-link relative flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
        active ? "text-foreground" : "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground",
      )}
    >
      {active ? (
        <motion.span
          aria-hidden="true"
          initial={false}
          layoutId={indicatorId}
          className="pointer-events-none absolute inset-0 rounded-xl bg-foreground/[0.08] shadow-[inset_0_1px_0_hsl(0_0%_100%/0.05)] before:absolute before:inset-y-2.5 before:left-0 before:w-[3px] before:rounded-full before:bg-brass"
          transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 38, mass: 0.8 }}
        />
      ) : null}
      <span className="ui-nav-label relative z-10 flex items-center gap-3">
        <item.icon className="size-4" /> {item.label}
      </span>
      {item.badge ? (
        <span className="relative z-10 ml-auto inline-flex min-w-6 items-center justify-center rounded-full bg-brass-tint px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold tabular-nums text-brass-text">
          {badgeText(item.badge)}
          <span className="sr-only">{item.badge > 9 ? " or more conversations" : item.badge === 1 ? " conversation" : " conversations"} waiting on your reply</span>
        </span>
      ) : null}
    </Link>
  );
}

const openKey = (id = "developers") => `rm_nav_${id}_open`;

/**
 * A folded nav group. Developer tooling is a minority of this product's users,
 * so it sits behind one click instead of costing everyone a screenful — the
 * pattern people already know from Vercel, Stripe and Supabase.
 *
 * It never hides where you are: being inside the group opens it, and the choice
 * to open it sticks across sessions.
 */
function CollapsibleGroup({
  group,
  isActive,
  hasActive,
  onNavigate,
}: {
  group: NavGroup;
  isActive: (h: string, e?: boolean) => boolean;
  hasActive: boolean;
  onNavigate?: () => void;
}) {
  // Start open only when the current page lives inside — matching on the server
  // and the client, so there's no hydration flash. The stored preference is
  // applied after mount.
  const [open, setOpen] = useState(hasActive);
  useEffect(() => {
    if (hasActive) return setOpen(true);
    setOpen(window.localStorage.getItem(openKey(group.id)) === "1");
  }, [hasActive, group.id]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    window.localStorage.setItem(openKey(group.id), next ? "1" : "0");
  };

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex min-h-10 w-full items-center gap-1.5 rounded-md px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground transition-colors hover:text-foreground"
      >
        <span className={cn("flex transition-transform duration-interaction motion-reduce:transition-none", open && "rotate-90")}>
          <ChevronRight className="size-3" />
        </span>
        <span className="truncate">{group.label}</span>
      </button>

        {open ? (
          <div className="ui-content-enter space-y-1">
            {group.items.map((it) => (
              <NavLink key={it.href} item={it} isActive={isActive} indicatorId="nav-active" onNavigate={onNavigate} />
            ))}
          </div>
        ) : group.hint ? (
          <p className="ui-content-enter px-3 pb-1 text-xs leading-relaxed text-muted-foreground">
            {group.hint}
          </p>
        ) : null}
    </div>
  );
}

export interface NavContext {
  /** The active workspace's name — the "product" the user is inside. */
  workspaceName?: string | null;
  /** True when the active workspace is the sandbox (test) environment. */
  sandbox?: boolean;
  /** Conversations waiting on a reply (capped by the fetch; shown as 9+). */
  inboxCount?: number;
}

export function Sidebar({ workspaceName = null, sandbox = false, inboxCount = 0 }: NavContext) {
  const isActive = useIsActive();
  const groups = buildGroups({ sandbox, workspaceName, inboxCount });
  const { collapsed, overlay, closePeek } = useSidebar();
  return (
    // Labels remain in full on the compact navigation plane — no icon-only rail.
    // Hidden, it parks just off-screen and slides back on the edge reveal; it is
    // never unmounted, so scroll position and the folded Developers group
    // survive a peek.
    <aside
      style={{ translate: collapsed && !overlay ? `-${SIDEBAR_W}px 0` : "0 0" }}
      // Parked off-screen it must be unreachable, not merely invisible —
      // otherwise Tab walks into a sidebar the user can't see.
      aria-hidden={collapsed && !overlay}
      inert={collapsed && !overlay}
      className={cn(
        "console-nav fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r transition-[translate] duration-narrative ease-narrative motion-reduce:transition-none md:flex",
        overlay
          ? "bg-card shadow-e3"
          : "bg-card",
      )}
    >
      {/* Just the brand. Hiding and showing live on ONE control in the top bar
          (plus ⌘\) — a second pair in here was the same job twice. */}
      <div className="flex h-20 shrink-0 items-center border-b px-5">
        <Link href="/" aria-label="rootmail" onClick={overlay ? () => closePeek(true) : undefined}>
          <Logo />
        </Link>
      </div>

      <LayoutGroup id="sidebar">
        <div className="space-y-3 px-3 py-4">
          {/* One neutral compose action: a one-off email from here is a one-to-one
              (transactional) send; bulk lives in Campaigns. */}
          <Link
            href="/messages/new"
            onClick={overlay ? () => closePeek(true) : undefined}
            className={cn(buttonVariants({ size: "sm" }), "min-h-11 w-full gap-2 shadow-none")}
          >
            <Send className="size-4" /> Compose
          </Link>
        </div>

        <nav aria-label="Main navigation" className="dashboard-scroll flex-1 space-y-4 overflow-y-auto px-3 pb-4">
          {groups.map((g, i) =>
            g.collapsible ? (
              <CollapsibleGroup
                key={g.label ?? `top-${i}`}
                group={g}
                isActive={isActive}
                hasActive={g.items.some((it) => isActive(it.href, it.exact))}
                onNavigate={overlay ? () => closePeek(true) : undefined}
              />
            ) : (
              <div key={g.label ?? `top-${i}`} className="space-y-1">
                {g.label ? (
                  <p className="truncate px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {g.label}
                  </p>
                ) : null}
                {g.items.map((it) => (
                  <NavLink
                    key={it.href}
                    item={it}
                    isActive={isActive}
                    indicatorId="nav-active"
                    onNavigate={overlay ? () => closePeek(true) : undefined}
                  />
                ))}
              </div>
            ),
          )}
        </nav>
      </LayoutGroup>

      {/* No fixed footer: help (assistant + contact support) rides in the
          floating Ask-AI launcher, in context on every page. */}
    </aside>
  );
}

/**
 * Phones get a bottom bar for the four places people go most, with a round
 * Send button in the middle, and More for everything else (the full menu,
 * same groups as the sidebar). Thumbs reach the bottom of a phone; the old
 * top rail of every page asked them to scroll sideways through fifteen pills.
 */
export function MobileNav({ workspaceName = null, sandbox = false, inboxCount = 0 }: NavContext) {
  const isActive = useIsActive();
  const pathname = usePathname();
  const groups = buildGroups({ sandbox, workspaceName, inboxCount });
  const [open, setOpen] = useState(false);
  const previousPath = useRef(pathname);

  useEffect(() => {
    if (previousPath.current !== pathname) setOpen(false);
    previousPath.current = pathname;
  }, [pathname]);

  const tabs: (NavItem & { kind?: "send" })[] = [
    { href: "/overview", label: "Home", icon: House },
    { href: "/inbox", label: "Inbox", icon: Inbox, badge: inboxCount },
    { href: "/messages/new", label: "Send", icon: Plus, kind: "send", exact: true },
    { href: "/contacts", label: "People", icon: Users },
  ];
  // "More" lights up for every page that isn't one of the tabs.
  const onTab = tabs.some((t) => isActive(t.href, t.exact));

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <nav
        aria-label="Main navigation"
        className="mobile-tabbar fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <ul className="mx-auto grid max-w-md grid-cols-5 items-end px-2">
          {tabs.map((t) =>
            t.kind === "send" ? (
              <li key={t.href} className="flex justify-center">
                <Link
                  href={t.href}
                  aria-current={isActive(t.href, t.exact) ? "page" : undefined}
                  className="mobile-tab-send -mt-5 mb-1.5 flex flex-col items-center gap-1 text-[0.6875rem] font-medium text-foreground"
                >
                  <span className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-e2 ring-4 ring-card">
                    <Plus aria-hidden="true" className="size-6" />
                  </span>
                  {t.label}
                </Link>
              </li>
            ) : (
              <li key={t.href}>
                <Link
                  href={t.href}
                  aria-current={isActive(t.href, t.exact) ? "page" : undefined}
                  className={cn(
                    "mobile-tab relative flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl text-[0.6875rem] font-medium transition-colors",
                    isActive(t.href, t.exact) ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  <span className="relative">
                    <t.icon aria-hidden="true" className="size-5" />
                    {t.badge ? (
                      <span className="absolute -right-2.5 -top-1.5 inline-flex min-w-[1.125rem] items-center justify-center rounded-full bg-brass px-1 font-mono text-[0.625rem] font-semibold leading-[1.125rem] text-brass-ink">
                        {badgeText(t.badge)}
                        <span className="sr-only"> waiting on your reply</span>
                      </span>
                    ) : null}
                  </span>
                  {t.label}
                </Link>
              </li>
            ),
          )}
          <li>
            <Dialog.Trigger asChild>
              <button
                type="button"
                aria-current={!onTab && !open ? "page" : undefined}
                className={cn(
                  "mobile-tab flex min-h-16 w-full flex-col items-center justify-center gap-1 rounded-xl text-[0.6875rem] font-medium",
                  !onTab || open ? "text-foreground" : "text-muted-foreground",
                )}
              >
                <Ellipsis aria-hidden="true" className="size-5" />
                More
              </button>
            </Dialog.Trigger>
          </li>
        </ul>
      </nav>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content className="ui-panel-enter console-nav fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col rounded-t-[1.75rem] border-t pb-[env(safe-area-inset-bottom)] shadow-e3">
          <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-foreground/20" aria-hidden="true" />
          <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-3">
            <Dialog.Title className="text-lg font-semibold">Everything</Dialog.Title>
            <Dialog.Close asChild>
              <button type="button" aria-label="Close menu" className="inline-flex size-11 items-center justify-center rounded-full hover:bg-foreground/[0.06]"><X className="size-5" /></button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">Every page in your {workspaceName ?? "Rootmail"} workspace.</Dialog.Description>
          <nav aria-label="All dashboard pages" className="dashboard-scroll grid gap-5 overflow-y-auto px-4 pb-6 pt-1">
            {groups.map((g, i) => (
              <div key={g.label ?? i} className="space-y-1">
                {g.label ? <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g.label}</p> : null}
                {g.items.map((it) => <NavLink key={it.href} item={it} isActive={isActive} indicatorId="mobile-menu-active" onNavigate={() => setOpen(false)} />)}
              </div>
            ))}
          </nav>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
