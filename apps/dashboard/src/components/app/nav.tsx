"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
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
  Search,
  Sparkles,
  Send,
  Settings,
  UserCog,
  Users,
  Webhook,
  Workflow,
  X,
} from "lucide-react";
import { Logo } from "./logo";
import { openCommandMenu } from "./command-menu";
import { ThemeToggle } from "./theme-toggle";
import { useSidebar } from "./sidebar-shell";
import { useSheetDrag } from "./phone-sheet";
import { useTabLens } from "./tab-lens";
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

/**
 * The current-page pill glides from the row you left to the row you opened.
 * Clicking a row records where the pill was; the new pill starts there and
 * slides home (transform only). Reduced motion: it simply appears.
 */
const pillFrom = new Map<string, DOMRect>();
function rememberPill(id: string) {
  const el = document.querySelector<HTMLElement>(`[data-pill="${id}"]`);
  if (el) pillFrom.set(id, el.getBoundingClientRect());
}
function GlidePill({ id, className }: { id: string; className: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const from = pillFrom.get(id);
    pillFrom.delete(id);
    if (!el || !from || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const to = el.getBoundingClientRect();
    const dy = from.top - to.top;
    if (Math.abs(dy) < 1 || Math.abs(dy) > 600) return;
    el.animate(
      [{ transform: `translateY(${dy}px) scaleY(${from.height / to.height})` }, { transform: "none" }],
      { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  }, [id]);
  return <span ref={ref} aria-hidden="true" data-pill={id} className={className} />;
}

/** A nav row with a GLIDING active pill — the highlight physically travels to the
 * item you open, so navigation reads as one continuous motion. */
function NavLink({
  item,
  isActive,
  indicatorId,
  onNavigate,
  chevron,
}: {
  item: NavItem;
  isActive: (h: string, e?: boolean) => boolean;
  indicatorId: string;
  /** Called on click — lets a floating sidebar dismiss itself after you pick. */
  onNavigate?: () => void;
  /** A trailing chevron, as list rows have on a phone. */
  chevron?: boolean;
}) {
  const active = isActive(item.href, item.exact);
  return (
    <Link
      href={item.href}
      onClick={() => { rememberPill(indicatorId); onNavigate?.(); }}
      aria-current={active ? "page" : undefined}
      className={cn(
        "ui-nav-link relative flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
        active ? "text-foreground" : "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground",
      )}
    >
      {active ? (
        <GlidePill
          id={indicatorId}
          className="pointer-events-none absolute inset-0 rounded-xl bg-foreground/[0.08] shadow-[inset_0_1px_0_hsl(0_0%_100%/0.05)] before:absolute before:inset-y-2.5 before:left-0 before:w-[3px] before:rounded-full before:bg-brass"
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
      ) : chevron ? (
        <ChevronRight aria-hidden="true" className="relative z-10 ml-auto size-4 text-muted-foreground/70" />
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
      <div className="flex h-20 shrink-0 items-center px-5">
        <Link href="/" aria-label="rootmail" onClick={overlay ? () => closePeek(true) : undefined}>
          <Logo />
        </Link>
      </div>

      <>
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
      </>

      {/* No fixed footer: help (assistant + contact support) rides in the
          floating Ask-AI launcher, in context on every page. */}
    </aside>
  );
}

/**
 * Phones get a floating liquid-glass tab bar: Home, Inbox, Send, People and
 * More, on a translucent, blurred pill that lets the page show through.
 *
 * It adapts as you scroll, the way iOS tab bars do: scrolling down to read,
 * it shrinks to the one button for the page you're on and the rest slide
 * away; scrolling back up, reaching the top, or tapping the small pill brings
 * them back. More opens the full menu as a sheet, same groups as the sidebar.
 */
export function MobileNav({ workspaceName = null, sandbox = false, inboxCount = 0 }: NavContext) {
  const isActive = useIsActive();
  const pathname = usePathname();
  const groups = buildGroups({ sandbox, workspaceName, inboxCount });
  const [open, setOpen] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  const sheetRef = useSheetDrag({ open, onClose: () => setOpen(false), backdrop: overlayRef });
  const collapsed = useScrollCollapse(pathname);
  const router = useRouter();
  const [forcedOpen, setForcedOpen] = useState(false);
  const previousPath = useRef(pathname);

  useEffect(() => {
    if (previousPath.current !== pathname) setOpen(false);
    previousPath.current = pathname;
  }, [pathname]);
  // A new scroll gesture takes back a tap-to-open.
  useEffect(() => {
    if (!collapsed) setForcedOpen(false);
  }, [collapsed]);

  const tabs: (NavItem & { kind?: "send" })[] = [
    { href: "/overview", label: "Home", icon: House },
    { href: "/inbox", label: "Inbox", icon: Inbox, badge: inboxCount },
    { href: "/messages/new", label: "Send", icon: Plus, kind: "send", exact: true },
    { href: "/contacts", label: "People", icon: Users },
  ];
  const activeTab = tabs.find((t) => isActive(t.href, t.exact));
  // "More" stands for every page that isn't one of the tabs.
  const moreActive = !activeTab;
  const small = collapsed && !forcedOpen && !open;
  // Lets the help button step down beside the folded bar (globals.css).
  useEffect(() => {
    document.documentElement.toggleAttribute("data-tabs-small", small);
    return () => document.documentElement.removeAttribute("data-tabs-small");
  }, [small]);
  const lens = useTabLens({
    disabled: small,
    activeKey: open ? "more" : activeTab?.href ?? "more",
    onPick: (key) => {
      if (key === "more") setOpen(true);
      else if (key !== pathname) router.push(key);
    },
  });
  const expand = (e: React.MouseEvent) => {
    e.preventDefault();
    setForcedOpen(true);
  };

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <nav
        aria-label="Main navigation"
        data-collapsed={small ? "" : undefined}
        className="glass-bar-wrap pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:hidden"
      >
        <div className="pointer-events-auto flex items-end gap-2">
        <ul ref={lens.barRef} className="glass-bar flex items-center gap-0.5 p-1.5">
          <li aria-hidden="true" className="glass-lens" ref={lens.lensRef} />
          {tabs.map((t) => {
            const active = activeTab?.href === t.href;
            const hidden = small && !active;
            return (
              <li key={t.href} className="glass-item" data-lens-key={t.href} data-hidden={hidden ? "" : undefined} aria-hidden={hidden || undefined}>
                <Link
                  href={t.href}
                  tabIndex={hidden ? -1 : undefined}
                  aria-current={active ? "page" : undefined}
                  aria-label={small && active ? `${t.label}. Show all tabs` : undefined}
                  onClick={small && active ? expand : undefined}
                  className={cn(
                    "glass-tab relative flex h-14 min-w-[3.5rem] flex-col items-center justify-center gap-0.5 rounded-full px-2 text-[0.6875rem] font-medium",
                    t.kind === "send" ? "text-foreground" : active ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {t.kind === "send" ? (
                    <span className="flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-e2">
                      <Plus aria-hidden="true" className="size-5" />
                    </span>
                  ) : (
                    <span className="relative">
                      <t.icon aria-hidden="true" className="size-[1.375rem]" />
                      {t.badge ? (
                        <span className="absolute -right-2.5 -top-1.5 inline-flex min-w-[1.125rem] items-center justify-center rounded-full bg-brass px-1 font-mono text-[0.625rem] font-semibold leading-[1.125rem] text-brass-ink">
                          {badgeText(t.badge)}
                          <span className="sr-only"> waiting on your reply</span>
                        </span>
                      ) : null}
                    </span>
                  )}
                  <span className="glass-label">{t.label}</span>
                </Link>
              </li>
            );
          })}
          <li className="glass-item" data-lens-key="more" data-hidden={small && !moreActive ? "" : undefined} aria-hidden={(small && !moreActive) || undefined}>
            {small && moreActive ? (
              <button type="button" onClick={expand} aria-label="More. Show all tabs" aria-current="page" className="glass-tab flex h-14 min-w-[3.5rem] flex-col items-center justify-center gap-0.5 rounded-full px-2 text-[0.6875rem] font-medium text-foreground">
                <Ellipsis aria-hidden="true" className="size-[1.375rem]" />
                <span className="glass-label">More</span>
              </button>
            ) : (
              <Dialog.Trigger asChild>
                <button
                  type="button"
                  tabIndex={small ? -1 : undefined}
                  aria-current={moreActive ? "page" : undefined}
                  className={cn(
                    "glass-tab flex h-14 min-w-[3.5rem] flex-col items-center justify-center gap-0.5 rounded-full px-2 text-[0.6875rem] font-medium",
                    moreActive || open ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  <Ellipsis aria-hidden="true" className="size-[1.375rem]" />
                  <span className="glass-label">More</span>
                </button>
              </Dialog.Trigger>
            )}
          </li>
        </ul>
        {/* Search sits on its own beside the tabs, as on iOS, and stays when
            the tabs fold away. */}
        <button
          type="button"
          onClick={openCommandMenu}
          aria-label="Search rootmail"
          className="glass-bar glass-tab glass-search flex size-[3.875rem] items-center justify-center rounded-full text-foreground"
        >
          <Search aria-hidden="true" className="size-[1.375rem]" />
        </button>
        </div>
      </nav>
      <Dialog.Portal>
        <Dialog.Overlay ref={overlayRef} className="fixed inset-0 z-50 bg-black/45" />
        <Dialog.Content ref={sheetRef} className="ui-panel-enter glass-sheet fixed inset-x-2 bottom-2 z-50 flex max-h-[85dvh] flex-col rounded-[2rem] pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-foreground/20" aria-hidden="true" />
          <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-3">
            <Dialog.Title className="text-lg font-semibold">Everything</Dialog.Title>
            <div className="flex items-center gap-1">
            <ThemeToggle className="glass-sheet-btn" />
            <Dialog.Close asChild>
              <button type="button" aria-label="Close menu" className="inline-flex size-11 items-center justify-center rounded-full hover:bg-foreground/[0.06]"><X className="size-5" /></button>
            </Dialog.Close>
            </div>
          </div>
          <Dialog.Description className="sr-only">Every page in your {workspaceName ?? "Rootmail"} workspace.</Dialog.Description>
          <nav aria-label="All dashboard pages" className="dashboard-scroll grid gap-5 overflow-y-auto px-4 pb-6 pt-1">
            <Link
              href="/assistant"
              onClick={() => setOpen(false)}
              className="glass-tab flex min-h-14 items-center gap-3 rounded-2xl bg-brass-tint px-4 text-sm font-semibold text-foreground ring-1 ring-brass-rule"
            >
              <span className="flex size-9 items-center justify-center rounded-xl bg-brass text-brass-ink"><Sparkles aria-hidden="true" className="size-4" /></span>
              Ask the assistant
              <ChevronRight aria-hidden="true" className="ml-auto size-4 text-muted-foreground" />
            </Link>
            {groups.map((g, i) => (
              <div key={g.label ?? i} className="space-y-1">
                {g.label ? <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g.label}</p> : null}
                {g.items.map((it) => <NavLink key={it.href} item={it} isActive={isActive} indicatorId="mobile-menu-active" onNavigate={() => setOpen(false)} chevron />)}
              </div>
            ))}
          </nav>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * True while the reader is scrolling DOWN past the first screenful; false on
 * the way back up, near the top, and near the bottom of the page. One passive
 * listener, read once per frame, and a 12px dead zone so a wobbling thumb
 * doesn't make the bar flicker. State only changes when the answer does.
 */
function useScrollCollapse(resetKey: string) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    setCollapsed(false);
    let last = window.scrollY;
    let ticking = false;
    let current = false;
    const read = () => {
      ticking = false;
      const y = window.scrollY;
      const nearBottom = window.innerHeight + y >= document.documentElement.scrollHeight - 24;
      let next = current;
      if (y < 80 || nearBottom) next = false;
      else if (y - last > 12) next = true;
      else if (last - y > 12) next = false;
      else return;
      last = y;
      if (next !== current) {
        current = next;
        setCollapsed(next);
      }
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(read);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [resetKey]);
  return collapsed;
}
