"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

const ADDRESSES = ["team@acme.com", "news@acme.com", "bloom.co"] as const;
type Road = "own" | "rootmail";
const ROADS: Road[] = ["own", "rootmail"];
/** What connecting each one takes, as the API reads it. */
const PROVIDERS = [
  { id: "ses", name: "SES", connect: '{ "provider": "ses", "access_key_id": "AKIA…", "secret_access_key": "…" }' },
  { id: "mailgun", name: "Mailgun", connect: '{ "provider": "mailgun", "api_key": "key-…", "domain": "acme.com" }' },
  { id: "smtp", name: "SMTP", connect: '{ "provider": "smtp", "host": "smtp.acme.com", "port": 587, … }' },
] as const;

/**
 * Who carries an address or a customer is one field. Press a row and it changes
 * sides, press a provider and the call that connects it is written underneath,
 * with the real routes and the real fields.
 */
export function TwoRoads() {
  const [road, setRoad] = useState<Road[]>(["own", "rootmail", "own"]);
  const [provider, setProvider] = useState(1);
  const [last, setLast] = useState<number | "connect">("connect");
  const call = last === "connect"
    ? ["POST /v1/sending-provider", PROVIDERS[provider].connect]
    : [`PATCH ${last === 2 ? "/v1/sub-tenants/:id" : "/v1/senders/:id"}`, `{ "sends_through": "${road[last]}" }`];
  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {ROADS.map((r) => (
          <div key={r} className={cn("min-w-0 rounded-[1.5rem] p-3 sm:p-4", r === "own" ? "bg-[hsl(222_22%_13%)] text-[hsl(40_33%_96%)]" : "bg-[hsl(41_90%_60%)] text-[hsl(30_40%_10%)]")}>
            <p className="text-sm font-semibold">{r === "own" ? "Your provider" : "Rootmail's setup"}</p>
            {r === "own" ? (
              <div role="group" aria-label="Your provider" className="mt-3 flex gap-1 rounded-xl bg-white/10 p-1">
                {PROVIDERS.map((p, i) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={provider === i}
                    onClick={() => { setProvider(i); setLast("connect"); }}
                    className={cn("press min-h-8 flex-1 rounded-lg px-1 text-[11px] font-semibold transition-colors sm:text-xs", provider === i ? "bg-[hsl(40_33%_96%)] text-[hsl(222_22%_13%)]" : "text-white/75 hover:text-white")}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-3 flex min-h-10 items-center text-[13px] leading-snug">Nothing to connect.</p>
            )}
            <ul className="mt-2 grid min-h-[9.25rem] grid-cols-[minmax(0,1fr)] content-start gap-2">
              {ADDRESSES.map((a, i) => road[i] !== r ? null : (
                <li key={a} className="road-chip">
                  <button
                    type="button"
                    onClick={() => { setRoad((x) => x.map((y, j) => (j === i ? (y === "own" ? "rootmail" : "own") : y))); setLast(i); }}
                    aria-label={`${a}: move to ${r === "own" ? "Rootmail's setup" : "your provider"}`}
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
      <p className="min-h-[5.5rem] break-words rounded-[1.25rem] bg-card px-4 py-3.5 font-mono text-[12.5px] leading-relaxed" data-fact aria-live="polite">
        <span className="text-ink-muted">{call[0]}</span>
        <br />
        {call[1]}
      </p>
    </div>
  );
}
