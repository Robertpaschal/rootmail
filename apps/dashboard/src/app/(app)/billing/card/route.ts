import { redirect } from "next/navigation";
import { api } from "@/lib/rootmail";

/** Straight to the page where the card is changed. Late-payment emails link here. */
export async function GET(): Promise<never> {
  const page = await api.cardPage().catch(() => null);
  redirect(page?.url ?? "/billing");
}
