"use server";

import { revalidatePath } from "next/cache";
import { ApiError, ConnectionError, api } from "@/lib/rootmail";

/** Frees places before filling them, so the plan's limit is never passed on the way. */
export async function savePlaces(kind: "clients" | "members", leaving: string[], joining: string[]): Promise<{ error?: string }> {
  const set = (id: string, active_on_plan: boolean) =>
    kind === "clients" ? api.updateSubTenant(id, { active_on_plan }) : api.updateMember(id, { active_on_plan });
  try {
    for (const id of leaving) await set(id, false);
    for (const id of joining) await set(id, true);
    return {};
  } catch (err) {
    if (err instanceof ApiError || err instanceof ConnectionError) return { error: err.message };
    return { error: "That didn't save. Please try again." };
  } finally {
    revalidatePath(kind === "clients" ? "/sub-tenants" : "/members");
  }
}
