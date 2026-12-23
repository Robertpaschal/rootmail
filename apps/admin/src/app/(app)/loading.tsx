import { HeadSheet } from "@/components/app/place";

/** A held place in the page's own shape while it loads, so nothing jumps when it arrives. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-6">
      <HeadSheet>
        <div className="h-7 w-28 rounded-full bg-foreground/[0.07]" />
        <div className="mt-4 h-9 w-64 max-w-full rounded-xl bg-foreground/[0.08]" />
        <div className="mt-3 h-4 w-96 max-w-full rounded-full bg-foreground/[0.05]" />
      </HeadSheet>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="panel h-28 motion-safe:animate-pulse" />
        ))}
      </div>
      <div className="panel h-64 motion-safe:animate-pulse" />
    </div>
  );
}
