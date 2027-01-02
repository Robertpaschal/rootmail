import { curl, a, b, c, callout, code, DocPage, h, list, p, params, reqres } from "../types";

export const idempotency: DocPage = {
  slug: "idempotency",
  title: "Idempotency",
  summary: "Make retries safe. The same key sends exactly once.",
  blocks: [
    p(
      "Networks are unreliable: a request times out, a process restarts, a queue retries. Pass an ",
      c("idempotency_key"),
      " on a send and rootmail makes a single message even if the request arrives more than once. A replay returns the ",
      b("original"),
      " message instead of sending again.",
    ),
    curl("POST", "/v1/messages", {
      comment: "One key per logical action, so a retry can never send twice.",
      headers: ['-H "Idempotency-Key: pwd-reset-42-7f3a"'],
      body: { to: "ada@example.com", template: "password-reset", variables: { reset_url: "https://acme.com/reset/7f3a" } },
      label: "An idempotent send",
    }),
    p("Over HTTP, send it as a header or in the body:"),
    code("bash", `Idempotency-Key: pwd-reset-8821-4c1`, "header"),
    h("Choosing a key"),
    list([
      ["Derive it from the ", b("action"), ", not the attempt. E.g. the order id, not a random per-request value."],
      ["Keys are scoped to your workspace and kept for as long as the message is, so a retry a week later is still safe."],
      ["Reusing a key with a different body returns the first result; it does not send the new one."],
    ]),
    callout("tip", "For transactional mail tied to a database row, the row's id (plus a purpose) makes a perfect key."),
  ],
};

export const pagination: DocPage = {
  slug: "pagination",
  title: "Pagination",
  summary: "Cursor-based paging over list endpoints.",
  blocks: [
    p(
      "List endpoints return up to ",
      c("limit"),
      " items, newest first, plus a ",
      c("next_cursor"),
      ". Pass it back as ",
      c("cursor"),
      " to fetch the next page. When ",
      c("has_more"),
      " is false, you've reached the end and ",
      c("next_cursor"),
      " is null.",
    ),
    curl("GET", "/v1/messages?limit=100&cursor=$NEXT_CURSOR", {
      comment: "NEXT_CURSOR is the next_cursor of the page before.",
      label: "The next page",
    }),
    code(
      "ts",
      `const headers = { Authorization: \`Bearer \${process.env.ROOTMAIL_API_KEY}\` };
let cursor: string | null = null;
do {
  const url = new URL("https://api.rootmail.io/v1/messages?limit=100");
  if (cursor) url.searchParams.set("cursor", cursor);
  const page = await (await fetch(url, { headers })).json();
  for (const message of page.data) console.log(message.id, message.status);
  cursor = page.next_cursor;
} while (cursor);`,
      "every-message.ts",
    ),
    params([
      { name: "limit", type: "integer", desc: ["1 to 100. Defaults to 50."] },
      { name: "cursor", type: "string", desc: ["The ", c("next_cursor"), " from the previous page, exactly as it came. Omit for the first page."] },
    ]),
    p("A page stays put while new items arrive, so you never read one twice or miss one. A cursor belongs to the list it came from, and anything else in its place is a 400."),
  ],
};

