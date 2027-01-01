import { curl, a, b, c, callout, code, DocPage, endpoint, h, list, p, params } from "../types";

export const messages: DocPage = {
  slug: "messages",
  title: "Messages",
  summary: "Send email, inline or templated, and read its full lifecycle back.",
  blocks: [
    p("A message is a single email to a single recipient. Send inline HTML, or reference a template by slug or id and pass variables."),
    h("Send a message"),
    endpoint("POST", "/v1/messages", "Send (or schedule) one email."),
    params([
      { name: "to", type: "string", required: true, desc: ["Recipient address, or ", c("{ email, name }"), "."] },
      { name: "subject", type: "string", desc: ["Required unless the template supplies one."] },
      { name: "html", type: "string", desc: ["The body. Required unless you use a template. ", c("text"), " is optional and made from it when you leave it out."] },
      { name: "template", type: "string", desc: ["A template slug. Use ", c("template_id"), " for the id."] },
      { name: "variables", type: "object", desc: ["Values for the ", c("{{placeholders}}"), ". A saved contact's details fill in first. See Personalization below."] },
      { name: "from / reply_to", type: "string", desc: ["Who it comes from, which must be a ", a("sender", "senders"), " you've confirmed, and where replies go."] },
      { name: "type", type: "enum", desc: [c("transactional"), " (default), ", c("marketing"), " or ", c("sales"), ". Transactional mail counts toward your emails, and the other two toward your marketing emails. Marketing and sales sends require the recipient to already be one of your contacts, and require a postal address on your organization; transactional has neither restriction."] },
      { name: "send_at", type: "string", desc: ["ISO 8601. When it should go. A time that has passed sends it now."] },
      { name: "idempotency_key", type: "string", desc: ["The same key never sends twice. See ", a("Idempotency", "idempotency"), "."] },
      { name: "tags / metadata", type: "array / object", desc: ["Your own labels. Every webhook event about the message carries them."] },
      { name: "attachments", type: "array", desc: ["Up to 10 uploaded files, as ", c('[{ "id": "…" }]'), ". 20 MB in all."] },
    ]),
    curl("POST", "/v1/messages", {
      body: {
        to: { email: "ada@example.com", name: "Ada" },
        template: "welcome",
        variables: { name: "Ada", action_url: "https://acme.com/start" },
        tags: ["onboarding"],
        idempotency_key: "welcome-42",
      },
      label: "Send with a template",
    }),
    p("The response is the full message object, the same one ", c("GET /v1/messages/:id"), " returns."),
    code(
      "json",
      `{
  "id": "msg_1a2b3c4d5e",
  "object": "message",
  "type": "transactional",
  "status": "queued",
  "to": "ada@example.com",
  "from": { "email": "hello@acme.com", "name": "Acme" },
  "reply_to": "reply+thr_5m2q8@inbound.rootmail.io",
  "subject": "Welcome to Acme",
  "sub_tenant_id": null,
  "template_id": "tpl_8f21c4",
  "template_version": 3,
  "priority": "normal",
  "tags": ["onboarding"],
  "metadata": {},
  "attachments": [],
  "opened_at": null,
  "clicked_at": null,
  "idempotency_key": "welcome-42",
  "provider": null,
  "provider_message_id": null,
  "content_hash": "b1946ac9…",
  "sandbox": false,
  "error": null,
  "scheduled_at": null,
  "created_at": "2026-07-22T10:00:00Z",
  "updated_at": "2026-07-22T10:00:00Z"
}`,
      "202 Accepted. The message, queued",
    ),
    callout("note", "On Free, mail that leaves through rootmail's setup ends with a small \"Sent with rootmail\" line. Paid plans don't have it."),
    h("Send a file with it"),
    p("Upload a PNG, JPEG, GIF, WebP or PDF, then name its id in ", c("attachments"), ":"),
    code("bash", `curl https://api.rootmail.io/v1/assets \\
  -H "Authorization: Bearer $ROOTMAIL_API_KEY" \\
  -F "file=@invoice.pdf"`, "Upload a file"),
    h("Personalization"),
    p(
      "When the recipient is a saved contact, their details fill the template's ",
      c("{{placeholders}}"),
      " automatically. You don't have to look anything up or pass it per send. The same happens for every campaign recipient and sequence enrollee.",
    ),
    list([
      [c("{{email}}"), ", ", c("{{name}}"), ", ", c("{{first_name}}"), ", ", c("{{last_name}}"), ", ", c("{{phone}}"), ": from the contact record (first/last are split from the name)."],
      ["Every custom field on the contact's ", c("metadata"), " is available by its own name. Import once, personalize everywhere."],
      ["Precedence: your explicit ", c("variables"), " override contact fields, which override the derived built-ins. ", c("{{unsubscribe_url}}"), " is always rootmail's signed link."],
      ["A placeholder nothing fills is refused with a 422 that names it, so nobody gets \"Hi ,\". Give it something to fall back on: ", c("{{#if first_name}}{{first_name}}{{else}}there{{/if}}"), "."],
    ]),
    curl("POST", "/v1/messages", {
      comment: 'ada@example.com is a contact with name "Ada Lovelace" and metadata { "plan": "Growth" }.\nThe "renewal" template says: Hi {{first_name}}, your {{plan}} plan renews soon.\nShe gets: Hi Ada, your Growth plan renews soon. No variables needed.',
      body: { to: "ada@example.com", template: "renewal" },
      label: "Personalized from the contact",
    }),
    h("Retrieve, audit & prove"),
    endpoint("GET", "/v1/messages", "List messages (paginated, filterable)."),
    endpoint("GET", "/v1/messages/:id", "Fetch one message and its current status."),
    endpoint("GET", "/v1/messages/:id/audit", "Everything that happened to it, in order."),
    endpoint("GET", "/v1/messages/:id/proof", "A signed, verifiable proof bundle for the message."),
    curl("GET", "/v1/messages/msg_1a2b3c4d5e/audit", { label: "Read the trail" }),
    code(
      "json",
      `{
  "message_id": "msg_1a2b3c4d5e",
  "status": "delivered",
  "trail": [
    { "event": "queued",    "actor": "api_key:key_4t7wq", "timestamp": "2026-07-22T10:00:00Z", "metadata": {} },
    { "event": "sending",   "actor": "system", "timestamp": "2026-07-22T10:00:01Z", "metadata": {} },
    { "event": "sent",      "actor": "system", "provider": "ses", "provider_message_id": "0100018f…", "timestamp": "2026-07-22T10:00:02Z", "metadata": {} },
    { "event": "delivered", "actor": "system", "timestamp": "2026-07-22T10:00:05Z", "metadata": {} },
    { "event": "opened",    "actor": "system", "ip": "9x.x.x.x", "user_agent": "Mozilla/5.0…", "timestamp": "2026-07-22T10:14:00Z", "metadata": {} }
  ]
}`,
      "GET /v1/messages/:id/audit. Response",
    ),
    callout("note", "The do-not-send list is checked before every send. An address that bounced or reported spam gets nothing. Someone who unsubscribed gets no marketing or sales mail, and still gets transactional mail like receipts and password resets."),
  ],
};

