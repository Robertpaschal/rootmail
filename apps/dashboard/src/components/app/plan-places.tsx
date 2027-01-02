"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { KeepList, type Choice } from "@/components/app/keep-list";
import { usePurchasesOpen } from "@/components/app/purchases";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { savePlaces } from "./plan-places-actions";

/**
 * Shown only while a plan has left someone out: who has the places, and a way to
 * hand them to someone else. The same list the plan change asks with.
 */
export function PlanPlaces({ kind, choices, active, max }: { kind: "clients" | "members"; choices: Choice[]; active: string[]; max: number }) {
  const router = useRouter();
  const onSale = usePurchasesOpen();
  const [kept, setKept] = useState(active);
  const [pending, start] = useTransition();
  const changed = kept.length !== active.length || kept.some((id) => !active.includes(id));
  const clients = kind === "clients";
  return (
    <Card className="mb-5 p-5 sm:p-6">
      <KeepList
        className=""
        title={clients ? `Your plan has room for ${max} clients` : `Your plan has room for ${max} people`}
        note={clients ? "The others keep everything and can't send. Choose who sends." : "The others stay on this list and can't sign in. Choose who does."}
        choices={choices}
        kept={kept}
        max={max}
        onChange={setKept}
      />
      <div className="mt-5 flex flex-wrap gap-2">
        <Button
          disabled={!changed || pending}
          onClick={() =>
            start(async () => {
              const res = await savePlaces(kind, active.filter((id) => !kept.includes(id)), kept.filter((id) => !active.includes(id)));
              if (res.error) return void toast.error(res.error);
              toast.success("Saved.");
              router.refresh();
            })
          }
        >
          {pending ? "Saving…" : "Save"}
        </Button>
        <a href="/billing/change" className={cn(buttonVariants({ variant: "outline" }))}>
          {onSale ? "Get room for everyone" : "See the plans"}
        </a>
      </div>
    </Card>
  );
}