export const errors: DocPage = {
  slug: "errors",
  title: "Errors",
  summary: "Consistent error shapes and the full code catalog.",
  blocks: [
    p("Errors use standard HTTP status codes and a consistent JSON body:"),
    code(
      "json",
      `{
  "error": {
    "type": "quota_exceeded",
    "message": "You've used your 3,000 free emails for this month. They start again on the 1st.",
    "details": {
      "limit": "emails_per_month",
      "used": 3000,
      "allowed": 3000,
      "resets_at": "2027-02-01T00:00:00.000Z",
      "raise_url": "https://app.rootmail.io/billing/change"
    }
  }
}`,
      "error.json",
    ),
    p("Branch on the machine-readable ", c("type"), " rather than parsing the message:"),
    code(
      "ts",
      `const res = await fetch("https://api.rootmail.io/v1/messages", { method: "POST", headers, body });
if (!res.ok) {
  const { error } = await res.json();
  if (error.type === "quota_exceeded") {
    // nothing was sent: hold it until error.details.resets_at,
    // or raise the limit at error.details.raise_url
  }
}`,
      "handle-error.ts",
    ),
    h("Status codes"),
    params([
      { name: "400", type: "bad_request", desc: ["The request can't be carried out as things stand, like a campaign with no postal address or an inbox that isn't confirmed. The message says what to do."] },
      { name: "401", type: "unauthorized", desc: ["Missing, malformed, or revoked API key."] },
      { name: "402", type: "quota_exceeded", desc: ["A limit is used up and nothing was sent. ", c("details"), " says which one, when it resets and where to raise it."] },
      { name: "402", type: "feature_locked", desc: ["A company sign-in, compliance or dedicated address request on an account without that extra. ", c("details"), " carries its price and the page to add it. Every other feature is on every plan."] },
      { name: "403", type: "forbidden", desc: ["Authenticated, but your role or scope isn't allowed."] },
      { name: "404", type: "not_found", desc: ["No such resource in this workspace."] },
      { name: "409", type: "conflict", desc: ["A uniqueness or state conflict. E.g. a duplicate slug."] },
      { name: "422", type: "validation_error", desc: ["A field is missing or wrong, or a placeholder has no value. The message and ", c("details"), " say which."] },
      { name: "429", type: "rate_limited", desc: ["Too many requests. Wait for the seconds in ", c("Retry-After"), ". See ", a("Rate limits", "rate-limits"), "."] },
      { name: "503", type: "assistant_unavailable", desc: ["The assistant can't answer right now. Nothing was made or changed."] },
    ]),
    callout(
      "note",
      "A request that is refused changes nothing and sends nothing.",
    ),
  ],
};

