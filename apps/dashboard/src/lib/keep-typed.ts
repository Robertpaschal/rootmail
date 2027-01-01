import type { FormEvent } from "react";

/**
 * React empties a form once its action has answered, whatever the answer was.
 * Spread this on one that shows its errors in place, so a refusal leaves every
 * field as it was typed. Saving closes or leaves the form, so nothing lingers.
 */
export const keepTyped = {
  onReset: (e: FormEvent<HTMLFormElement>) => e.preventDefault(),
};
