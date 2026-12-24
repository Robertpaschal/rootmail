import { api } from "@/lib/rootmail";

/** Says plainly, on every billing page, that nothing can be bought yet. The API
 * refuses the purchase either way; this saves someone building an order first. */
export async function PlansClosedNote() {
  const billing = await api.getBilling().catch(() => null);
  if (billing?.purchases_open !== false) return null;
  return (
    <p role="status" className="mb-6 rounded-lg bg-secondary p-4 text-sm">
      <span className="font-medium">Paid plans aren&apos;t open yet.</span>{" "}
      <span className="text-muted-foreground">These are the prices to expect. No card is taken and nobody is charged.</span>
    </p>
  );
}
