import { a, b, c, callout, code, curl, DocPage, endpoint, h, list, p, params } from "../types";

export const quickstart: DocPage = {
  slug: "quickstart",
  title: "Quickstart",
  summary: "Your first email, over HTTPS from any language.",
  blocks: [
    p(
      "rootmail is one place for the email your product sends, its own and its customers'. It has two front doors: the ",
      a("web dashboard", "https://app.rootmail.io"),
      " and the REST API. Both work on the same account, so what you make in one is there in the other. This guide sends your first email, then one to a real inbox, and shows how to send for a customer.",
    ),
    h("1. Get an API key"),
    p(
      "Create a key in the dashboard under ",
      b("Developers → API keys"),
      ". Keys are scoped to a single workspace and environment. ",
      c("rm_live_…"),
      " keys send real mail from Production, ",
      c("rm_test_…"),
      " keys run in the sandbox, which is never delivered or billed and works straight away. A key's secret is shown once, so store it somewhere safe.",
    ),
    callout("tip", "Keep keys server-side. Never ship a live key in a browser bundle or mobile app."),
    h("2. Send your first email"),
    p("One HTTPS request. Any language or HTTP client works; here it is from the terminal:"),
    code(
      "bash",
      `curl https://api.rootmail.io/v1/messages \\
  -H "Authorization: Bearer $ROOTMAIL_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "to": "ada@example.com",
    "subject": "Welcome aboard",
    "html": "<h1>You'\\''re in</h1>"
  }'`,
      "terminal",
    ),
    p("And from Node, with the built-in ", c("fetch"), ":"),
    code(
      "ts",
      `const res = await fetch("https://api.rootmail.io/v1/messages", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.ROOTMAIL_API_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    to: "ada@example.com",
    subject: "Welcome aboard",
    html: "<h1>You're in</h1><p>Thanks for signing up.</p>",
  }),
});
const message = await res.json(); // 202, with the message id`,
      "send.ts",
    ),
    p("With a test key, that's it: the email is accepted, rendered and stored, and your webhooks fire. Read it under ", b("Developers → Testing"), "."),
    h("3. Send to a real inbox"),
    p(
      "Have a provider already? ", a("Connect it", "sending-provider"), " and send the same request with your live key, to anyone, up to what your plan includes.",
    ),
    p("Through rootmail's own setup it's up to 25 emails a day for now, to inboxes you've confirmed. Add one with your live key and open the link Amazon emails it:"),
    curl("POST", "/v1/testing/recipients", { body: { email: "ada@example.com" }, label: "Confirm an inbox" }),
    curl("GET", "/v1/testing/recipients", {
      comment: "status turns to verified once the link is opened. rootmail_daily_limit is how many emails rootmail's setup takes from you today.",
      label: "Is it confirmed?",
    }),
    p(
      "Then send the same request with your live key. An inbox that isn't confirmed is refused with a 400, and one email past the daily number with a 402. Neither applies to mail through your own provider.",
    ),
    callout("note", "Prefer a typed client? Run ", c("npm install @rootmail/node"), " and see the ", a("Node SDK", "sdk"), ". The CLI isn't on npm yet."),
    h("If you send for customers"),
    p(
      "Each customer is a client domain with its own results, do-not-send list and pause. Add one with the domain they own, and pass them the DNS records in the answer:",
    ),
    code(
      "bash",
      `curl https://api.rootmail.io/v1/sub-tenants \\
  -H "Authorization: Bearer $ROOTMAIL_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "name": "Sunset Villas", "sending_domain": "sunsetvillas.com" }'`,
      "terminal",
    ),
    p(
      "Once the domain is verified, add their id to any request and it is sent as them:",
    ),
    code(
      "bash",
      `curl https://api.rootmail.io/v1/messages \\
  -H "Authorization: Bearer $ROOTMAIL_API_KEY" \\
  -H "X-Rootmail-Subtenant: $CUSTOMER_ID" \\
  -H "Content-Type: application/json" \\
  -d '{
    "from": "bookings@sunsetvillas.com",
    "to": "ana@example.com",
    "subject": "Your booking is confirmed",
    "html": "<p>See you on the 14th.</p>"
  }'`,
      "terminal",
    ),
    callout("tip", "Already have an email provider? ", a("Connect Amazon SES, Mailgun or any mail server", "sending-provider"), " and it carries your email, all of it or only the addresses you choose. Your code doesn't change."),
    h("What next"),
    list([
      [a("Client domains", "client-domains"), ": verify, pause and resume a customer, and read their results."],
      [a("Authentication", "authentication"), ": keys, environments, and scoping."],
      [a("Templates", "templates"), ": write an email once, send it by slug with variables."],
      [a("Webhooks", "webhooks"), ": get delivery, open, click, bounce, and inbound-reply events."],
      [a("Idempotency", "idempotency"), ": make retries safe so you never double-send."],
    ]),
  ],
};

