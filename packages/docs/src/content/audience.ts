import { curl, a, c, callout, code, DocPage, endpoint, h, list, p } from "../types";

export const contacts: DocPage = {
  slug: "contacts",
  title: "Contacts",
  summary: "The people you email. Created, updated, and looked up by address.",
  blocks: [
    p("Contacts are the individuals in your audience. Create them directly, import in bulk, or let them arrive through sign-up flows."),
    endpoint("POST", "/v1/contacts", "Add a contact, or update the one with that address."),
    endpoint("GET", "/v1/contacts", "Browse contacts. Paged, with q (email/name search), tag, status, and stage filters; returns total."),
    endpoint("GET", "/v1/contacts/tags", "Distinct tags across your contacts, with how many carry each."),
    endpoint("GET", "/v1/contacts/:email", "Look a contact up by email address."),
    endpoint("POST", "/v1/contacts/unsubscribe", "Unsubscribe a contact from marketing mail."),
    h("The full relationship (CRM)"),
    p(
      "Each contact is a full profile: audiences, notes, lifecycle events (subscribed, unsubscribed, imported) and recent sends with open/click times. Custom ",
      c("metadata"),
      " fields personalize templates automatically, and status changes carry their real side effects. Unsubscribing suppresses, resubscribing clears the suppression, and new tags can enroll into tag-triggered sequences.",
    ),
    endpoint("GET", "/v1/contacts/id/:id", "The full CRM view. Profile, stage, audiences, notes, lifecycle events, recent sends."),
    endpoint("GET", "/v1/contacts/stages", "How many contacts sit at each lifecycle stage. The pipeline at a glance."),
    endpoint("PATCH", "/v1/contacts/id/:id", "Edit name, phone, tags, metadata, status (active | unsubscribed), or stage (subscriber | engaged | customer | champion | at_risk)."),
    endpoint("DELETE", "/v1/contacts/id/:id", "Delete a contact (memberships and notes go too; send history stays)."),
    endpoint("POST", "/v1/contacts/id/:id/notes", "Add a note to a contact."),
    endpoint("DELETE", "/v1/contacts/id/:id/notes/:noteId", "Remove a note."),
    curl("POST", "/v1/contacts", {
      body: { email: "ada@example.com", name: "Ada Lovelace", metadata: { plan: "pro", signup_source: "docs" } },
      label: "Add or update a contact",
    }),
    list([
      ["Sending a contact again adds to it: new ", c("metadata"), " fields join the ones already there, and a field you leave out stays. ", c("tags"), " replaces the whole set."],
      ["PATCH replaces ", c("metadata"), " and ", c("tags"), " with what you send."],
      ["A sync can't bring back someone who left. To resubscribe a person who asked you to, PATCH their ", c("status"), " to ", c("active"), "."],
    ]),
    callout("note", "Your marketing plan is priced by contact size. See ", a("Pricing", "https://rootmail.io/pricing"), "."),
  ],
};