export const templates: DocPage = {
  slug: "templates",
  title: "Templates",
  summary: "Reusable, versioned email designs you send by slug.",
  blocks: [
    p(
      "Author templates in the dashboard's visual studio (no code) or via the API. Reference one by ",
      c("slug"),
      " when sending and pass ",
      c("variables"),
      ": they're merged with Handlebars. Saved-contact details (name, first_name, custom fields) fill in automatically for every recipient; explicit variables override them.",
    ),
    endpoint("GET", "/v1/templates", "List templates."),
    endpoint("POST", "/v1/templates", "Create a template."),
    endpoint("GET", "/v1/templates/:id", "Fetch one template."),
    endpoint("PATCH", "/v1/templates/:id", "Update subject, body, or blocks."),
    endpoint("DELETE", "/v1/templates/:id", "Delete a template."),
    p("A template whose placeholders don't parse is refused when you save it, not when you send. Every new account starts with one called ", c("welcome"), "."),
    curl("POST", "/v1/templates", {
      body: {
        name: "Getting started",
        slug: "getting-started",
        subject: "Three things to try, {{name}}",
        html: "<h1>Hi {{name}}</h1><p>Get started at {{action_url}}.</p>",
      },
      label: "Create a template",
    }),
  ],
};

export const senders: DocPage = {
  slug: "senders",
  title: "Sender identities",
  summary: "Send from your own addresses.",
  blocks: [
    p("A sender is an address your mail comes from, with the name people see beside it. Add it once, confirm that it's yours, then use it as ", c("from"), "."),
    endpoint("GET", "/v1/senders", "List sender identities and their verification state."),
    endpoint("POST", "/v1/senders", "Add an address: { email, display_name }."),
    endpoint("POST", "/v1/senders/:id/check", "Look again, once the address is confirmed."),
    endpoint("PATCH", "/v1/senders/:id", "Move a sender between your own account and rootmail's setup."),
    endpoint("DELETE", "/v1/senders/:id", "Remove a sender."),
    curl("POST", "/v1/senders", {
      comment: "Amazon emails this address a link. Open it, then POST /v1/senders/:id/check.",
      body: { email: "hello@yourcompany.com", display_name: "Your Company" },
      label: "Add an address",
    }),
    h("Which account it goes through"),
    p(
      "With ",
      a("your own account", "sending-provider"),
      " connected, each address says which one it uses: ",
      c('sends_through: "own"'),
      " for your account, which is the default, or ",
      c('sends_through: "rootmail"'),
      " for rootmail's setup. Set it when you add the address, or change it later. Without an account of your own, everything goes through rootmail's setup.",
    ),
    curl("PATCH", "/v1/senders/:id", {
      comment: "Mail from this address now leaves through rootmail's setup. Your other addresses stay on your account.",
      body: { sends_through: "rootmail" },
      label: "Send one address through rootmail",
    }),
    callout("tip", "With your own provider, any address at a domain you've verified there works straight away. To send from your customers' domains, use ", a("client domains", "client-domains"), "."),
  ],
};

