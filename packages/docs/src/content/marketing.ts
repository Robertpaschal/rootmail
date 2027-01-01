import { curl, a, b, c, callout, DocPage, endpoint, h, p, reqres } from "../types";

/** A date in a printed sample must still be ahead when someone pastes it. */
const nextYear = (rest: string) => `${new Date().getUTCFullYear() + 1}-${rest}`;

export const campaigns: DocPage = {
  slug: "campaigns",
  title: "Campaigns",
  summary: "Send one email to a whole audience, and measure how it lands.",
  blocks: [
    p("A campaign is a one-time send to an audience: a newsletter, an announcement. Create it, then send (or schedule) it; suppressed and unsubscribed contacts are skipped automatically."),
    p(
      "Every recipient gets a personalized copy: the template's ",
      c("{{placeholders}}"),
      " fill from each contact's own record (name, first_name, phone, custom metadata fields) at send time. One template, tailored per person.",
    ),
    endpoint("GET", "/v1/campaigns", "List campaigns."),
    endpoint("POST", "/v1/campaigns", "Create a campaign (audience + template)."),
    endpoint("GET", "/v1/campaigns/:id", "Fetch one campaign."),
    endpoint("PATCH", "/v1/campaigns/:id", "Edit a draft campaign."),
    endpoint("POST", "/v1/campaigns/:id/send", "Send or schedule the campaign. Scheduling it again moves it."),
    endpoint("POST", "/v1/campaigns/:id/cancel", "Stop a scheduled campaign, or the rest of one that's going out."),
    endpoint("GET", "/v1/campaigns/:id/analytics", "The campaign's funnel: sent → delivered → opened → clicked."),
    endpoint("DELETE", "/v1/campaigns/:id", "Delete a draft campaign."),
    h("Before your first one"),
    p("The law asks for a postal address at the end of marketing mail, so a campaign is refused until your account has one:"),
    curl("PATCH", "/v1/organization", { body: { postal_address: "12 Market Street, London E1 6AN" }, label: "Set your postal address" }),
    curl("POST", "/v1/campaigns/cmp_3k9x2/send", {
      comment: "Create it with POST /v1/campaigns { name, list_id, template_id }, then schedule it:",
      body: { scheduled_at: nextYear("03-01T15:00:00Z") },
      label: "Schedule a campaign",
    }),
    p("Leave ", c("scheduled_at"), " out to send it now. A time that has passed is refused."),
    h("Segments & A/B by tags"),
    p("Two optional fields target the send. ", c("segment_tag"), " narrows the audience to list members carrying that tag. ", c("variants"), " (up to 4) A/B-tests by tag: a contact carrying a variant's tag gets that variant's template (and optional subject) instead of the base message. First matching variant wins, everyone else gets the base. Distinct tags for a list come from ", c("GET /v1/lists/:id/tags"), "."),
    curl("POST", "/v1/campaigns", {
      body: {
        name: "March newsletter",
        list_id: "lst_8f21c4",
        template_id: "tpl_8f21c4",
        segment_tag: "active",
        variants: [{ tag: "vip", template_id: "tpl_8f21c5", subject: "A thank-you for being a VIP" }],
      },
      label: "One audience, two emails",
    }),

    h("Pre-flight: read (and change) each person's copy"),
    p(
      "A campaign reaches everyone at once, so there's no checking it afterwards. ",
      c("GET /v1/campaigns/:id/preview"),
      " shows each recipient's own email (the variant their tags select, filled from their contact) by the same rules the send applies. It changes nothing. ",
      c("missing"),
      " names the placeholders that person has no value for. A campaign with any of those is refused, so nobody gets a gap where their name should be.",
    ),
    p(
      "If one person's copy isn't right, replace it. ",
      c("PUT /v1/campaigns/:id/overrides"),
      " stores a subject and/or body against a single recipient; theirs wins over the template ",
      b("and"),
      " over any A/B variant. Draft and scheduled campaigns only. An override on a campaign that already went out is refused rather than silently ignored.",
    ),
    ...reqres("GET", "/v1/campaigns/:id/preview", "Each recipient's actual copy, before it goes.", {
      response: `{
  "object": "list",
  "total": 1,
  "next_cursor": null,
  "has_more": false,
  "data": [
    {
      "object": "campaign_recipient",
      "email": "grace@example.com",
      "name": "Grace Hopper",
      "tags": ["vip"],
      "variant_tag": "vip",
      "template_name": "Newsletter VIP",
      "edited": false,
      "missing": [],
      "subject": "VIP news, Grace",
      "html": "<p>Hi Grace. As one of our first customers…</p>",
      "text": "Hi Grace. As one of our first customers…"
    }
  ]
}`,
    }),
    ...reqres("PUT", "/v1/campaigns/:id/overrides", "Replace one recipient's copy.", {
      request: `{
  "email": "linus@example.com",
  "subject": "Just for you, {{first_name}}",
  "html": "<p>Hi {{first_name}}. A hand-written note only you get.</p>"
}`,
    }),
    endpoint("DELETE", "/v1/campaigns/:id/overrides?email=…", "Put a recipient back on the normal copy."),
    curl("PUT", "/v1/campaigns/cmp_3k9x2/overrides", {
      comment: "GET /v1/campaigns/:id/preview shows each recipient's real copy. Fix the one that reads wrong:",
      body: { email: "ada@example.com", subject: "A quick note", html: "<p>Hi there. Here's the update.</p>" },
      label: "Change one recipient's copy",
    }),
    callout(
      "note",
      "An edited copy still goes through the normal send path: {{variables}} you type are filled from the contact's record, and your postal address and the unsubscribe link still go at the end.",
    ),
  ],
};

