import Link from "next/link";
import { ourSetup, ourSetupLimit } from "@/lib/our-setup";
import { api } from "@/lib/rootmail";

/** Explain the restriction at the moment someone chooses recipients. */
export async function SendingAccessNote() {
  try {
    const access = await api.sendingAccess();
    if (!access.required) return null;
    const ready = access.data.filter(r => r.status === "verified");
    return (
      <aside className="mb-5 rounded-2xl bg-card p-4 shadow-e1 text-sm">
        <p className="font-medium">Send to inboxes that have confirmed</p>
        <p className="mt-1 text-muted-foreground">
          {ourSetupLimit(ourSetup(access))} Each one confirms once, from an email Amazon sends them.
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          {ready.length ? `Confirmed: ${ready.slice(0, 3).map(r => r.email).join(", ")}${ready.length > 3 ? "…" : ""}` : "Start by confirming your own inbox."}
        </p>
        <Link href="/testing#test-inboxes" className="mt-2 inline-block font-medium text-foreground underline underline-offset-4 hover:no-underline">Add or check inboxes</Link>
      </aside>
    );
  } catch {
    return <p className="mb-4 text-sm text-muted-foreground">We couldn't check which inboxes you can send to. <Link className="text-foreground underline underline-offset-4 hover:no-underline" href="/testing#test-inboxes">Look at your test inboxes before sending.</Link></p>;
  }
}
