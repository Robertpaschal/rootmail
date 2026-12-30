import { curl, a, b, c, callout, code, DocPage, endpoint, h, list, p, params } from "../types";

export const webhooks: DocPage = {
  slug: "webhooks",
  title: "Webhooks",
  summary: "Signed, idempotent events for the full email lifecycle and inbound replies.",
  blocks: [
    p("Register an endpoint and rootmail POSTs a signed JSON event whenever something happens to your mail. Deliveries are retried with backoff and each endpoint has a delivery log you can inspect and replay."),
    h("Manage endpoints"),
    endpoint("GET", "/v1/webhook-endpoints", "List your endpoints."),
    endpoint("POST", "/v1/webhook-endpoints", "Register an endpoint (URL + events). Returns a signing secret."),
    endpoint("GET", "/v1/webhook-endpoints/:id", "Fetch one endpoint."),
    endpoint("PATCH", "/v1/webhook-endpoints/:id", "Change the URL or subscribed events."),
    endpoint("GET", "/v1/webhook-endpoints/:id/deliveries", "The delivery log. Inspect and replay."),
    endpoint("DELETE", "/v1/webhook-endpoints/:id", "Remove an endpoint."),
    h("Events"),
    params([
      { name: "message.sent", type: "event", desc: ["Accepted and handed to the provider."] },
      { name: "message.delivered", type: "event", desc: ["Confirmed delivered to the recipient's server."] },
      { name: "message.opened", type: "event", desc: ["The recipient opened it."] },
      { name: "message.clicked", type: "event", desc: ["The recipient clicked a tracked link."] },
      { name: "message.bounced", type: "event", desc: ["Hard or soft bounce. The reason is included."] },
      { name: "message.complained", type: "event", desc: ["Marked as spam by the recipient."] },
      { name: "message.failed", type: "event", desc: ["Could not be sent."] },
      { name: "message.suppressed", type: "event", desc: ["Skipped because the address was on the suppression list."] },
      { name: "message.received", type: "event", desc: ["An inbound reply arrived (threaded)."] },
    ]),
    h("Payloads"),
    p(
      "Every event is the same envelope. The ",
      c("event"),
      " name, when it ",
      c("occurred_at"),
      ", and a ",
      c("data"),
      " object carrying the message ",
      c("id"),
      ". Fetch ",
      c("GET /v1/messages/:id"),
      " (or its ",
      c("/audit"),
      ") for the full record, including a bounce's reason.",
    ),
    code(
      "json",
      `{
  "event": "message.delivered",
  "occurred_at": "2026-07-22T10:00:05Z",
  "data": {
    "id": "msg_1a2b3c4d5e",
    "event": "message.delivered",
    "occurred_at": "2026-07-22T10:00:05Z"
  }
}`,
      "message.delivered",
    ),
    code(
      "json",
      `{
  "event": "message.opened",
  "occurred_at": "2026-07-22T10:14:00Z",
  "data": { "id": "msg_1a2b3c4d5e", "event": "message.opened", "occurred_at": "2026-07-22T10:14:00Z" }
}`,
      "message.opened",
    ),
    code(
      "json",
      `{
  "event": "message.clicked",
  "occurred_at": "2026-07-22T10:14:03Z",
  "data": { "id": "msg_1a2b3c4d5e", "event": "message.clicked", "occurred_at": "2026-07-22T10:14:03Z" }
}`,
      "message.clicked",
    ),
    code(
      "json",
      `{
  "event": "message.bounced",
  "occurred_at": "2026-07-22T10:00:06Z",
  "data": { "id": "msg_1a2b3c4d5e", "event": "message.bounced", "occurred_at": "2026-07-22T10:00:06Z" }
}`,
      "message.bounced",
    ),
    code(
      "json",
      `{
  "event": "message.complained",
  "occurred_at": "2026-07-23T08:00:00Z",
  "data": { "id": "msg_1a2b3c4d5e", "event": "message.complained", "occurred_at": "2026-07-23T08:00:00Z" }
}`,
      "message.complained",
    ),
    code(
      "json",
      `{
  "event": "message.received",
  "occurred_at": "2026-07-22T11:00:00Z",
  "data": { "id": "msg_reply_9z8y7x", "event": "message.received", "occurred_at": "2026-07-22T11:00:00Z" }
}`,
      "message.received (inbound reply)",
    ),
    callout("note", "The remaining lifecycle events (message.sent, message.failed, message.suppressed) use the identical envelope with their own event name."),
    h("Verify the signature"),
    p(
      "Every delivery carries a ",
      c("Rootmail-Signature"),
      " header: a timestamp and an HMAC-SHA256 of ",
      c("`${timestamp}.${rawBody}`"),
      " keyed with your endpoint's signing secret. Verify it before trusting a payload, and reject stale timestamps to stop replays.",
    ),
    code(
      "ts",
      `import crypto from "node:crypto";

// header: "Rootmail-Signature: t=1718531200,v1=<hex>"
export function verify(raw: string, header: string, secret: string): boolean {
  const parts = Object.fromEntries(header.split(",").map((kv) => kv.split("=")));
  const expected = crypto
    .createHmac("sha256", secret)
    .update(\`\${parts.t}.\${raw}\`)
    .digest("hex");
  const ok = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts.v1 ?? ""));
  const fresh = Math.abs(Date.now() / 1000 - Number(parts.t)) < 300; // 5 min
  return ok && fresh;
}`,
      "verify-webhook.ts",
    ),
    callout("warn", "Verify against the RAW request body, before any JSON parsing or middleware reformats it. Re-serialized JSON won't match the signature."),
    callout("note", "An endpoint that fails 10 deliveries in a row is auto-disabled; re-enable it from the dashboard once your receiver is healthy."),
  ],
};

