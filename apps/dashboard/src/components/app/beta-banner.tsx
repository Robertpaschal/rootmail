import Link from "next/link";
import { MessageSquareHeart } from "lucide-react";
import { api } from "@/lib/rootmail";

/**
 * The "you are testing an unfinished product" strip.
 *
 * A beta tester who forgets they are testing files no bugs — they just quietly
 * decide the product is mediocre and stop opening it. So this stays visible on
 * every page rather than appearing once at signup, and it asks for the thing we
 * actually need instead of merely announcing a status.
 *
 * Confirmed inboxes are a rule of Rootmail's own setup. A tester whose mail goes
 * through their own provider can write to anyone, so they aren't told otherwise.
 *
 * The feedback route is the SAME support inbox a paying customer uses, not a
 * form that drops into a spreadsheet nobody reads. A tester who writes to us
 * gets a reply from a person, which is the only thing that keeps them writing.
 */
export async function BetaBanner() {
  const ours = (await api.sendingAccess().catch(() => null))?.required ?? false;
  return (
    <div className="bg-secondary">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm md:px-8">
        <span className="rounded-full bg-brass-tint px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-brass-text">
          Beta
        </span>
        {ours ? (
          <>
            <span className="text-muted-foreground">Test with confirmed inboxes.</span>
            <Link href="/testing#test-inboxes" className="inline-flex min-h-8 items-center font-medium text-foreground underline underline-offset-4 hover:no-underline">Set up test inboxes</Link>
          </>
        ) : (
          <span className="text-muted-foreground">Tell us what gets in your way.</span>
        )}
        {/* Support lives in a pane on the assistant surface, not its own route —
            so this points where the pane actually is rather than inventing a
            URL. If that pane ever grows a deep link, this is the caller to fix. */}
        <Link
          href="/assistant?pane=support"
          className="inline-flex min-h-8 items-center gap-1.5 font-medium text-foreground underline underline-offset-4 hover:no-underline sm:ml-auto"
        >
          <MessageSquareHeart className="size-4" />
          Share feedback
        </Link>
      </div>
    </div>
  );
}
