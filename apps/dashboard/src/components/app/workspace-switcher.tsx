"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ChevronRight, ChevronsUpDown, FlaskConical, Network, Pencil, Plus, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SheetBackdrop, useSheetDrag } from "./phone-sheet";
import { usePurchasesOpen } from "./purchases";
import type { Workspace, WorkspaceLimit } from "@/lib/types";
import { createWorkspace, deleteWorkspace, renameWorkspace, switchWorkspace } from "./workspace-actions";
import { askConfirm } from "@/components/app/ask-dialog";

/**
 * The workspace picker lists the PRODUCTS you run — never the sandbox.
 *
 * The sandbox is a developer rehearsal environment, not a peer of your live
 * workspace, and offering it here made every user ask what it was for. You enter
 * it deliberately from Developers → Testing; while you're in it, it's listed
 * (you must be able to get out) with a one-click way back to live.
 */
export function WorkspaceSwitcher({
  workspaces,
  activeId,
  limit,
  viewingClient,
  hasClients = false,
}: {
  workspaces: Workspace[];
  activeId: string | null;
  limit: WorkspaceLimit | null;
  /** The client whose view this is. On a phone the one selector shows it. */
  viewingClient?: string | null;
  hasClients?: boolean;
}) {
  const onSale = usePurchasesOpen();
  const [open, setOpen] = useState(false);
  const backdropRef = useRef<HTMLDivElement>(null);
  const sheetRef = useSheetDrag({ open, onClose: () => setOpen(false), backdrop: backdropRef });
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const active = workspaces.find((w) => w.id === activeId) ?? workspaces[0] ?? null;
  const inSandbox = active?.environment === "test";
  // Live workspaces only — plus the sandbox itself when that's where you are.
  const activeOrg = active?.organization?.id;
  const mine = (w: Workspace) => w.organization?.id === activeOrg;
  // The team being looked at comes first, then the others under their own names.
  const listed = workspaces
    .filter((w) => w.environment === "live" || w.id === active?.id)
    .sort((x, y) => Number(mine(y)) - Number(mine(x)) || (x.organization?.name ?? "").localeCompare(y.organization?.name ?? ""));
  const severalTeams = new Set(listed.map((w) => w.organization?.id)).size > 1;
  const firstLive = workspaces.find((w) => w.environment === "live" && mine(w)) ?? null;
  const canCreate = limit?.can_create ?? false;
  // A paid account has more room than it will use, so only a small limit is worth showing.
  const unlimited = (limit?.capacity ?? -1) === -1 || (limit?.capacity ?? 0) > 5;

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (creating) inputRef.current?.focus();
  }, [creating]);

  function reset() {
    setOpen(false);
    setCreating(false);
    setName("");
    setError(null);
    setEditingId(null);
    setEditValue("");
  }

  function onSwitch(id: string) {
    if (id === active?.id) {
      setOpen(false);
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await switchWorkspace(id);
      if (res.error) setError(res.error);
      else reset();
    });
  }

  function onCreate() {
    if (!name.trim()) return;
    setError(null);
    startTransition(async () => {
      const res = await createWorkspace(name);
      if (res.error) setError(res.error);
      else reset();
    });
  }

  function startRename(w: Workspace) {
    setEditingId(w.id);
    setEditValue(w.name);
    setError(null);
  }
  function cancelRename() {
    setEditingId(null);
    setEditValue("");
  }
  function commitRename(w: Workspace) {
    const next = editValue.trim();
    if (!next || next === w.name) {
      cancelRename();
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await renameWorkspace(w.id, next);
      if (res.error) setError(res.error);
      else cancelRename();
    });
  }

  async function onDelete(w: Workspace) {
    if (
      !(await askConfirm({
        title: `Delete “${w.name}”?`,
        body: "Every message, contact, template and audience in it goes too. This can't be undone.",
        action: "Delete workspace",
        danger: true,
      }))
    ) {
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = await deleteWorkspace(w.id);
      if (res.error) setError(res.error);
      else reset();
    });
  }

  // The sandbox and your only live workspace can't be deleted (the API enforces this too).
  // Another team's workspaces are changed from inside that team.
  const liveCount = workspaces.filter((w) => w.environment === "live" && mine(w)).length;
  const canDelete = (w: Workspace) => w.environment !== "test" && mine(w) && liveCount > 1;

  if (!active) return null;

  return (
    <div ref={rootRef} className="static min-w-0 sm:relative">
      <button
        ref={triggerRef}
        data-sheet-trigger="workspace"
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "topbar-control topbar-workspace",
          inSandbox && "border-acted/50 bg-acted/10",
        )}
        title={inSandbox ? "You're in the sandbox" : "Switch workspace"}
      >
        {inSandbox ? <FlaskConical className="size-3.5 shrink-0 text-acted" /> : null}
        {viewingClient ? (
          <>
            <Network className="size-3.5 shrink-0 text-brass-text md:hidden" />
            <span className="truncate md:hidden">{viewingClient}</span>
            <span className="truncate max-md:hidden">{active.name}</span>
          </>
        ) : (
          <span className="truncate">{active.name}</span>
        )}
        {inSandbox ? (
          <span className="rounded bg-acted/20 px-1 py-0.5 text-[12px] font-medium text-acted">
            sandbox
          </span>
        ) : null}
        <ChevronsUpDown className="size-3.5 shrink-0 text-muted-foreground" />
      </button>

      {open ? (
        <>
          <SheetBackdrop onClose={() => setOpen(false)} backdropRef={backdropRef} />
          <div
            ref={sheetRef}
          role="menu"
          className="phone-sheet ui-menu-enter absolute left-4 right-4 top-full z-50 mt-1.5 w-auto overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg sm:left-0 sm:right-auto sm:w-64"
        >
          {inSandbox && firstLive ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => onSwitch(firstLive.id)}
              className="flex w-full items-center gap-2 border-b bg-acted/10 px-3 py-2.5 text-left text-sm font-medium text-acted transition-colors hover:bg-acted/20 disabled:opacity-60"
            >
              <ArrowLeft className="size-4 shrink-0" />
              <span className="min-w-0">
                <span className="block truncate">Leave the sandbox</span>
                <span className="block truncate text-[12.5px] font-normal opacity-80">
                  Back to {firstLive.name}
                </span>
              </span>
            </button>
          ) : null}
          <div className="px-3 py-2 text-[12.5px] font-medium uppercase tracking-wide text-muted-foreground">
            Workspaces
          </div>
          <ul className="max-h-64 overflow-y-auto px-1 pb-1">
            {listed.map((w) => (
              <li key={w.id} className="group flex items-center gap-0.5">
                {editingId === w.id ? (
                  <div className="flex min-w-0 flex-1 items-center gap-1 px-1 py-1">
                    <input
                      autoFocus
                      value={editValue}
                      maxLength={120}
                      disabled={pending}
                      onChange={(e) => setEditValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          commitRename(w);
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          e.stopPropagation(); // don't also close the menu
                          cancelRename();
                        }
                      }}
                      className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => commitRename(w)}
                      title="Save"
                      aria-label="Save name"
                      className="shrink-0 rounded p-1.5 text-muted-foreground transition hover:bg-accent hover:text-foreground"
                    >
                      <Check className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={cancelRename}
                      title="Cancel"
                      aria-label="Cancel rename"
                      className="shrink-0 rounded p-1.5 text-muted-foreground transition hover:bg-accent hover:text-foreground"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={pending}
                      onClick={() => onSwitch(w.id)}
                      className={cn(
                        "flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-2 py-2 text-sm text-foreground max-md:min-h-12 max-md:rounded-xl max-md:px-3 transition-colors hover:bg-accent disabled:opacity-60",
                        w.id === active.id && "bg-accent/60",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="min-w-0 text-left">
                          <span className="block truncate">{w.name}</span>
                          {severalTeams && w.organization?.name ? (
                            <span className="block truncate text-[12.5px] text-muted-foreground">{w.organization.name}</span>
                          ) : null}
                        </span>
                        {w.environment === "test" ? (
                          <span className="rounded bg-acted/15 px-1 py-0.5 text-[12px] font-medium text-acted">
                            sandbox
                          </span>
                        ) : null}
                      </span>
                      {w.id === active.id ? <Check className="size-4 shrink-0 text-brass-text" /> : null}
                    </button>
                    {mine(w) ? (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => startRename(w)}
                      title="Rename"
                      aria-label={`Rename ${w.name}`}
                      className="grid shrink-0 place-items-center rounded p-1.5 text-muted-foreground opacity-0 transition max-md:size-11 max-md:rounded-xl [@media(hover:none)]:opacity-100 hover:bg-accent hover:text-foreground focus:opacity-100 group-hover:opacity-100"
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    ) : null}
                    {canDelete(w) ? (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => onDelete(w)}
                        title="Delete"
                        aria-label={`Delete ${w.name}`}
                        className="grid shrink-0 place-items-center rounded p-1.5 text-muted-foreground opacity-0 transition max-md:size-11 max-md:rounded-xl [@media(hover:none)]:opacity-100 hover:bg-destructive/10 hover:text-destructive focus:opacity-100 group-hover:opacity-100"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    ) : null}
                  </>
                )}
              </li>
            ))}
          </ul>

          {hasClients ? (
            <div className="p-1 md:hidden">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  document.querySelector<HTMLButtonElement>('[data-sheet-trigger="client"]')?.click();
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl bg-ink/[0.035] px-3 text-left text-sm font-medium"
              >
                <Network className="size-4 shrink-0 text-brass-text" />
                <span className="min-w-0 flex-1 truncate">{viewingClient ? `Viewing ${viewingClient}` : "View as a client"}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </div>
          ) : null}

          <div className="p-1">
            {creating ? (
              <div className="space-y-2 p-2">
                <input
                  ref={inputRef}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      onCreate();
                    }
                  }}
                  placeholder="Workspace name"
                  maxLength={120}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={pending || !name.trim()}
                    onClick={onCreate}
                    className="inline-flex h-8 flex-1 items-center justify-center rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
                  >
                    {pending ? "Creating…" : "Create"}
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      setCreating(false);
                      setName("");
                      setError(null);
                    }}
                    className="inline-flex h-8 items-center justify-center rounded-full border px-3 text-xs font-medium transition-colors hover:bg-accent"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : canCreate ? (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-sm text-foreground max-md:min-h-12 max-md:rounded-xl max-md:px-3 transition-colors hover:bg-accent"
              >
                <Plus className="size-4 text-muted-foreground" /> Create workspace
              </button>
            ) : (
              <Link
                href="/billing/change"
                onClick={reset}
                className="flex flex-col gap-0.5 rounded-md px-2 py-2 text-sm transition-colors hover:bg-accent"
              >
                <span className="font-medium text-foreground">Free has one live workspace</span>
                <span className="text-xs text-muted-foreground">
                  {onSale ? "Paid takes as many as you need" : "Paid plans aren't open yet"}
                </span>
              </Link>
            )}
            {!unlimited && limit ? (
              <p className="px-2 pb-1 pt-0.5 text-[12.5px] text-muted-foreground">
                {limit.used} of {limit.capacity} used
              </p>
            ) : null}
            {error ? <p className="px-2 pb-1 text-[12.5px] text-destructive">{error}</p> : null}
          </div>
        </div>
        </>
      ) : null}
    </div>
  );
}