export const clientDomains: DocPage = {
  slug: "client-domains",
  title: "Client domains (sub-tenancy)",
  summary: "Send on behalf of your own customers, each from their verified domain.",
  blocks: [
    p(
      "If you're an agency or a platform, client domains let each of your customers send from their own address, with their own DKIM keys, their own suppression list, and their own reputation score measured separately from everyone else's. Provision a client, hand back the DNS records, verify them, then send scoped to that client.",
    ),
    endpoint("GET", "/v1/sub-tenants", "List client domains."),
    endpoint("POST", "/v1/sub-tenants", "Provision a client. Returns the DNS records to publish."),
    endpoint("GET", "/v1/sub-tenants/:id", "Fetch a client and its verification state."),
    endpoint("POST", "/v1/sub-tenants/:id/verify", "Check DNS live and mark the client verified."),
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
      headers: ['-H "X-Rootmail-Subtenant: sub_7q2ktd"'],
      body: { to: "guest@example.com", subject: "Your booking is confirmed", html: "<h1>See you soon</h1>" },
      label: "Send as one client",
    }),
    p(
      "In the dashboard this is the client switcher in the top bar: pick a client and every section narrows to them until you leave.",
    ),
    list([
      ["Each client's bounces and complaints are scored on their own, so a reputation problem points at the client causing it."],
      ["Everything rolls up to you for billing and oversight."],
      ["Free includes three clients and a paid plan ten. After that each is $1 a month, and never more than $40 in all."],
    ]),
  ],
};

export const insights: DocPage = {
  slug: "insights",
  title: "Deliverability & analytics",
  summary: "A reputation score with fixes, and the full engagement funnel.",
  blocks: [
    h("Deliverability"),
    p("A 0–100 reputation score computed from your real sending outcomes, with specific fixes and the exact DNS records to publish."),
    endpoint("GET", "/v1/deliverability", "Your score, grade, rates, and recommendations."),
    curl("GET", "/v1/deliverability", { label: "Reputation score" }),
    h("Analytics"),
    p("The engagement funnel (sent → delivered → opened → clicked), platform-wide, or per campaign and per sequence."),
    endpoint("GET", "/v1/analytics", "The funnel and rates over a window."),
    curl("GET", "/v1/analytics?window_days=30", { label: "Last 30 days" }),
  ],
};

