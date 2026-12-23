"use client";

import dynamic from "next/dynamic";

/**
 * The template studio (tiptap, ProseMirror and the block tools), loaded after
 * the page is interactive so the header and the page around it answer at
 * once. The placeholder takes the studio's own shape, so nothing jumps.
 */
export const TemplateEditor = dynamic(() => import("./template-editor").then((m) => m.TemplateEditor), {
  ssr: false,
  loading: () => (
    <div aria-busy="true" aria-label="Loading the email studio" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-h-[36rem] rounded-3xl bg-muted/60 motion-safe:animate-pulse" />
      <div className="hidden min-h-[36rem] rounded-3xl bg-muted/40 motion-safe:animate-pulse lg:block" />
    </div>
  ),
});
