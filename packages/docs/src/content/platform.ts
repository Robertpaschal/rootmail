import { curl, a, b, c, callout, code, DocPage, endpoint, h, list, p, params } from "../types";

export const webhooks: DocPage = {
  slug: "webhooks",
  title: "Webhooks",
  summary: "Signed events for everything that happens to your mail, and for replies to it.",
  blocks: [
    p("Register an endpoint and rootmail POSTs a signed JSON event whenever something happens to your mail. One your server doesn't accept is tried up to 6 times, further apart each time, and each endpoint has a log you can read and replay."),
    h("Manage endpoints"),
    endpoint("GET", "/v1/webhook-endpoints", "List your endpoints."),
    endpoint("POST", "/v1/webhook-endpoints", "Register an endpoint (URL + events). Returns a signing secret."),
    endpoint("GET", "/v1/webhook-endpoints/:id", "Fetch one endpoint."),
    endpoint("PATCH", "/v1/webhook-endpoints/:id", "Change the URL or events, or turn it back on with status: active."),
    endpoint("GET", "/v1/webhook-endpoints/:id/deliveries", "The delivery log: what was sent and what your server answered."),
    endpoint("POST", "/v1/webhook-endpoints/:id/test", "Send a test event now."),
    endpoint("POST", "/v1/webhook-endpoints/:id/deliveries/:deliveryId/replay", "Send one delivery again."),
    endpoint("DELETE", "/v1/webhook-endpoints/:id", "Remove an endpoint."),
    h("Events"),
    params([
      { name: "message.sent", type: "event", desc: ["Accepted and handed to the provider."] },
      { name: "message.delivered", type: "event", desc: ["Confirmed delivered to the recipient's server."] },
      { name: "message.opened", type: "event", desc: ["The recipient opened it."] },
      { name: "message.clicked", type: "event", desc: ["The recipient clicked a tracked link."] },
      { name: "message.bounced", type: "event", desc: ["It bounced. The message says why."] },
      { name: "message.complained", type: "event", desc: ["Marked as spam by the recipient."] },
      { name: "message.failed", type: "event", desc: ["Could not be sent."] },
      { name: "message.suppressed", type: "event", desc: ["Skipped because the address was on the suppression list."] },
      { name: "message.received", type: "event", desc: ["Someone replied."] },
      { name: "tenant.warned", type: "event", desc: ["A client passed 5% bounced or 0.1% complaints."] },
      { name: "tenant.throttled", type: "event", desc: ["A client passed 8% bounced or 0.3% complaints and is slowed to 60 an hour."] },
      { name: "tenant.paused", type: "event", desc: ["A client was paused: past 10% bounced or 0.5% complaints, by Amazon, or by a person."] },
      { name: "tenant.resumed", type: "event", desc: ["A client is sending again."] },
      { name: "tenant.dns_drifted", type: "event", desc: ["A client's DNS record changed or disappeared. Email still goes out for now."] },
      { name: "tenant.dns_suspended", type: "event", desc: ["A client's records stayed missing, so their email is held."] },
      { name: "tenant.dns_recovered", type: "event", desc: ["A client's records are back."] },
    ]),
    h("Payloads"),
    p(
      "Every event has the same envelope. ",
      c("id"),
      " is the event's own, and a retry or a replay repeats it, so keep the ones you've handled and skip any you've seen. For mail you sent, ",
      c("data"),
      " carries the message's id, tags and metadata:",
    ),
    code(
      "json",
      `{
  "id": "evt_6p0xk2",
  "event": "message.delivered",
  "occurred_at": "2026-07-22T10:00:05.210Z",
  "data": {
    "id": "msg_1a2b3c4d5e",
    "event": "message.delivered",
    "occurred_at": "2026-07-22T10:00:05.102Z",
    "tags": ["onboarding"],
    "metadata": { "order_id": "4821" }
  }
}`,
      "message.delivered",
    ),
    p(
      "The other events about mail you sent look the same under their own name. ",
      c("GET /v1/messages/:id"),
      " has the whole record, and its ",
      c("error"),
      " says why a message bounced or failed.",
    ),
    p("A reply names its thread and who wrote it. Read it with ", c("GET /v1/threads/:id"), ":"),
    code(
      "json",
      `{
  "id": "evt_8m3ty9",
  "event": "message.received",
  "occurred_at": "2026-07-22T11:00:00.420Z",
  "data": {
    "thread_id": "thr_5m2q8",
    "from": "ada@example.com",
    "occurred_at": "2026-07-22T11:00:00.318Z"
  }
}`,
      "message.received",
    ),
    p("The tenant events name the client and what changed:"),
    code(
      "json",
      `{
  "id": "evt_2r7wd4",
  "event": "tenant.paused",
  "occurred_at": "2026-07-22T12:00:00.640Z",
  "data": {
    "sub_tenant_id": "tnt_7q2ktd",
    "sending_domain": "sunsetvillas.com",
    "state": "paused",
    "previous_state": "ok",
    "reason": "Asked us to",
    "source": "person",
    "occurred_at": "2026-07-22T12:00:00.571Z"
  }
}`,
      "tenant.paused",
    ),
    p(
      "When it's your own mail that was warned, slowed or paused, ",
      c("data"),
      " has ",
      c('"scope": "workspace"'),
      " and a ",
      c("workspace_id"),
      " in place of the client.",
    ),
    h("Test it and send one again"),
    p("Send yourself a signed ", c("webhook.test"), " event. The answer is the delivery, with the status your server gave:"),
    curl("POST", "/v1/webhook-endpoints/whe_4k8n/test", { label: "Send a test event" }),
    p("Each delivery in the log shows what was sent for 7 days, and can be sent again for as long. It carries the same event id:"),
    curl("POST", "/v1/webhook-endpoints/whe_4k8n/deliveries/whd_9x1c/replay", { label: "Send one again" }),
    h("Verify the signature"),
    p(
      "Every delivery carries a ",
      c("Rootmail-Signature"),
      " header: a timestamp and a base64url HMAC-SHA256 of ",
      c("`${timestamp}.${rawBody}`"),
      " keyed with your endpoint's signing secret. Verify it before trusting a payload, and reject stale timestamps to stop replays.",
    ),
    code(
      "ts",
      `import crypto from "node:crypto";

// header: "Rootmail-Signature: t=1718531200,v1=<base64url>"
export function verify(raw: string, header: string, secret: string): boolean {
  const parts = Object.fromEntries(header.split(",").map((kv) => kv.split("=")));
  const expected = crypto
    .createHmac("sha256", secret)
    .update(\`\${parts.t}.\${raw}\`)
    .digest("base64url");
  const a = Buffer.from(expected);
  const b = Buffer.from(parts.v1 ?? "");
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  const fresh = Math.abs(Date.now() / 1000 - Number(parts.t)) < 300; // 5 min
  return ok && fresh;
}`,
      "verify-webhook.ts",
    ),
    callout("warn", "Verify against the RAW request body, before any JSON parsing or middleware reformats it. Re-serialized JSON won't match the signature."),
    callout("note", "An endpoint is turned off after 10 events in a row fail every try. Turn it back on in the dashboard once your server answers."),
  ],
};