export const sendingProvider: DocPage = {
  slug: "sending-provider",
  title: "Your own sending account",
  summary: "Send through your own Amazon SES, Mailgun or mail server instead of rootmail's.",
  blocks: [
    p("rootmail can deliver your mail, or you can keep the provider you already use. Connect your own account and messages send on your credentials, your IPs and your reputation. Rootmail stays the layer above it: per-client domains, per-client reputation scoring, suppression, threading and proof."),
    p("This is usually the right choice if you already send email at any scale. Your deliverability history is an asset; there is no reason to start a new one."),
    endpoint("GET", "/v1/sending-provider", "What's connected, if anything."),
    endpoint("POST", "/v1/sending-provider", "Connect an account. Credentials are checked before they're stored."),
    endpoint("DELETE", "/v1/sending-provider", "Disconnect. Sending returns to rootmail's account."),
    curl("POST", "/v1/sending-provider", {
      comment: "Amazon SES. The key needs ses:SendEmail, ses:GetAccount and ses:ListEmailIdentities.\nFor Mailgun send provider, api_key, domain, region and webhook_signing_key.\nFor a mail server send provider: smtp, host, port, username, password and sending_domains.",
      body: { provider: "ses", access_key_id: "AKIA…", secret_access_key: "…", region: "us-east-1", sns_topic_arn: "arn:aws:sns:us-east-1:…:ses-feedback" },
      label: "Connect your own provider",
    }),
    callout(
      "note",
      "Credentials are encrypted at rest and never returned by the API. Reads tell you whether they work, not what they are.",
    ),
    callout(
      "warn",
      "A connected SES account that is still in its own sandbox can only reach addresses it has verified. We check for that when you connect and say so, rather than letting you find out on a campaign.",
    ),
    h("Bounces have to reach us"),
    p("Rootmail keeps your suppression list, so a connected account has to report bounces and complaints. Amazon SES does it through an SNS topic, and sending starts once that topic confirms the address we give you. Mailgun does it through its webhooks. A mail server has no such report: its bounces go to your own mailbox, and it is held to 500 emails a day."),
    h("What stays on rootmail"),
    p("Sandbox sends never leave, whoever is connected, and our reserved test addresses always take the real path so a bounce test is a real bounce. If a connected account stops accepting mail, the message fails with the reason and nothing leaves through rootmail's account instead. The settings page says what to fix."),
  ],
};

export const compliance: DocPage = {
  slug: "compliance",
  title: "Proof & compliance",
  summary: "Signed, verifiable records of what you sent. And data-retention controls.",
  blocks: [
    p("For disputes, audits, and regulators: export a cryptographically signed record of exactly what was sent and when. Anyone can verify it without trusting you."),
    endpoint("GET", "/v1/messages/:id/proof", "A signed proof bundle for one message."),
    endpoint("GET", "/v1/exports/compliance", "A signed export over a date range. Part of the compliance pack."),
    endpoint("POST", "/v1/proof/verify", "Verify a bundle + signature. Offline-checkable."),
    endpoint("GET", "/v1/retention", "Your data-retention policy. Part of the compliance pack."),
    endpoint("PUT", "/v1/retention", "Set redact/delete retention rules."),
    h("Data-subject requests"),
    p("When one of your recipients asks what you hold about them, or asks you to delete it, these answer it directly. GDPR gives you 30 days, which is not time to be writing database queries."),
    endpoint("POST", "/v1/privacy/export", "Everything held about one email address."),
    endpoint("POST", "/v1/privacy/erase", "Erase a recipient. Requires confirm: true."),
    curl("POST", "/v1/privacy/erase", {
      comment: "POST /v1/privacy/export { email } shows what you hold first. The confirm field is required.",
      body: { email: "ada@example.com", confirm: true },
      label: "Erase someone's data",
    }),
    callout(
      "note",
      "Erasing a recipient keeps their suppression entry, deliberately. Deleting it would mean your next campaign emails them again. The opposite of what they asked for. Messages they were sent are redacted rather than deleted, so you keep the proof you were entitled to send them without keeping them.",
    ),
    curl("POST", "/v1/proof/verify", {
      comment: "Get the bundle from GET /v1/messages/:id/proof. Verifying needs no key, so anyone can check it.",
      body: { bundle: "…", signature: "…" },
      label: "Verify a proof bundle",
    }),
    callout("note", "Proof bundles are Ed25519-signed; any edit to the recorded events breaks the signature."),
  ],
};

export const assistant: DocPage = {
  slug: "assistant",
  title: "AI assistant",
  summary: "An agent that builds, operates, and diagnoses your email. Over the API.",
  blocks: [
    p(
      "The same assistant you use in the dashboard is available programmatically. Ask in plain language (“set up a 3-step onboarding sequence”, “why did my last campaign bounce?”) and it plans and executes within your plan, role, and AI-credit limits, then reports what it did.",
    ),
    endpoint("POST", "/v1/assistant/chats", "Start a chat / send a message to the agent."),
    endpoint("GET", "/v1/assistant/chats", "List your chats."),
    endpoint("GET", "/v1/assistant/chats/:id", "Fetch a chat's history."),
    endpoint("PATCH", "/v1/assistant/chats/:id", "Rename a chat."),
    endpoint("DELETE", "/v1/assistant/chats/:id", "Delete a chat."),
    curl("POST", "/v1/assistant", {
      body: { prompt: "why did my last campaign bounce?" },
      label: "Ask the assistant",
    }),
    callout("note", "A question that fails is not counted. The agent only ever acts within the permissions of the key or user making the request."),
  ],
};