export const sequences: DocPage = {
  slug: "sequences",
  title: "Sequences",
  summary: "Automated, multi-step drips that stop when someone replies.",
  blocks: [
    p("A sequence emails a contact over time (a welcome series, an onboarding drip) with waits between steps. It exits automatically the moment the contact replies. Each step's template personalizes from the enrollee's own contact record (name, first_name, custom fields), automatically."),
    endpoint("GET", "/v1/sequences", "List sequences."),
    endpoint("POST", "/v1/sequences", "Create a sequence with its steps. Each send step names a template you already have."),
    endpoint("GET", "/v1/sequences/:id", "Fetch a sequence."),
    endpoint("PATCH", "/v1/sequences/:id", "Edit steps or pause/resume."),
    endpoint("POST", "/v1/sequences/:id/enroll", "Enroll a contact: { email }. They must be a contact who can get marketing mail."),
    endpoint("GET", "/v1/sequences/:id/enrollments", "List who's enrolled and where they are."),
    endpoint("POST", "/v1/sequences/:id/enrollments/:enrollmentId/cancel", "Remove a contact from the sequence."),
    endpoint("GET", "/v1/sequences/:id/analytics", "Per-step delivery and drop-off."),
    curl("POST", "/v1/sequences", {
      body: {
        name: "Onboarding",
        steps: [
          { type: "send", template: "welcome" },
          { type: "wait", hours: 48 },
          { type: "send", template: "getting-started" },
        ],
        trigger: { type: "contact_tagged", tag: "customer" },
      },
      label: "Create a sequence",
    }),
    p(
      "With that trigger, anyone who gets the tag ",
      c("customer"),
      " starts the sequence. Leave ",
      c("trigger"),
      " out and people join when you enroll them. Like a campaign, it needs your postal address first.",
    ),
    callout("note", "Sequences and campaigns are on every plan. Each email they send counts as a marketing email, and a campaign that needs more than you have left returns ", c("quota_exceeded"), " before it starts, so it isn't half sent."),
    // "Multi-step drip that stops on reply" is the shape of a cold-outreach tool,
    // and the restriction that makes it NOT one lived only in code. Anyone
    // judging what this product is for reads this page.
    callout(
      "warn",
      "Sequences are for people you already have a relationship with. Onboarding, activation, renewals. Marketing and sales mail can only go to contacts already in your audience: a send to an address you haven't collected is refused. rootmail isn't a cold-outreach tool and won't work as one.",
    ),
  ],
};

export const threads: DocPage = {
  slug: "threads",
  title: "Replies & threads",
  summary: "Replies to your mail, kept with the conversation they answer.",
  blocks: [
    p("Mail goes out with a reply address of ours unless you set ", c("reply_to"), ". When someone answers it, the reply joins its thread. Read threads over the API, answer them, and get a webhook the moment a reply arrives."),
    endpoint("GET", "/v1/threads", "List conversation threads."),
    endpoint("GET", "/v1/threads/:id", "Fetch a thread and its messages."),
    endpoint("POST", "/v1/threads/:id/reply", "Send a reply into the thread."),
    endpoint("POST", "/v1/inbound", "Make up a reply, to test your handling. Sandbox only."),
    h("React to replies in real time"),
    p("Subscribe to the ", c("message.received"), " webhook event to route replies straight into your own systems. See ", a("Webhooks", "webhooks"), "."),
    curl("POST", "/v1/threads/thr_5m2q8/reply", {
      body: { html: "<p>Thanks for writing back.</p>" },
      label: "Reply in a thread",
    }),
  ],
};
