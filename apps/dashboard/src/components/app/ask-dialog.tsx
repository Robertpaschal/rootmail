"use client";

import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { safeUrl } from "@/lib/email-doc";

/**
 * The product's own question, in place of the browser's confirm() and prompt().
 * Call `askConfirm()` or `askText()` from any client code and await the answer;
 * the one host in the root layout draws it. Escape, a press outside and Cancel
 * all mean no.
 */
interface Confirm {
  title: string;
  body?: string;
  /** What the button does, in the same words as the button that led here. */
  action: string;
  /** For things that can't be undone. */
  danger?: boolean;
}
interface Text {
  title: string;
  label: string;
  value?: string;
  placeholder?: string;
  action: string;
  /** Says what is wrong with the answer, or nothing when it is fine. */
  check?: (value: string) => string | null;
}
type Question = (Confirm & { kind: "confirm" }) | (Text & { kind: "text" });

let show: ((q: Question) => Promise<string | null>) | null = null;

export async function askConfirm(q: Confirm): Promise<boolean> {
  return (await show?.({ ...q, kind: "confirm" })) != null;
}

/** The typed answer, "" when it was cleared, or null when they said no. */
export async function askText(q: Text): Promise<string | null> {
  return (await show?.({ ...q, kind: "text" })) ?? null;
}

export function AskHost() {
  const [q, setQ] = useState<Question | null>(null);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const answer = useRef<((v: string | null) => void) | null>(null);

  useEffect(() => {
    show = (next) =>
      new Promise((resolve) => {
        answer.current?.(null);
        answer.current = resolve;
        setValue(next.kind === "text" ? (next.value ?? "") : "");
        setError(null);
        setQ(next);
        setOpen(true);
      });
    return () => {
      show = null;
    };
  }, []);

  const finish = (v: string | null) => {
    answer.current?.(v);
    answer.current = null;
    setOpen(false);
  };
  const yes = () => {
    if (q?.kind !== "text") return finish("yes");
    const wrong = value.trim() ? (q.check?.(value.trim()) ?? null) : null;
    if (wrong) return setError(wrong);
    finish(value.trim());
  };

  return (
    <Dialog.Root open={open} onOpenChange={(o) => (o ? null : finish(null))}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[90] bg-black/40 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          role={q?.kind === "confirm" ? "alertdialog" : "dialog"}
          {...(q?.kind === "confirm" && q.body ? {} : { "aria-describedby": undefined })}
          className="fixed left-1/2 top-1/2 z-[91] w-[min(27rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-3xl bg-popover p-6 text-popover-foreground shadow-e3 outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0"
        >
          {q ? (
            <form
              onSubmit={(e) => {
                // A dialog opened from inside another form must not submit it.
                e.preventDefault();
                e.stopPropagation();
                yes();
              }}
            >
              <Dialog.Title className="break-words text-lg font-semibold tracking-tight">{q.title}</Dialog.Title>
              {q.kind === "confirm" ? (
                q.body ? (
                  <Dialog.Description className="mt-2 break-words text-sm leading-relaxed text-muted-foreground">{q.body}</Dialog.Description>
                ) : null
              ) : (
                <div className="mt-4 space-y-1.5">
                  <label htmlFor="ask-value" className="text-sm font-medium">{q.label}</label>
                  <Input
                    id="ask-value"
                    autoFocus
                    value={value}
                    placeholder={q.placeholder}
                    aria-invalid={error ? true : undefined}
                    onChange={(e) => {
                      setValue(e.target.value);
                      setError(null);
                    }}
                  />
                  {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
                </div>
              )}
              <div className="mt-6 flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => finish(null)}>Cancel</Button>
                <Button type="submit" variant={q.kind === "confirm" && q.danger ? "destructive" : "default"}>{q.action}</Button>
              </div>
            </form>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** A link for the email: "" takes it off, null leaves things as they were. */
export async function askLink(now?: string): Promise<string | null> {
  const typed = await askText({
    title: now ? "Change the link" : "Add a link",
    label: "Web address",
    value: now ?? "",
    placeholder: "yourcompany.com",
    action: now ? "Save link" : "Add link",
    check: (v) => (safeUrl(withScheme(v)) === "#" ? "Use a web address, or a mailto: or tel: link." : null),
  });
  return typed ? withScheme(typed) : typed;
}

/** "yourcompany.com/pricing" is a web address to everyone but a browser. */
function withScheme(v: string): string {
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(v) ? `https://${v}` : v;
}
