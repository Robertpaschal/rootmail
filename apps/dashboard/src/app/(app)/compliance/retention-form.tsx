"use client";

import { useState, useTransition } from "react";
import { Loader2, Save } from "lucide-react";
import { setRetentionPolicy } from "./actions";
import { askConfirm } from "@/components/app/ask-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { RetentionPolicy } from "@/lib/types";

const WINDOWS = [
  { v: "", label: "Forever" },
  { v: "30", label: "30 days" },
  { v: "90", label: "90 days" },
  { v: "180", label: "180 days" },
  { v: "365", label: "1 year" },
  { v: "730", label: "2 years" },
];

export function RetentionForm({ policy }: { policy: RetentionPolicy }) {
  const [days, setDays] = useState(policy.retention_days ? String(policy.retention_days) : "");
  const [mode, setMode] = useState<"redact" | "delete">(policy.retention_mode);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = async () => {
    setMsg(null);
    setErr(null);
    if (days) {
      const sure = await askConfirm({
        title: mode === "delete" ? "Delete older messages every day?" : "Empty older messages every day?",
        body: `Anything older than ${WINDOWS.find((w) => w.v === days)?.label} ${mode === "delete" ? "goes completely" : "loses its words and who it was to"}. It can't be brought back.`,
        action: "Start",
        danger: true,
      });
      if (!sure) return;
    }
    start(async () => {
      const res = await setRetentionPolicy(days ? Number(days) : null, mode);
      if (res.ok) {
        setMsg(
          days
            ? `Saved. ${res.affected === 1 ? "1 message is" : `${res.affected ?? 0} messages are`} already older than that and will be ${mode === "delete" ? "deleted" : "emptied"} within a day.`
            : "Saved. Messages are kept forever.",
        );
      } else {
        setErr(res.error ?? "Couldn't save that.");
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="window">Keep messages for</Label>
          <Select id="window" value={days} onChange={(e) => setDays(e.target.value)} className="max-sm:w-full w-52">
            {WINDOWS.map((w) => (
              <option key={w.v} value={w.v}>
                {w.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="mode">After that</Label>
          <Select
            id="mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as "redact" | "delete")}
            disabled={!days}
            className="max-sm:w-full w-52"
          >
            <option value="redact">Empty them, keep the proof</option>
            <option value="delete">Delete them</option>
          </Select>
        </div>
        <Button type="button" onClick={() => void save()} disabled={pending}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Save
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        An emptied message keeps what happened to it, and loses who it was to, its subject and its words.
      </p>
      {msg ? <p className="text-sm text-foreground">{msg}</p> : null}
      {err ? <p className="text-sm text-destructive">{err}</p> : null}
    </div>
  );
}
