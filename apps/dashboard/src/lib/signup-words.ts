import type { SubscribeResult } from "@/app/subscribe/[listId]/actions";

/** What someone is told after signing up, on the page and after an embedded form. */
export function signupWords(
  state: NonNullable<SubscribeResult["state"]>,
  { org, confirms }: { org: string; confirms: boolean },
): { title: string; body: string } {
  if (state === "confirm_sent") return { title: "Check your email", body: "Press the link in the email we just sent and you're in." };
  if (state === "subscribed") return { title: "You're subscribed", body: `Welcome. You'll hear from ${org} soon.` };
  // Saved, but not in yet: never say they are.
  return confirms
    ? { title: "Your place is saved", body: "An email with a link to confirm will follow. Press it and you're in." }
    : { title: "Your place is saved", body: `${org} will finish adding you.` };
}
