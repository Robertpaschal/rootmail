import { BillingLivePoll } from "./live-poll";
import { PlansClosedNote } from "./plans-closed-note";

// A live poller keeps every billing page current while a payment settles.
export default function BillingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <span hidden className="plan-page" />
      <BillingLivePoll />
      <PlansClosedNote />
      {children}
    </>
  );
}