export const clientDomains: DocPage = {
  slug: "client-domains",
  title: "Client domains (sub-tenancy)",
  summary: "Send on behalf of your own customers, each from their verified domain.",
  blocks: [
    p(
      "If your customers send email through your product, each of them gets a client domain: their own address, their own DKIM signature, their own suppression list and their own reputation. Add a client, hand them the DNS records, verify, then send as that client. With your own provider connected, the client's domain is set up there.",
    ),
    endpoint("GET", "/v1/sub-tenants", "List client domains."),
    endpoint("POST", "/v1/sub-tenants", "Provision a client. Returns the DNS records to publish."),
    endpoint("GET", "/v1/sub-tenants/:id", "Fetch a client and its verification state."),
    endpoint("PATCH", "/v1/sub-tenants/:id", "Rename a client, or move it between your own account and rootmail's setup."),
    endpoint("POST", "/v1/sub-tenants/:id/verify", "Check DNS live and mark the client verified."),
    endpoint("POST", "/v1/sub-tenants/:id/pause", "Stop one client. An optional reason is kept on its history."),
    endpoint("POST", "/v1/sub-tenants/:id/resume", "Let a paused client send again."),
    endpoint("POST", "/v1/workspaces/:id/resume", "Start your own mail again after a pause."),
    h("Send as a client"),
    p(
      "Scope any request to a client with the ",
      c("X-Rootmail-Subtenant"),
      " header. The client's contacts, suppression list, audit trail, and reputation all stay their own.",
    ),
    curl("POST", "/v1/sub-tenants", {
      comment: "Hand the dns_records in the response to your customer, then POST /v1/sub-tenants/:id/verify.",
      body: { name: "Sunset Villas", sending_domain: "sunsetvillas.com" },
      label: "Add a client domain",
    }),
    p(
      "The scope applies to READS as well as sends. With the header set, listing messages, or asking for analytics or deliverability, returns that client's numbers alone. So you can build a per-client view without filtering client-side. Leave it off and you get the whole workspace, every client included.",
    ),
    curl("POST", "/v1/messages", {
      comment: "The header scopes any request to one client: their mail, contacts, analytics and reputation.\nLeave it off to work across every client.",
      headers: ['-H "X-Rootmail-Subtenant: tnt_7q2ktd"'],
      body: { to: "guest@example.com", subject: "Your booking is confirmed", html: "<h1>See you soon</h1>" },
      label: "Send as one client",
    }),
    p(
      "In the dashboard this is the client switcher in the top bar: pick a client and every section narrows to them until you leave.",
    ),
    h("Who carries a client's email"),
    p(
      "With your own provider connected, a client is set up there unless you say otherwise. Send ",
      c('sends_through: "rootmail"'),
      " when you add a client, or later with PATCH, and that client goes through rootmail's setup while the rest stay with your provider. Moving gives you new DNS records to pass on, and the client sends again once they're in. A paused client has to be resumed before it can move.",
    ),
    h("When a client is paused"),
    p(
      "A client whose bounces or complaints get too high is slowed down, then paused, and the others carry on. ",
      c("reputation.paused_by"),
      " says who stopped it: ",
      c("rootmail"),
      " for the numbers, ",
      c("person"),
      " for your team, ",
      c("amazon_policy"),
      " for the reputation policy on your AWS account, or ",
      c("amazon"),
      " for Amazon's own team. We send tenant.paused and tenant.resumed to your webhooks each time.",
    ),
    p(
      "Mail you send as yourself is judged on its own, and no client's numbers count towards it. If your own list is what goes wrong, only your own mail stops: fix the list, then start again from the dashboard or with ",
      c("POST /v1/workspaces/:id/resume"),
      ".",
    ),
    list([
      ["Each client's bounces and complaints are scored on their own, so a reputation problem points at the client causing it."],
      ["Everything rolls up to you for billing and oversight."],
      ["Free includes three clients and a paid plan ten. After that each is $1 a month, and never more than $40 in all. Paid plans aren't open yet."],
    ]),
  ],
};

