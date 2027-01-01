"use client";

import { useState } from "react";
import { Cloud } from "lucide-react";
import { cn } from "@/lib/utils";

const ADDRESSES = ["team@yourapp.com", "news@yourapp.com", "northlakegym.com"] as const;
const ROADS = [
  { id: "own", label: "Your Amazon" },
  { id: "rootmail", label: "Rootmail's setup" },
] as const;
type Road = (typeof ROADS)[number]["id"];

/**
 * Which account an address or a customer goes through is one field. Press a row
 * and it changes sides; the request that does it is written underneath, with
 * the real route and the real field.
 */
export function TwoRoads() {
  const [road, setRoad] = useState<Road[]>(["own", "rootmail", "own"]);
  const [last, setLast] = useState(1);
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {ROADS.map((r) => (
          <div key={r.id} className={cn("min-w-0 rounded-[1.5rem] p-3 sm:p-4", r.id === "own" ? "bg-[hsl(222_22%_13%)] text-[hsl(40_33%_96%)]" : "bg-[hsl(41_90%_60%)] text-[hsl(30_40%_10%)]")}>
            <p className="flex min-h-7 items-center gap-2 text-sm font-semibold">
              {r.id === "own" ? <Cloud className="size-4 shrink-0" aria-hidden="true" /> : null}
              {r.label}
            </p>
            <ul className="mt-3 grid grid-cols-[minmax(0,1fr)] min-h-[9.25rem] content-start gap-2">
              {ADDRESSES.map((a, i) => road[i] !== r.id ? null : (
                <li key={a} className="road-chip">
                  <button
                    type="button"
                    onClick={() => { setRoad((x) => x.map((y, j) => (j === i ? (y === "own" ? "rootmail" : "own") : y))); setLast(i); }}
                    aria-label={`${a}: move to ${r.id === "own" ? "Rootmail's setup" : "your Amazon SES"}`}
                    className="press min-h-11 w-full truncate rounded-xl bg-[hsl(40_33%_98%)] px-2.5 text-left font-mono text-[11px] text-[hsl(30_10%_10%)] shadow-e1 sm:px-3 sm:text-[13px]"
                  >
                    {a}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="break-words rounded-[1.25rem] bg-card px-4 py-3.5 font-mono text-[12.5px] leading-relaxed" data-fact aria-live="polite">
        <span className="text-ink-muted">PATCH {last === 2 ? "/v1/sub-tenants/:id" : "/v1/senders/:id"}</span>
        <br />
        {`{ "sends_through": "${road[last]}" }`}
      </p>
    </div>
  );
}
