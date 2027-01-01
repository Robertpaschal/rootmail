"use server";

import { revalidatePath } from "next/cache";
import { ApiError, ConnectionError, api } from "@/lib/rootmail";
import type { PlanChange, PlanOrder, PlanPreview } from "@/lib/types";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** The API's own words when it has some: they already say what to do next. */
async function attempt<T>(run: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await run() };
  } catch (err) {
    if (err instanceof ApiError || err instanceof ConnectionError) return { ok: false, error: err.message };
    return { ok: false, error: "That didn't go through, so nothing has changed. Please try again." };
  }
}

export async function previewPlan(order: PlanOrder): Promise<Result<PlanPreview>> {
  return attempt(() => api.previewPlan(order));
}

export async function changePlan(
  order: PlanOrder,
  keep?: { clients: string[]; members: string[] },
): Promise<Result<PlanChange>> {
  const res = await attempt(() => api.changePlan(order, keep));
  // Limits show all over the app, so everything is read again.
  if (res.ok) revalidatePath("/", "layout");
  return res;
}

export async function keepPlan(): Promise<Result<null>> {
  const res = await attempt(async () => {
    await api.keepPlan();
    return null;
  });
  revalidatePath("/billing");
  return res;
}

export async function setSpendingLimit(cents: number | null): Promise<Result<null>> {
  const res = await attempt(async () => {
    await api.setSpendingLimit(cents);
    return null;
  });
  revalidatePath("/billing");
  return res;
}

/** Has the payment reached the account yet? The provider tells the API a moment later. */
export async function planNow(): Promise<{ blocks: number; people: number; paid: boolean } | null> {
  const b = await api.getBilling().catch(() => null);
  return b ? { blocks: b.plan.blocks, people: b.plan.people, paid: b.plan.paid } : null;
}

export async function refreshPlan(): Promise<void> {
  revalidatePath("/", "layout");
}
