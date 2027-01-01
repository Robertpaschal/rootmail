/**
 * How the site and its main pages describe themselves, in one place: the page
 * metadata, the search data (schema.ts) and /llms.txt all read these words.
 */

// Both readers, in the order the page argues them. A search result is the first
// impression for someone who just wants their own email handled AND for a
// platform sending on behalf of others; a description that only speaks to the
// second loses the first before they ever arrive.
export const SITE = {
  title: "rootmail: send business email and see what happened to it",
  description:
    "Receipts, resets, newsletters and the replies, in one record you keep. Send through Rootmail's setup, your own Amazon SES, Mailgun or mail server, or both.",
};

export const PAGES = {
  pricing: {
    title: "Pricing: 3,000 emails a month free, then from $8",
    description:
      "You pay for three things: the emails you send, the people you market to and the clients you send for. Every feature is on every plan, and Free never ends. Open beta: nobody pays yet.",
  },
  check: {
    title: "Check a domain's SPF, DKIM, DMARC and BIMI",
    description:
      "Type your domain and see what public DNS really says about its SPF, DKIM, DMARC and BIMI records, read live, with the records shown word for word. Nothing is sent and your domain isn't kept.",
  },
  proof: {
    title: "Prove an email was sent, and what it said",
    description:
      "A signed record of every email you send: what it said, when it went and what the receiving server answered. Anyone can check it without an account. On every plan, the free one too.",
  },
  about: {
    title: "About",
    description:
      "Why rootmail exists: every email your business sends, from receipts to newsletters, in one place. Simple enough for a non-technical team, deep enough for an engineer.",
  },
  changelog: {
    title: "Changelog",
    description:
      "What's new in rootmail: new capabilities, improvements and fixes for senders and developers, dated and sorted.",
  },
};
