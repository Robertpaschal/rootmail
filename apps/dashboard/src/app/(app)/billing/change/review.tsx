"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from "@stripe/react-stripe-js";
import { Check, Loader2, X } from "lucide-react";
import { EMAILS_PER_BLOCK, FREE_LIMITS, formatUsd, isPaidOrder } from "@rootmail/core/pricing";
import { LocalTime } from "@/components/app/local-time";
import { type Choice, KeepList } from "@/components/app/keep-list";
import { SheetBackdrop, useSheetDrag } from "@/components/app/phone-sheet";
import { Button } from "@/components/ui/button";
import type { Billing, PlanOrder, PlanPreview } from "@/lib/types";
import { cn } from "@/lib/utils";
import { changePlan, planNow, previewPlan, refreshPlan } from "../actions";

const num = (n: number) => n.toLocaleString("en-US");
const stripes = new Map<string, Promise<Stripe | null>>();
const stripeFor = (key: string) => {
  if (!stripes.has(key)) stripes.set(key, loadStripe(key));
  return stripes.get(key)!;
};

type Step =
  | { at: "loading" }
  | { at: "review"; preview: PlanPreview; error?: string }
  | { at: "working" }
  | { at: "paying"; secret: string; key: string }
  | { at: "confirming" }
  | { at: "done"; title: string; note: string }
  | { at: "error"; message: string };

