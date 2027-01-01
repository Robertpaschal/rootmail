"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { FileUp, Loader2, Plus, UserPlus, X } from "lucide-react";
import { importContactsAction, upsertContact, type UpsertState } from "./actions";
import { type Column, fieldName, guessColumns, hasLeft, readTable, toContacts } from "@/lib/csv";
import { FileDrop } from "@/components/app/file-drop";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { ImportResult } from "@/lib/types";
import { keepTyped } from "@/lib/keep-typed";

type Mode = "one" | "import";

/**
 * The single "Add people" flow for the Audience hub: add one person by hand, or
 * import a file — and optionally drop the imports straight into an audience
 * (existing or named-on-the-spot). Owns its own reveal: a right-aligned trigger
 * row and a full-width panel beneath.
 */
export function AddPeople({
  lists,
  defaultMode = "one",
  defaultOpen = false,
}: {
  lists: { id: string; name: string }[];
  defaultMode?: Mode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [mode, setMode] = useState<Mode>(defaultMode);

  return (
    <div>
      <div className="flex justify-end">
        <Button size="sm" variant={open ? "outline" : "default"} onClick={() => setOpen((v) => !v)}>
          {open ? <X className="size-4" /> : <Plus className="size-4" />}
          {open ? "Close" : "Add people"}
        </Button>
      </div>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="overflow-hidden"
          >
            <div className="mt-3 rounded-2xl bg-card p-5 shadow-e1">
              <AddPeoplePanel lists={lists} mode={mode} onMode={setMode} />
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/**
 * The mode switcher plus whichever form it selects — no card, no reveal.
 *
 * Split out so the same thing can be the WHOLE screen when someone has nothing
 * yet and has chosen to add their first person, instead of a panel unfolding
 * beneath an empty state that says there's nothing here.
 */
export function AddPeoplePanel({
  lists,
  mode,
  onMode,
}: {
  lists: { id: string; name: string }[];
  mode: Mode;
  onMode: (m: Mode) => void;
}) {
  return (
    <>
      <div className="mb-4 flex gap-2">
        {(
          [
            { id: "one", label: "One person", icon: UserPlus },
            { id: "import", label: "Import a file", icon: FileUp },
          ] as const
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => onMode(m.id)}
            className={cn(
              "inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors",
              mode === m.id ? "border-ink bg-secondary text-foreground" : "text-muted-foreground hover:bg-secondary",
            )}
          >
            <m.icon className="size-4" /> {m.label}
          </button>
        ))}
      </div>
      {mode === "one" ? <AddOnePerson /> : <ImportPeople lists={lists} />}
    </>
  );
}

/** Standalone: owns the mode so the page can drop it into a focused view. */
export function AddPeopleStandalone({
  lists,
  initialMode = "one",
}: {
  lists: { id: string; name: string }[];
  initialMode?: Mode;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  return <AddPeoplePanel lists={lists} mode={mode} onMode={setMode} />;
}

function AddOnePerson() {
  const [state, formAction, pending] = useActionState<UpsertState | null, FormData>(upsertContact, null);
  return (
    <form {...keepTyped} action={formAction} className="grid gap-3 sm:grid-cols-2">
      <div className="grid gap-1.5">
        <Label htmlFor="c-email">Email</Label>
        <Input id="c-email" name="email" type="email" placeholder="ada@example.com" required autoFocus />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="c-name">Name (optional)</Label>
        <Input id="c-name" name="name" placeholder="Ada Lovelace" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="c-phone">Phone (optional)</Label>
        <Input id="c-phone" name="phone" placeholder="+1 555 0100" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="c-tags">Tags (optional)</Label>
        <Input id="c-tags" name="tags" placeholder="vip, beta" className="font-mono" />
      </div>
      <div className="sm:col-span-2">
        <p className="mb-2 text-xs text-muted-foreground">
          Tags like “vip” or “trial” let you target people in campaigns. Adding an existing email updates
          that person.
        </p>
        {state?.error ? <p className="mb-2 text-sm text-destructive">{state.error}</p> : null}
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />}
          {pending ? "Saving…" : "Add person"}
        </Button>
      </div>
    </form>
  );
}

const COLUMN_CHOICES: [Column, string][] = [
  ["email", "Email address"],
  ["name", "Full name"],
  ["first_name", "First name"],
  ["last_name", "Last name"],
  ["tags", "Tags"],
  ["status", "Subscribed or not"],
  ["left", "Says they left"],
  ["skip", "Leave it out"],
];

const people = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "person" : "people"}`;

function ImportPeople({ lists }: { lists: { id: string; name: string }[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  /** Corrections to our guess at a column, by position. */
  const [changed, setChanged] = useState<Record<number, Column>>({});
  // "" = no audience · "new" = create one with the name below · else a list id
  const [dest, setDest] = useState("");
  const [newName, setNewName] = useState("");
  // The first people in swap the empty page for the full one, and this form with
  // it, so the new form picks up what the old one had to say.
  const [result, setResult] = useState<ImportResult | null>(justImported);
  useEffect(() => {
    justImported = null;
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(0);
  const [pending, start] = useTransition();

  const table = useMemo(() => readTable(text), [text]);
  const guess = useMemo(() => guessColumns(table), [table]);
  const columns = useMemo(() => guess.map((c, i) => changed[i] ?? c), [guess, changed]);
  const { entries, without } = useMemo(() => toContacts(table, columns), [table, columns]);
  const left = useMemo(() => entries.filter((e) => hasLeft(e.status)).length, [entries]);
  // Deliberately not remembered between imports: the affirmation is about THIS
  // list, and a box that stays ticked stops being a statement about anything.
  const [permission, setPermission] = useState(false);

  const load = (next: string, name: string | null) => {
    setText(next);
    setFileName(name);
    setChanged({});
    setResult(null);
    setError(null);
  };

  const run = () => {
    setResult(null);
    setError(null);
    if (!permission) return void setError("Tick the box to confirm these people agreed to hear from you.");
    if (dest === "new" && !newName.trim()) return void setError("Name the new audience, or choose no audience.");
    start(async () => {
      // A big list goes up in parts, so none of it is too large to take.
      const sum: ImportResult = { object: "import_result", kind: "contacts", total: 0, imported: 0, invalid: 0, updated: 0, suppressed: 0, skipped: 0, added_to_list: 0 };
      let listId = dest === "new" ? undefined : dest || undefined;
      for (let i = 0; i < entries.length; i += PART) {
        setDone(i);
        const res = await importContactsAction(entries.slice(i, i + PART), {
          listId,
          newAudienceName: dest === "new" && !listId ? newName : undefined,
          permissionConfirmed: permission,
        });
        if (res.error || !res.result) {
          setError(`${res.error ?? "That didn't import."}${i > 0 ? ` The first ${people(i)} came in. Importing the file again won't add them twice.` : ""}`);
          if (i > 0) router.refresh();
          return;
        }
        listId = res.listId ?? listId;
        for (const k of ["total", "imported", "invalid", "updated", "suppressed", "skipped", "added_to_list"] as const) sum[k] = (sum[k] ?? 0) + (res.result[k] ?? 0);
      }
      setResult(sum);
      justImported = sum;
      setTimeout(() => (justImported = null), 5_000);
      setText("");
      setFileName(null);
      setChanged({});
      setPermission(false);
      router.refresh();
    });
  };

  const hasEmail = columns.includes("email");

  return (
    <div className="space-y-5">
      <FileDrop accept=".csv,.tsv,.txt,.json,text/csv,text/plain" label="Drop your CSV here, or press to choose it" fileName={fileName} onText={(t, f) => load(t, f.name)} />
      {fileName ? null : (
        <div className="grid gap-1.5">
          <Label htmlFor="paste-people">Or paste it</Label>
          <Textarea
            id="paste-people"
            rows={4}
            value={text}
            onChange={(e) => load(e.target.value, null)}
            placeholder={"email,first name,tags\njane@yourcompany.com,Jane,vip"}
            className="font-mono text-xs"
          />
        </div>
      )}

      {table.rows.length > 0 ? (
        <section aria-labelledby="match-title" className="space-y-3">
          <div>
            <h3 id="match-title" className="text-sm font-semibold">Check the columns</h3>
            <p className="text-sm text-muted-foreground">Each one is stored as the thing on the right.</p>
          </div>
          <ul className="space-y-1.5">
            {table.headers.map((h, i) => (
              <li key={i} className={cn("grid items-center gap-x-4 gap-y-2 rounded-xl bg-muted/50 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_15rem]", columns[i] === "skip" && "opacity-70")}>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{h}</p>
                  <p className="truncate text-xs text-muted-foreground">{table.rows.find((r) => r[i])?.[i] ?? "Empty"}</p>
                </div>
                <Select
                  aria-label={`What ${h} is`}
                  value={columns[i]}
                  onChange={(e) => {
                    const c = e.target.value as Column;
                    // One column of addresses: choosing another lets go of the first.
                    setChanged((m) => ({ ...m, ...(c === "email" ? Object.fromEntries(columns.flatMap((x, j) => (x === "email" ? [[j, "keep"]] : []))) : {}), [i]: c }));
                  }}
                  className="h-10 w-full"
                >
                  {COLUMN_CHOICES.map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                  <option value="keep">Keep as “{fieldName(h)}”</option>
                </Select>
              </li>
            ))}
          </ul>
          <div aria-live="polite" className="space-y-1 text-sm">
            {!hasEmail ? (
              <p className="text-destructive">Pick the column that holds the email addresses.</p>
            ) : (
              <p><span className="font-medium">{people(entries.length - left)} to add.</span>{left > 0 ? ` ${people(left)} had already left, so they go on your do-not-send list instead.` : ""}</p>
            )}
            {hasEmail && without > 0 ? <p className="text-muted-foreground">{without.toLocaleString("en-US")} {without === 1 ? "row has" : "rows have"} no email address and {without === 1 ? "is" : "are"} left out.</p> : null}
          </div>
        </section>
      ) : text.trim() ? (
        <p className="text-sm text-destructive">There are no people in that. It needs at least one column of email addresses.</p>
      ) : null}

      {entries.length > 0 ? (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <div className="grid w-full gap-1.5 sm:w-60">
              <Label htmlFor="dest">Audience</Label>
              <Select id="dest" value={dest} onChange={(e) => setDest(e.target.value)} className="h-11 w-full">
                <option value="">None, just add them</option>
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
                <option value="new">A new audience</option>
              </Select>
            </div>
            {dest === "new" ? (
              <div className="grid w-full gap-1.5 sm:w-60">
                <Label htmlFor="new-name">Its name</Label>
                <Input id="new-name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Newsletter" />
              </div>
            ) : null}
          </div>

          {/* The one control on this screen that is not about convenience. An
              uploaded list is where someone else's consent problem becomes ours, so
              it is stated plainly, required, and recorded against the import. */}
          <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-muted/50 p-4 text-sm">
            <input type="checkbox" checked={permission} onChange={(e) => setPermission(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-primary" />
            <span>
              <span className="font-medium">Everyone on this list gave me permission to email them.</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">Bought, rented and scraped lists aren&apos;t allowed. We keep a record of this with the import.</span>
            </span>
          </label>

          <Button type="button" onClick={run} disabled={pending} aria-busy={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <FileUp />}
            {pending ? (entries.length > PART ? `Importing, ${done.toLocaleString("en-US")} of ${entries.length.toLocaleString("en-US")}` : "Importing…") : `Import ${people(entries.length)}`}
          </Button>
        </>
      ) : null}

      {result ? <ImportDone result={result} /> : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}

const PART = 2_000;
let justImported: ImportResult | null = null;

function ImportDone({ result: r }: { result: ImportResult }) {
  const lines = [
    r.updated ? `${people(r.updated)} you already had got the new tags and details.` : null,
    r.added_to_list ? `${people(r.added_to_list)} joined the audience.` : null,
    r.suppressed ? `${people(r.suppressed)} had already left and went on your do-not-send list.` : null,
    r.skipped ? `${people(r.skipped)} had a status we couldn't read, so they were left out. Change that column and import again to bring them in.` : null,
    r.invalid ? `${r.invalid.toLocaleString("en-US")} ${r.invalid === 1 ? "address wasn't" : "addresses weren't"} valid.` : null,
  ].filter(Boolean);
  return (
    <div role="status" className="rounded-xl bg-muted/50 p-4 text-sm">
      <p className="font-medium">{people(r.imported)} added.</p>
      {lines.map((l) => (
        <p key={l} className="mt-0.5 text-muted-foreground">{l}</p>
      ))}
    </div>
  );
}
