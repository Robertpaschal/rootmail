/**
 * How the site and its main pages describe themselves, in one place: the page
 * metadata, the search data (schema.ts) and /llms.txt all read these words.
 */

// Platforms first: software that emails on behalf of its customers. Someone
// sending only for themselves is still served, and the page tells them so, but
// the search result speaks to the reader rootmail is built for.
export const SITE = {
  title: "rootmail: email for software that sends for its customers",
  description:
    "Keep your own Amazon SES account. Give every customer their own domain, their own results and their own pause, so one bad list doesn't stop the rest.",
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
      "An email passes from you to a provider to a person, and nobody kept the record. rootmail does, for every piece of it, including the email you send on behalf of your customers.",
  },
  changelog: {
    title: "Changelog",
    description:
      "What's new in rootmail: new capabilities, improvements and fixes for senders and developers, dated and sorted.",
  },
};