export const insights: DocPage = {
  slug: "insights",
  title: "Deliverability & analytics",
  summary: "A reputation score with fixes, and what happened to your mail.",
  blocks: [
    h("Deliverability"),
    p("A 0–100 reputation score computed from your real sending outcomes, with what to fix. A client's DNS records are on ", c("GET /v1/sub-tenants/:id"), "."),
    endpoint("GET", "/v1/deliverability", "Your score, grade, rates, and recommendations."),
    curl("GET", "/v1/deliverability", { label: "Reputation score" }),
    h("Analytics"),
    p("The engagement funnel (sent → delivered → opened → clicked), across your workspace, or per campaign and per sequence."),
    endpoint("GET", "/v1/analytics", "The funnel and rates over a window."),
    curl("GET", "/v1/analytics?window_days=30", { label: "Last 30 days" }),
  ],
};

export const sendingProvider: DocPage = {
  slug: "sending-provider",
  title: "Who carries your email",
  summary: "Rootmail's setup, your own Amazon SES, Mailgun or mail server, or both at once.",
  blocks: [
    p("Your messages, contacts, suppression list, replies and proof live in rootmail. Delivery is a separate choice: rootmail's setup, a provider you already have, or both. Change it whenever you like, and your code, events and history stay as they are."),
    endpoint("GET", "/v1/sending-provider", "What's connected, if anything."),
    endpoint("POST", "/v1/sending-provider", "Connect a provider. Credentials are checked before they're stored."),
    endpoint("POST", "/v1/sending-provider/check", "Look at the account again, after changing something there."),
    endpoint("DELETE", "/v1/sending-provider", "Disconnect. Sending returns to rootmail's setup."),
    h("What each one tells you"),
    list([
      [b("Rootmail's setup"), ": nothing to connect. Deliveries, bounces, complaints, opens and clicks. For now it takes up to 25 emails a day from each account, both kinds together, and 150 in any 24 hours from everyone, and sends only to inboxes you've confirmed. Your own provider has none of these limits."],
      [b("Amazon SES"), ": your account and its limit. Deliveries, bounces, complaints, opens and clicks. Each client is a separate sender there too."],
      [b("Mailgun"), ": your account and its limit. Deliveries, bounces, complaints, opens and clicks, following the tracking you set on the domain. Each client has a Mailgun domain of its own."],
      [b("A mail server"), ": anything that speaks SMTP with TLS. It reports nothing back, so bounces go to your own mailbox, and it's held to 500 emails a day. Pause a client yourself, because there are no numbers to do it from."],
    ]),
    p("Replies, campaigns, unsubscribes, pausing a client by hand and proof work the same with all four."),
    h("Use both at once"),
    p(
      "Connecting a provider doesn't close rootmail's setup. Every address and every client has ",
      c("sends_through"),
      ", either ",
      c("own"),
      " or ",
      c("rootmail"),
      ", and you can change it whenever you like. ",
      c("rootmail_daily_limit"),
      " on ",
      c("GET /v1/testing/recipients"),
      " says what rootmail's setup takes from you a day.",
    ),
    h("Connect Amazon SES"),
    p("Use an access key that can only reach SES and SNS. Settings → Sending shows the exact permissions."),
    curl("POST", "/v1/sending-provider", {
      comment: "Sending starts when Amazon confirms that bounces reach us, usually within a minute.",
      body: { provider: "ses", access_key_id: "AKIA…", secret_access_key: "…", region: "us-east-1" },
      label: "Connect Amazon SES",
    }),
    p("We make one SNS topic and one configuration set in your account, both called rootmail-events. If you already run your own, name them with sns_topic_arn and configuration_set and we use those."),
    p(
      "Where ",
      c("assume_role"),
      " on ",
      c("GET /v1/sending-provider"),
      " isn't null, you can connect through a role in your AWS account instead, with no key to store. Paste its ",
      c("setup_command"),
      " in AWS CloudShell, then send provider: ses_role with the role_arn it prints.",
    ),
    p(
      "Each client you add becomes an SES tenant in your account, and every message names it, so Amazon measures and stops each one alone. Amazon charges half a cent a month for each. If the key is missing a permission for this, mail still goes out and ",
      c("clients.missing_permissions"),
      " names it. Add it, then call ",
      c("/check"),
      ".",
    ),
    callout(
      "warn",
      "An SES account that is still in Amazon's sandbox can only reach addresses it has verified. We check for that when you connect and say so, rather than letting you find out on a campaign.",
    ),
    h("Connect Mailgun"),
    curl("POST", "/v1/sending-provider", {
      comment: "Any other domain that account has verified works the first time you send from it.",
      body: { provider: "mailgun", api_key: "…", domain: "mg.yourcompany.com", region: "us" },
      label: "Connect Mailgun",
    }),
    p(
      "We add our address to the domain's webhooks, beside any you already use, and read the key Mailgun signs them with. A key that can only send isn't allowed to do either: pass ",
      c("webhook_signing_key"),
      " yourself and point the webhooks at ",
      c("webhook_url"),
      ".",
    ),
    h("Connect a mail server"),
    curl("POST", "/v1/sending-provider", {
      comment: "Ports 587, 465 and 2525. Your server signs the mail, as it does today.",
      body: { provider: "smtp", host: "smtp.yourcompany.com", port: 587, username: "…", password: "…", sending_domains: ["yourcompany.com"] },
      label: "Connect a mail server",
    }),
    callout(
      "note",
      "Credentials are encrypted at rest and never returned by the API. Reads tell you whether they work, not what they are.",
    ),
    h("When a provider stops"),
    p("If a connected provider stops accepting mail, the message fails with the reason, and nothing leaves through rootmail's setup in its place. The settings page says what to fix. Sandbox sends never leave, whoever is connected, and our reserved test addresses always take the real path, so a bounce test is a real bounce."),
  ],
};