export const suppressions: DocPage = {
  slug: "suppressions",
  title: "Suppressions",
  summary: "The do-not-send list. Checked before every send.",
  blocks: [
    p(
      "rootmail maintains a suppression list per workspace (and per client domain): every bounce, complaint and unsubscribe is added to it. A bounce or a complaint stops all mail to that address. An unsubscribe stops marketing and sales mail, and leaves transactional mail alone.",
    ),
    endpoint("GET", "/v1/suppressions", "The whole list, newest first."),
    endpoint("GET", "/v1/suppressions/check", "Is an address suppressed, and why?"),
    endpoint("POST", "/v1/imports/suppressions", "Bulk-import a suppression list (e.g. from another provider)."),
    endpoint("POST", "/v1/contacts/unsubscribe", "Unsubscribe a contact."),
    curl("GET", "/v1/suppressions/check?email=ada@example.com", { label: "Is it suppressed?" }),
    code(
      "json",
      `{
  "email": "ada@example.com",
  "suppressed": true,
  "reason": "unsubscribe",
  "blocks": "marketing"
}`,
      "Response",
    ),
    list([
      [c("reason"), " is ", c("bounce"), ", ", c("complaint"), ", ", c("unsubscribe"), " or ", c("manual"), ". ", c("blocks"), " is ", c("all"), " mail or ", c("marketing"), " only."],
      ["One-click unsubscribe headers are added to marketing mail automatically."],
    ]),
  ],
};