export const sandbox: DocPage = {
  slug: "sandbox",
  title: "Sandbox & test recipients",
  summary: "Two lanes: rehearse your integration for free, then prove real delivery safely.",
  blocks: [
    p(
      "Testing email splits cleanly in two. The ",
      b("sandbox"),
      " proves your integration: that you're calling the API correctly and your templates render. ",
      b("Test recipients"),
      " prove the outside world: that mail goes out, gets signed, delivers, bounces and comes back through your webhooks.",
    ),

    h("The sandbox: a free rehearsal"),
    p(
      "A ",
      c("rm_test_…"),
      " key runs every request through the full pipeline (validation, suppression, rendering, events), but ",
      b("never delivers"),
      " and ",
      b("never bills"),
      ". It's a separate workspace with its own data, so nothing you do there can touch production. Open it in the dashboard from ",
      b("Developers → Testing"),
      ": it's deliberately kept out of the workspace picker, since it isn't a product you run.",
    ),
    list([
      ["Sandbox messages are stored with their full rendered content. Read them back over the API, or in the dashboard under ", b("Testing"), "."],
      ["Webhooks still fire for sandbox sends, so you can verify your handlers."],
      ["Sandbox sends are free forever and don't count toward any quota."],
    ]),
    callout(
      "warn",
      "What the sandbox can't prove: delivery. Nothing is handed to a provider, so a sandbox run that passes says your code is right, not that your mail arrives.",
    ),

    h("Test recipients: the real path, safely"),
    p(
      "Every address at ",
      c("test.rootmail.dev"),
      " is a scenario. Mail sent to one takes the ",
      b("real"),
      " send path (your DKIM key, your sending provider, your webhooks) but is delivered to the provider's mailbox simulator. No person receives it, and it's excluded from your sender reputation, so a forced bounce costs you nothing.",
    ),
    params(
      [
        { name: "delivered@test.rootmail.dev", type: "delivered", desc: ["A clean delivery, with a real ", c("message.delivered"), " event."] },
        { name: "bounced@test.rootmail.dev", type: "bounced", desc: ["A permanent rejection. The address is auto-suppressed, exactly as a real hard bounce would be."] },
        { name: "complained@test.rootmail.dev", type: "complained", desc: ["The recipient reports spam. Proves complaint handling and auto-suppression."] },
        { name: "suppressed@test.rootmail.dev", type: "suppressed", desc: ["Already on the provider's suppression list; the send is refused before it goes anywhere."] },
        { name: "away@test.rootmail.dev", type: "delivered", desc: ["Delivers, then returns an out-of-office auto-reply. Useful for reply handling."] },
      ],
      "Scenarios",
    ),
    curl("POST", "/v1/messages", {
      comment: "Prove your bounce handling end to end. You get message.sent, then message.bounced\non your webhook, and the address lands on your suppression list.\nBounce tests suppress the address: POST /v1/test-recipients/reset clears them.",
      body: { to: "bounced@test.rootmail.dev", subject: "Bounce me", html: "<p>This should never arrive.</p>" },
      label: "Send to the bounce address",
    }),
    ...reqres("GET", "/v1/test-recipients", "List every scenario and the address that triggers it.", {
      response: `{
  "object": "list",
  "domain": "test.rootmail.dev",
  "data": [
    {
      "object": "test_recipient",
      "slug": "bounced",
      "email": "bounced@test.rootmail.dev",
      "label": "Hard bounce",
      "description": "The address rejects permanently…",
      "outcome": "bounced"
    }
  ]
}`,
    }),
    ...reqres("POST", "/v1/test-recipients/reset", "Clear suppressions for the test domain so scenarios can be re-run.", {
      response: `{
  "object": "test_recipients_reset",
  "cleared": 2,
  "emails": ["bounced@test.rootmail.dev", "complained@test.rootmail.dev"]
}`,
    }),
    callout(
      "note",
      "From the sandbox, test recipients still go out for real. They're free, up to 50 a day. From a live workspace each one is an ordinary email: it counts toward your plan, and through rootmail's own setup toward its daily number for now.",
    ),
    callout("tip", "Point your CI's ROOTMAIL_API_KEY at a test key, and assert on real responses without emailing anyone. Reach for a test recipient when the thing under test is delivery itself."),
  ],
};

export const rateLimits: DocPage = {
  slug: "rate-limits",
  title: "Rate limits",
  summary: "How throttling works and how to handle a 429.",
  blocks: [
    p(
      "Each key can make 300 requests a minute, and an account can send 120 single emails a minute. A campaign isn't held to that: it is one request. Past either limit you get a ",
      c("429 rate_limited"),
      " and a ",
      c("Retry-After"),
      " header with the seconds to wait. Every answer carries ",
      c("X-RateLimit-Remaining"),
      " and ",
      c("X-RateLimit-Reset"),
      ".",
    ),
    p("Wait that long, then send the same request again:"),
    code(
      "ts",
      `async function request(url: string, init: RequestInit, tries = 5): Promise<Response> {
  for (let i = 1; ; i++) {
    const res = await fetch(url, init);
    if (res.status !== 429 || i >= tries) return res;
    const seconds = Number(res.headers.get("retry-after")) || 2 ** i;
    await new Promise((r) => setTimeout(r, seconds * 1000));
  }
}`,
      "retry.ts",
    ),
    callout("note", "How many emails you can send comes from your plan, not from this limit. Mail through rootmail's own setup has a daily number too for now, and ", c("GET /v1/testing/recipients"), " shows it. Everyone on that setup shares one more, and when it's full ", c("error.details.limit"), " is ", c("rootmail_setup_shared"), " and ", c("resets_at"), " says when there's room. Running out of emails is a 402, and asking too fast is a 429."),
  ],
};
