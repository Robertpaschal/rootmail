/**
 * React empties a form once its action has answered, whatever the answer was.
 * Spread this on one that shows its errors in place, so a refusal leaves every
 * field as it was typed. Saving closes or leaves the form, so nothing lingers.
 *
 * It is an attribute and not an onReset handler, because React does its reset
 * while its own event handlers are switched off: only a listener on the page
 * (`keepTypedOnReset`, set once in the app's root) gets to see it.
 */
export const keepTyped = { "data-keep-typed": "" } as const;

/** Stops the reset for marked forms. Returns the way to take it off again. */
export function keepTypedOnReset(page: Pick<Document, "addEventListener" | "removeEventListener">): () => void {
  const hold = (e: Event) => {
    const form = e.target as { hasAttribute?: (name: string) => boolean } | null;
    if (form?.hasAttribute?.("data-keep-typed")) e.preventDefault();
  };
  page.addEventListener("reset", hold, true);
  return () => page.removeEventListener("reset", hold, true);
}
