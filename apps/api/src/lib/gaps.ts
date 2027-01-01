import { contactVariables } from "@rootmail/core";

/** An empty field on a contact leaves the same gap as no field. */
export const isBlank = (v: unknown) => v == null || (typeof v === "string" && v.trim() === "");

/** What a campaign or sequence can fill in for this person. The last two are made for each email as it leaves. */
export function knownFor(contact: NonNullable<Parameters<typeof contactVariables>[0]>): Record<string, unknown> {
  return { ...contactVariables(contact), unsubscribe_url: "#", view_in_browser_url: "#" };
}
