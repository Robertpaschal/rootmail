"use client";

import { useEffect, useState, type ComponentType } from "react";
import { cn } from "@/lib/utils";

type Renderer = ComponentType<{ children: string; className?: string }>;
let loaded: Renderer | null = null;
let loading: Promise<Renderer> | null = null;
const load = () =>
  (loading ??= import("./markdown-render").then((m) => (loaded = m.Markdown)));

/**
 * Assistant replies as markdown. The parser (react-markdown + GFM, about
 * 150 kB before compression) loads the first time a reply is on screen, not
 * with every page; until it arrives the reply shows as plain text, already
 * readable, so nothing waits on it.
 */
export function Markdown({ children, className }: { children: string; className?: string }) {
  const [Render, setRender] = useState<Renderer | null>(() => loaded);
  useEffect(() => {
    if (Render) return;
    let live = true;
    load().then((r) => live && setRender(() => r));
    return () => { live = false; };
  }, [Render]);
  if (Render) return <Render className={className}>{children}</Render>;
  return <div className={cn("whitespace-pre-wrap text-sm leading-relaxed", className)}>{children}</div>;
}
