import type { CampaignPreviewRecipient } from "./types";

/**
 * Placeholders that would leave a gap, in one sentence each, from the people
 * already loaded for the preview. The API refuses the send for the same reason;
 * this says it before anyone presses.
 */
export function campaignGaps(people: Pick<CampaignPreviewRecipient, "missing">[], total: number): { name: string; what: string }[] {
  const counts = new Map<string, number>();
  for (const p of people) for (const name of p.missing ?? []) counts.set(name, (counts.get(name) ?? 0) + 1);
  const some = total > people.length ? ` of the first ${people.length}` : "";
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([name, n]) => ({
      name,
      what:
        n === people.length && !some
          ? `The email has {{${name}}} in it, and nobody in this audience has one. Write the real words in its place.`
          : `${n}${some} ${n === 1 && !some ? "person has" : "people have"} nothing for {{${name}}}, so their email would have a gap. Fill it in for them, or write {{#if ${name}}}{{${name}}}{{else}}something else{{/if}} in the template.`,
    }));
}
