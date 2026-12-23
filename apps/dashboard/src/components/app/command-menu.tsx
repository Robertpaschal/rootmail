"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Search } from "lucide-react";

const CommandPalette = dynamic(() => import("./command-palette"), { ssr: false });

const OPEN_EVENT = "rootmail:open-command";

/** Opens the command menu from anywhere (the phone tab bar's search button). */
export function openCommandMenu() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

// Each entry carries keyword synonyms so search is forgiving (Spotlight-like):
// typing "billing", "spf", or "domain" finds the right place even if the label
// doesn't contain the word. `value` = label + keywords; children render the label.
/** Button (in the topbar) that opens the command menu. */
export function CommandTrigger() {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      className="topbar-control topbar-search"
      aria-label="Search rootmail"
    >
      <Search className="size-4" /> <span className="hidden xl:inline">Search</span>
      <kbd className="ml-auto hidden rounded-md bg-secondary px-1.5 font-mono text-xs xl:inline">⌘K</kbd>
    </button>
  );
}

/** Global command palette: ⌘K / Ctrl+K (or the topbar button) to jump anywhere. */
export function CommandMenu() {
  const [open, setOpen] = useState(false);
  // Mounted on first open only: cmdk and the page list load then, not with every page.
  const [used, setUsed] = useState(false);
  useEffect(() => { if (open) setUsed(true); }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    document.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  return used ? <CommandPalette open={open} setOpen={setOpen} /> : null;
}
