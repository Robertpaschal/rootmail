"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { FileUp, Loader2, ShieldCheck, X } from "lucide-react";
import { importSuppressionsAction } from "./actions";
import { readTable, REASON_LABEL, type Reason, reasonFromFileName, toSuppressions } from "@/lib/csv";
import { FileDrop } from "@/components/app/file-drop";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ImportResult } from "@/lib/types";

const REASON_SAYS: Record<Reason, string> = {
  bounce: "bounced",
  complaint: "marked us as spam",
  unsubscribe: "unsubscribed",
  manual: "were blocked by hand",
};

/**
 * Import a previous provider's suppression list — the "don't email these
 * addresses" memory that protects your reputation when you migrate. Owns its
 * reveal; `defaultOpen` lets ?import=suppressions deep-link it open.
 */
export function SuppressionsImport({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  /** Why, for the addresses whose row doesn't say. */
  const [rest, setRest] = useState<Reason>("unsubscribe");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const { entries: read, without } = useMemo(() => toSuppressions(readTable(text)), [text]);
  const unsaid = read.filter((e) => !e.reason).length;
  const entries = useMemo(() => read.map((e) => ({ email: e.email, reason: e.reason ?? rest })), [read, rest]);
  const counts = (Object.keys(REASON_LABEL) as Reason[])
    .map((r) => [r, entries.filter((e) => e.reason === r).length] as const)
    .filter(([, n]) => n > 0);

  const load = (next: string, name: string | null) => {
    setText(next);
    setFileName(name);
    setRest(reasonFromFileName(name) ?? "unsubscribe");
    setResult(null);
    setError(null);
  };

  const run = () => {
    setResult(null);
    setError(null);
    start(async () => {
      const sum: ImportResult = { object: "import_result", kind: "suppressions", total: 0, imported: 0, invalid: 0, duplicates: 0 };
      for (let i = 0; i < entries.length; i += 5_000) {
        const res = await importSuppressionsAction(entries.slice(i, i + 5_000));
        if (res.error || !res.result) return void setError(res.error ?? "That didn't import. Try again.");
        for (const k of ["total", "imported", "invalid", "duplicates"] as const) sum[k] = (sum[k] ?? 0) + (res.result[k] ?? 0);
      }
      setResult(sum);
      setText("");
      setFileName(null);
      router.refresh();
    });
  };

  return (
    <div id="suppressions">
      <Button size="sm" variant={open ? "outline" : "default"} onClick={() => setOpen((v) => !v)}>
        {open ? <X className="size-4" /> : <ShieldCheck className="size-4" />}
        {open ? "Close" : "Import a do-not-send list"}
      </Button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="overflow-hidden"
          >
            <div className="mt-3 space-y-5 rounded-2xl bg-card p-5 shadow-e1">
              <p className="text-sm text-muted-foreground">
                Bring the export from Amazon SES, Mailgun, SendGrid, Postmark or Resend as it is. We never email anyone on it.
              </p>
              <FileDrop accept=".csv,.tsv,.txt,.json,text/csv,text/plain" label="Drop the export here, or press to choose it" fileName={fileName} onText={(t, f) => load(t, f.name)} />
              {fileName ? null : (
                <div className="grid gap-1.5">
                  <Label htmlFor="paste-suppressions">Or paste it</Label>
                  <Textarea
                    id="paste-suppressions"
                    rows={4}
                    value={text}
                    onChange={(e) => load(e.target.value, null)}
                    placeholder={"email,reason\njane@yourcompany.com,bounced"}
                    className="font-mono text-xs"
                  />
                </div>
              )}
              {entries.length > 0 ? (
                <>
                  {unsaid > 0 ? (
                    <div className="grid w-full gap-1.5 sm:w-72">
                      <Label htmlFor="rest-reason">{unsaid === entries.length ? "The file doesn't say why. They" : `${unsaid.toLocaleString("en-US")} don't say why. They`}</Label>
                      <Select id="rest-reason" value={rest} onChange={(e) => setRest(e.target.value as Reason)} className="h-11 w-full">
                        {(Object.keys(REASON_LABEL) as Reason[]).map((r) => (
                          <option key={r} value={r}>{REASON_SAYS[r]}</option>
                        ))}
                      </Select>
                    </div>
                  ) : null}
                  <dl aria-live="polite" className="flex flex-wrap gap-2 text-sm">
                    {counts.map(([r, n]) => (
                      <div key={r} className="flex items-baseline gap-1.5 rounded-xl bg-muted/50 px-3.5 py-2">
                        <dd className="order-first font-semibold tabular-nums">{n.toLocaleString("en-US")}</dd>
                        <dt className="text-muted-foreground">{REASON_LABEL[r]}</dt>
                      </div>
                    ))}
                  </dl>
                  {without > 0 ? <p className="text-sm text-muted-foreground">{without.toLocaleString("en-US")} {without === 1 ? "row has" : "rows have"} no email address and {without === 1 ? "is" : "are"} left out.</p> : null}
                  <Button type="button" onClick={run} disabled={pending} aria-busy={pending}>
                    {pending ? <Loader2 className="animate-spin" /> : <FileUp />}
                    {pending ? "Importing…" : `Never email ${entries.length === 1 ? "this address" : `these ${entries.length.toLocaleString("en-US")} addresses`}`}
                  </Button>
                </>
              ) : text.trim() ? (
                <p className="text-sm text-destructive">There are no email addresses in that.</p>
              ) : null}
              {result ? (
                <p role="status" className="rounded-xl bg-muted/50 p-4 text-sm">
                  <span className="font-medium">{result.imported.toLocaleString("en-US")} {result.imported === 1 ? "address" : "addresses"} added to your do-not-send list.</span>
                  {result.duplicates ? <span className="text-muted-foreground"> {result.duplicates.toLocaleString("en-US")} {result.duplicates === 1 ? "was" : "were"} already on it.</span> : null}
                  {result.invalid ? <span className="text-muted-foreground"> {result.invalid.toLocaleString("en-US")} {result.invalid === 1 ? "wasn't a valid address" : "weren't valid addresses"}.</span> : null}
                </p>
              ) : null}
              {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
