/** One set of words for where a message, a person or a client's domain stands. */
const WORDS: Record<string, string> = {
  queued: "Queued",
  sending: "Sending",
  sent: "Sent",
  delivered: "Delivered",
  bounced: "Bounced",
  complained: "Marked as spam",
  failed: "Couldn't send",
  suppressed: "Not sent",
  active: "Active",
  unsubscribed: "Unsubscribed",
  pending_verification: "Waiting for DNS",
  verifying: "Checking",
  verified: "Verified",
  disabled: "Turned off",
};

export function statusWord(status: string): string {
  return WORDS[status] ?? (status.charAt(0).toUpperCase() + status.slice(1)).replace(/_/g, " ");
}
