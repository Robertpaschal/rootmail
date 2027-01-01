"use server";

import { revalidatePath } from "next/cache";
import { adminApi } from "@/lib/admin-api";

/** End an agreed price. The account goes back to what it bought itself, or Free. */
export async function deactivateCustomPlan(formData: FormData): Promise<void> {
  const orgId = String(formData.get("org_id") ?? "");
  if (!orgId) return;
  await adminApi.deactivateCustomPlan(orgId).catch(() => undefined);
  revalidatePath("/pricing");
}