/** What happens today, what waits, and one button. A sheet on a phone, a dialog beside a mouse. */
export function Review({
  billing,
  order,
  clients,
  members,
  onClose,
}: {
  billing: Billing;
  order: PlanOrder;
  clients: Choice[];
  members: Choice[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ at: "loading" });
  const free = !isPaidOrder(order);
  const paidBefore = billing.plan.paid;
  const mustChooseClients = free && paidBefore && clients.length > FREE_LIMITS.clients;
  const mustChooseMembers = free && paidBefore && members.length > FREE_LIMITS.members;
  const owners = members.filter((m) => m.owner).map((m) => m.id);
  const [keepClients, setKeepClients] = useState<string[]>(() => clients.slice(0, FREE_LIMITS.clients).map((c) => c.id));
  const [keepMembers, setKeepMembers] = useState<string[]>(() =>
    [...owners, ...members.filter((m) => !m.owner).map((m) => m.id)].slice(0, Math.max(FREE_LIMITS.members, owners.length)),
  );
  const backdrop = useRef<HTMLDivElement>(null);
  const busy = step.at === "working" || step.at === "confirming";
  const close = useCallback(() => {
    if (!busy) onClose();
  }, [busy, onClose]);
  const sheet = useSheetDrag<HTMLDivElement>({ open: !busy && step.at !== "paying", onClose: close, backdrop });

  useEffect(() => {
    let stale = false;
    void previewPlan(order).then((res) => {
      if (!stale) setStep(res.ok ? { at: "review", preview: res.value } : { at: "error", message: res.error });
    });
    return () => {
      stale = true;
    };
  }, [order]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const finish = useCallback(
    async (title: string, note: string) => {
      setStep({ at: "done", title, note });
      await refreshPlan();
      setTimeout(() => router.push("/billing"), 1_600);
    },
    [router],
  );

  const confirm = async (preview: PlanPreview) => {
    setStep({ at: "working" });
    const res = await changePlan(order, free && paidBefore ? { clients: keepClients, members: keepMembers } : undefined);
    if (!res.ok) return setStep({ at: "review", preview, error: res.error });
    const { state, checkout } = res.value;
    if (state === "checkout" && checkout) {
      if (checkout.kind === "redirect") return void window.location.assign(checkout.url);
      return setStep({ at: "paying", secret: checkout.client_secret, key: checkout.publishable_key });
    }
    await finish(
      free ? "You're moving to Free" : "Your plan has changed",
      preview.starts_now ? "It's ready to use now." : "You keep what you have until then.",
    );
  };

  /** The card went through. The account follows a moment later, so wait for it. */
  const paid = useCallback(async () => {
    setStep({ at: "confirming" });
    for (let i = 0; i < 20; i++) {
      const now = await planNow();
      if (now && now.blocks >= order.blocks && now.people >= order.people) {
        return finish("You're on Paid", "Thank you. Your receipt is on its way by email.");
      }
      await new Promise((r) => setTimeout(r, 1_500));
    }
    setStep({
      at: "done",
      title: "Payment received",
      note: "Your plan is taking a little longer to switch on. It will, and there's no need to pay again.",
    });
  }, [finish, order]);

  return createPortal(
    <>
      <SheetBackdrop onClose={close} backdropRef={backdrop} />
      <div className="fixed inset-0 z-[60] flex items-end justify-center md:items-center md:bg-black/50 md:p-6" onClick={close}>
        <div
          ref={sheet}
          role="dialog"
          aria-modal="true"
          aria-label="Review your plan"
          onClick={(e) => e.stopPropagation()}
          className="ui-content-enter relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[2rem] bg-card p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-e2 md:max-w-lg md:rounded-[2rem] md:p-8"
        >
          <span aria-hidden="true" className="mx-auto -mt-2 mb-4 block h-1.5 w-10 rounded-full bg-ink/15 md:hidden" />
          {!busy && step.at !== "done" ? (
            <button type="button" onClick={close} aria-label="Close" className="absolute right-4 top-4 z-10 grid size-10 place-items-center rounded-full bg-ink/5 text-muted-foreground hover:text-foreground">
              <X className="size-4" />
            </button>
          ) : null}

          {step.at === "loading" || busy ? (
            <div className="grid place-items-center gap-3 py-16 text-center">
              <Loader2 className="size-6 animate-spin text-brass-text" />
              <p className="text-sm text-muted-foreground">
                {step.at === "confirming" ? "Confirming your payment" : step.at === "working" ? "Setting it up" : "Working out your bill"}
              </p>
            </div>
          ) : step.at === "error" ? (
            <div className="py-8 pr-10">
              <h2 className="text-xl font-semibold tracking-tight">That can&apos;t be changed right now</h2>
              <p className="mt-2 text-sm text-muted-foreground">{step.message}</p>
              <Button variant="outline" className="mt-6" onClick={close}>
                Go back
              </Button>
            </div>
          ) : step.at === "paying" ? (
            <EmbeddedCheckoutProvider stripe={stripeFor(step.key)} options={{ clientSecret: step.secret, onComplete: () => void paid() }}>
              <EmbeddedCheckout />
            </EmbeddedCheckoutProvider>
          ) : step.at === "done" ? (
            <div className="grid place-items-center gap-2 py-14 text-center">
              <span className="mb-2 grid size-14 place-items-center rounded-full bg-brass text-brass-ink">
                <Check className="size-7" />
              </span>
              <h2 className="text-xl font-semibold tracking-tight">{step.title}</h2>
              <p className="max-w-xs text-sm text-muted-foreground">{step.note}</p>
            </div>
          ) : (
            <>
              <h2 className="pr-12 text-2xl font-semibold tracking-tight">{free ? "Move to Free" : paidBefore ? "Change your plan" : "Start your plan"}</h2>
              <WhatHappens preview={step.preview} order={order} free={free} first={!paidBefore} />
              {mustChooseClients ? (
                <KeepList title={`Choose ${FREE_LIMITS.clients} clients who can still send`} note="The rest keep their domains, people and history, and can't send." choices={clients} kept={keepClients} max={FREE_LIMITS.clients} onChange={setKeepClients} />
              ) : null}
              {mustChooseMembers ? (
                <KeepList title={`Choose ${FREE_LIMITS.members} people who can still sign in`} note="The rest stay on your team list and can come back any time." choices={members} kept={keepMembers} max={Math.max(FREE_LIMITS.members, owners.length)} onChange={setKeepMembers} />
              ) : null}
              {step.error ? <p role="alert" className="mt-5 rounded-xl bg-stopped-tint px-4 py-3 text-sm">{step.error}</p> : null}
              <Button className="mt-7 w-full" onClick={() => void confirm(step.preview)}>
                {free
                  ? "Move to Free"
                  : !paidBefore
                    ? "Continue to payment"
                    : step.preview.today_cents > 0
                      ? `Pay ${formatUsd(step.preview.today_cents)} and change`
                      : "Change plan"}
              </Button>
              {!free ? (
                <p className="mt-3 text-balance text-center text-sm text-muted-foreground">
                  {paidBefore ? "Charged to the card on your account." : "Cancel any time. Your first payment can be refunded for 14 days."}
                </p>
              ) : null}
            </>
          )}
        </div>
      </div>
    </>,
    document.body,
  );
}

function WhatHappens({ preview, order, free, first }: { preview: PlanPreview; order: PlanOrder; free: boolean; first: boolean }) {
  const { bill } = preview;
  const plan = [
    order.blocks > 0 ? `${num(order.blocks * EMAILS_PER_BLOCK)} emails a month` : null,
    order.people > 0 ? `${num(order.people)} people` : null,
  ].filter(Boolean) as string[];
  const when = preview.later_at ? <LocalTime iso={preview.later_at} mode="date" /> : null;
  const rows: { when: React.ReactNode; what: React.ReactNode; cents?: number }[] = [];
  if (first && !free) {
    rows.push({ when: "Today", what: plan.join(" and ") || "Your extras", cents: preview.today_cents });
    rows.push({ when: bill.interval === "year" ? "Every year" : "Every month", what: "Until you change or cancel", cents: bill.cents });
  } else if (free) {
    rows.push({ when: when ?? "Today", what: `${num(FREE_LIMITS.emails)} emails, ${num(FREE_LIMITS.people)} people and ${FREE_LIMITS.clients} clients, at no cost` });
    rows.push({ when: "Always", what: "Everything you've made is kept" });
  } else {
    if (preview.starts_now) rows.push({ when: "Today", what: "The difference for the rest of this period", cents: preview.today_cents });
    rows.push({ when: when ?? "Next bill", what: plan.join(" and ") || "Your extras", cents: bill.cents });
  }
  return (
    <ol className="mt-6 space-y-5">
      {rows.map((r, i) => (
        <li key={i} className="flex gap-4">
          <span aria-hidden="true" className={cn("mt-1 size-3 shrink-0 rounded-full", i === 0 ? "bg-brass" : "bg-ink/15")} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">{r.when}</span>
            <span className="block text-sm text-muted-foreground">{r.what}</span>
          </span>
          {r.cents !== undefined ? <span className="text-lg font-semibold tabular-nums">{formatUsd(r.cents)}</span> : null}
        </li>
      ))}
    </ol>
  );
}