export const compliance: DocPage = {
  slug: "compliance",
  title: "Proof & compliance",
  summary: "Signed records of what you sent that anyone can check.",
  blocks: [
    p("For disputes, audits, and regulators: export a cryptographically signed record of exactly what was sent and when. Anyone can verify it without trusting you."),
    endpoint("GET", "/v1/messages/:id/proof", "A signed proof bundle for one message."),
    endpoint("GET", "/v1/exports/compliance", "A signed export over a date range. Part of the compliance extra, which isn't on sale yet."),
    endpoint("POST", "/v1/proof/verify", "Check a bundle against its signature. Needs no key."),
    endpoint("GET", "/v1/retention", "How long mail is kept. Part of the compliance extra."),
    endpoint("PUT", "/v1/retention", "Choose when mail is redacted or deleted."),
    h("Take your record with you"),
    p("Everything in your account in one file: contacts, lists, suppressions, templates, campaigns, every email with its events, and every reply. One JSON object to a line, and the last line counts them, so you can tell a whole file from a cut one. Free on every plan, and in the dashboard under Settings."),
    endpoint("GET", "/v1/account/record", "Download the whole account as newline-delimited JSON."),
    endpoint("GET", "/v1/sub-tenants/:id/record", "Download one client's part of it, to hand over when you part."),
    h("Data-subject requests"),
    p("When one of your recipients asks what you hold about them, or asks you to delete it, these answer it directly. GDPR gives you a month."),
    endpoint("POST", "/v1/privacy/export", "Everything held about one email address."),
    endpoint("POST", "/v1/privacy/erase", "Erase a recipient. Requires confirm: true."),
    curl("POST", "/v1/privacy/erase", {
      comment: "POST /v1/privacy/export { email } shows what you hold first. The confirm field is required.",
      body: { email: "ada@example.com", confirm: true },
      label: "Erase someone's data",
    }),
    callout(
      "note",
      "Erasing a recipient keeps their suppression entry, deliberately. Deleting it would mean your next campaign emails them again. Messages they were sent are redacted rather than deleted, so you keep the proof you were entitled to send them without keeping them.",
    ),
    code(
      "bash",
      `curl "https://api.rootmail.io/v1/messages/msg_1a2b3c4d5e/proof" \\
  -H "Authorization: Bearer $ROOTMAIL_API_KEY" > proof.json

curl -X POST "https://api.rootmail.io/v1/proof/verify" \\
  -H "Content-Type: application/json" \\
  -d @proof.json`,
      "Save a proof and check it",
    ),
    p(
      "To check one without us: the signature is Ed25519, in base64, over the ",
      c("bundle"),
      " written as JSON with every object's keys in alphabetical order and no spaces. Any edit breaks it.",
    ),
  ],
};

export const assistant: DocPage = {
  slug: "assistant",
  title: "AI assistant",
  summary: "Ask for what you want done, over the API.",
  blocks: [
    p(
      "The assistant in the dashboard answers over the API too. Ask in plain language (“set up a 3-step onboarding sequence”, “why did my last campaign bounce?”) and it plans and executes within your plan, role, and AI-credit limits, then reports what it did.",
    ),
    endpoint("POST", "/v1/assistant", "Ask for something and get the answer, with what was done."),
    endpoint("GET", "/v1/assistant/credits", "How many questions you have left, and whether it can answer now."),
    curl("POST", "/v1/assistant", {
      body: { prompt: "why did my last campaign bounce?" },
      label: "Ask the assistant",
    }),
    callout("note", "A question that fails isn't counted. A sequence it makes starts paused, so nothing goes out until you turn it on. Saved chats belong to a person, so they're in the dashboard and not open to a key. When the assistant can't answer, you get a 503 ", c("assistant_unavailable"), "."),
  ],
};