export const lists: DocPage = {
  slug: "lists",
  title: "Audiences (lists)",
  summary: "Group contacts into the audiences you send campaigns to.",
  blocks: [
    p("An audience (list) is a named group of contacts. Campaigns and sequences target audiences."),
    endpoint("GET", "/v1/lists", "List your audiences."),
    endpoint("POST", "/v1/lists", "Create an audience. Pass from_tag to seed it with everyone carrying that tag."),
    endpoint("GET", "/v1/lists/:id", "Fetch one audience."),
    endpoint("PATCH", "/v1/lists/:id", "Rename or edit an audience."),
    endpoint("DELETE", "/v1/lists/:id", "Delete an audience."),
    endpoint("GET", "/v1/lists/:id/contacts", "List the contacts in an audience. Paged, with q and stage filters; returns total and how many are at each stage."),
    endpoint("POST", "/v1/lists/:id/contacts", "Add a contact to an audience."),
    endpoint("DELETE", "/v1/lists/:id/contacts/:contactId", "Remove a contact from an audience."),
    endpoint("GET", "/v1/lists/:id/tags", "Distinct tags carried by this audience's members, with counts. Feeds campaign segments and A/B variants."),
    curl("POST", "/v1/lists/lst_8f21c4/contacts", {
      comment: "Create the audience with POST /v1/lists, then add people one at a time.",
      body: { email: "ada@example.com" },
      label: "Add someone to an audience",
    }),
    h("Audiences that describe themselves"),
    p(
      "An audience can hold a rule instead of a membership. Give it a filter and it stops being a list you maintain and becomes a question your contacts answer: everyone on a free plan who never finished onboarding, everyone dormant a month, everyone in a trial ending this week. Members are whoever matches right now, so it stays correct on its own. You never recompute it and push tags back in.",
    ),
    p(
      "This pairs with syncing your app's users. POST /v1/contacts upserts by email, so push whatever your product knows (plan, signup date, last active) onto a contact's metadata, then segment on those traits as trait:<key>.",
    ),
    endpoint("POST", "/v1/lists", "Create a rule audience. Pass filter alongside name."),
    endpoint("PATCH", "/v1/lists/:id", "Change the rule, or pass filter: null to make it an ordinary list again."),
    endpoint("POST", "/v1/lists/preview-segment", "How many contacts a rule WOULD reach. Read-only, saves nothing."),
    curl("POST", "/v1/lists", {
      comment: "Check the rule first: POST /v1/lists/preview-segment with the same filter returns its size.",
      body: {
        name: "Trials that never started",
        filter: {
          match: "all",
          conditions: [
            { field: "trait:plan", op: "eq", value: "free" },
            { field: "trait:onboarded", op: "eq", value: "false" },
          ],
        },
      },
      label: "Save a rule as an audience",
    }),
    p(
      "Fields: tag, stage, status, email, name, created_at, updated_at, and any synced trait as trait:<key>. Operators: eq, neq, contains, exists, not_exists, before, after. Match all (default) or any. A rule may hold up to 25 conditions.",
    ),
    callout(
      "note",
      "Always check the size before you send. A rule matching nobody looks exactly like a rule that works. A campaign to it goes out to nobody and still says it's sent. ",
      c("preview-segment"),
      " is there so that never happens quietly.",
    ),
    callout(
      "note",
      "Unsubscribed and deleted contacts are never in a rule audience, whatever the rule says. That is not something a filter can opt out of.",
    ),
    h("Growing an audience (public signup)"),
    p(
      "Enable signup on an audience and it grows itself: every audience gets a hosted, branded signup page plus an embeddable HTML form for your own site. Double opt-in (default) sends a confirmation email from your verified sender; the signup tag is applied to every subscriber. A sequence triggered by that tag is your welcome automation. Every signup is saved, even when you have more people than your plan covers: new campaigns wait until there's room, and nobody is turned away.",
    ),
    p(
      "With double opt-in on, nobody joins until they press the link. When the confirmation can't go out yet, because the day's emails are used up or, during the beta, because rootmail's setup can't reach that inbox, the answer's ",
      c("state"),
      " is ",
      c("waitlisted"),
      " and we try again for 30 days. ",
      c("waiting"),
      " on the growth endpoint lists who, and why.",
    ),
    endpoint("PATCH", "/v1/lists/:id", "Enable signup: signup_enabled, double_opt_in, signup_tag, signup_redirect_url."),
    endpoint("POST", "/v1/subscribe", "PUBLIC. Subscribe someone: { list_id, email, name? }. Also accepts a plain HTML form post."),
    endpoint("GET", "/v1/lists/:id/growth", "Who joined, left and is waiting over 30 days, and the address of the sign-up page."),
    code(
      "html",
      `<!-- Drop this on your site. Style it however you like -->
<form action="https://api.rootmail.io/v1/subscribe" method="post">
  <input type="hidden" name="list_id" value="lst_your_audience">
  <input type="email" name="email" placeholder="you@example.com" required>
  <input type="text" name="name" placeholder="Your name">
  <input type="text" name="website" style="display:none" tabindex="-1" autocomplete="off">
  <button type="submit">Subscribe</button>
</form>`,
      "embed.html",
    ),
    callout("note", "The hidden ", c("website"), " field is a honeypot. Leave it in. Bots fill it; humans never see it."),
  ],
};

export const imports: DocPage = {
  slug: "imports",
  title: "Imports & migration",
  summary: "Bring your contacts and your do-not-email list over.",
  blocks: [
    p("Move in from another provider in one step. Import contacts and, crucially, your suppression list so you never email someone who already opted out."),
    endpoint("POST", "/v1/imports/contacts", "Import contacts as JSON, up to 25,000 at a time."),
    endpoint("POST", "/v1/imports/suppressions", "Import a do-not-email list as JSON, up to 25,000 at a time."),
    // The affirmation was enforced in the API and mentioned nowhere here, so the
    // most sensitive ingestion path in the product read as a frictionless bulk
    // upload from an arbitrary CSV. Anyone assessing whether we are a responsible
    // sender reads the docs, not the source.
    callout(
      "warn",
      "Importing contacts requires ", c("permission_confirmed: true"), ": your explicit confirmation that everyone on the list gave you permission to email them. Purchased, rented, scraped and appended lists aren't allowed, and the request is refused without the confirmation. We record it against the import.",
    ),
    curl("POST", "/v1/imports/contacts", {
      comment: "list_id is optional. Without it they join your contacts and no audience.",
      body: {
        list_id: "lst_8f21c4",
        permission_confirmed: true,
        entries: [
          { email: "ada@example.com", first_name: "Ada", last_name: "Lovelace", tags: ["customer"], metadata: { plan: "pro" } },
          { email: "grace@example.com", name: "Grace Hopper", status: "unsubscribed" },
        ],
      },
      label: "Import contacts",
    }),
    p(
      "Anyone whose ",
      c("status"),
      " says they unsubscribed, bounced or complained goes on your do-not-send list, not into your audience. Someone you already have keeps their details and gains the new ones. An import never starts a sequence. The answer counts who was imported, updated, suppressed and skipped. For a CSV file, use Import in the dashboard.",
    ),
    h("From SendGrid, Postmark, or Mailgun"),
    p("Export your contacts and suppressions from your current provider, then import both."),
    curl("POST", "/v1/imports/suppressions", {
      comment: "Bring your old provider's do-not-send list first, so nobody who opted out hears from you.",
      body: {
        source: "sendgrid",
        entries: [
          { email: "old-bounce@example.com", reason: "bounce" },
          { email: "unsubscribed@example.com", reason: "unsubscribe" },
        ],
      },
      label: "Import suppressions",
    }),
    callout("tip", "Do the suppression import first, then contacts. That way a re-imported contact who previously unsubscribed stays suppressed."),
  ],
};