export const authentication: DocPage = {
  slug: "authentication",
  title: "Authentication",
  summary: "Bearer API keys, live vs. test environments, and how requests are scoped.",
  blocks: [
    p(
      "Every request authenticates with an API key in the ",
      c("Authorization"),
      " header as a Bearer token:",
    ),
    code("bash", `Authorization: Bearer rm_live_8f2a…`, "header"),
    p(
      "The dashboard also accepts your logged-in session for its own server-side calls, but for the API you always use a key. Only the SHA-256 hash of a key is stored. If you lose it, roll a new one; it can't be recovered.",
    ),
    h("Live vs. test"),
    params([
      { name: "rm_live_…", type: "key", desc: ["Sends real email. Counts against your plan."] },
      {
        name: "rm_test_…",
        type: "key",
        desc: ["Runs in the sandbox: accepted, fully processed, but ", b("never delivered and never billed"), ". Perfect for CI."],
      },
    ]),
    p(
      "A key belongs to one workspace, so the environment (live/test) is the workspace it was created in. You don't pass an environment flag.",
    ),
    h("Managing keys"),
    endpoint("GET", "/v1/api-keys", "List your keys (prefix + metadata; never the secret)."),
    endpoint("POST", "/v1/api-keys", "Mint a new key. The secret is returned once."),
    endpoint("DELETE", "/v1/api-keys/:id", "Revoke a key immediately."),
    callout(
      "note",
      "Signing up mints no key automatically. The dashboard runs on your session. Create keys on demand under Developers → API keys when you're ready to integrate.",
    ),
    h("Scoping to a client (sub-tenant)"),
    p(
      "If you send on behalf of your own customers, add the ",
      c("X-Rootmail-Subtenant"),
      " header to scope a request to one client's domain, contacts, and reputation. See ",
      a("Client domains", "client-domains"),
      ".",
    ),
  ],
};

export const baseUrl: DocPage = {
  slug: "base-url",
  title: "Base URL & conventions",
  summary: "Where the API lives, and the conventions every endpoint shares.",
  blocks: [
    p("All API requests go to a single versioned base URL:"),
    code("bash", "https://api.rootmail.io/v1", "base URL"),
    h("Conventions"),
    list([
      ["JSON in, JSON out. Request and response bodies are ", b("snake_case"), "."],
      ["Every resource has a prefixed id (", c("msg_…"), ", ", c("tpl_…"), ", ", c("cmp_…"), "), so an id is self-describing."],
      ["Responses wrap single objects as ", c("{ object: \"message\", … }"), " and collections as ", c("{ object: \"list\", data: [...], next_cursor, has_more }"), ". See ", a("Pagination", "pagination"), "."],
      ["Timestamps are ISO 8601 UTC strings."],
      ["Writes validate strictly and fail closed with a ", a("structured error", "errors"), "."],
    ]),
  ],
};
