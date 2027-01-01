import type { TestRecipient } from "@/lib/types";

type Outcome = TestRecipient["outcome"];

export const OUTCOME_LABEL: Record<Outcome, string> = {
  delivered: "Delivered",
  bounced: "Bounced",
  complained: "Marked as spam",
  suppressed: "Not sent",
  delivered_ooto: "Delivered, then an auto-reply",
};

export const SCENARIO: Record<Outcome, { title: string; body: string }> = {
  delivered: { title: "It arrives", body: "The mailbox takes the email and says so." },
  bounced: { title: "The address doesn't exist", body: "The email bounces, and the address goes on your do-not-send list." },
  complained: { title: "Someone marks it as spam", body: "You hear about it, and they never get another one from you." },
  suppressed: { title: "The provider already blocks it", body: "The send is stopped before it goes anywhere." },
  delivered_ooto: { title: "They're out of office", body: "It arrives, and an automatic reply comes back." },
};
