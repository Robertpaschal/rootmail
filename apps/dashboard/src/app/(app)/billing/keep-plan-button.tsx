"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { keepPlan } from "./actions";

export function KeepPlanButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await keepPlan();
          if (!res.ok) return void toast.error(res.error);
          toast.success("Your plan carries on as it is.");
          router.refresh();
        })
      }
    >
      {pending ? "Keeping it…" : "Keep my plan"}
    </Button>
  );
}
