"use client";

import dynamic from "next/dynamic";

/**
 * The rich editor (tiptap and ProseMirror, the heaviest code in the app),
 * loaded after the page is interactive. A warm well of the editor's own size
 * holds its place, so nothing moves when it arrives.
 */
export const ComposeEditor = dynamic(() => import("./compose-editor").then((m) => m.ComposeEditor), {
  ssr: false,
  loading: () => (
    <div aria-busy="true" aria-label="Loading the editor" className="min-h-[20rem] rounded-2xl bg-muted/60 motion-safe:animate-pulse" />
  ),
});
