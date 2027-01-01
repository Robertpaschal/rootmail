import { a, b, c, callout, code, DocPage, h, list, p, params } from "../types";

export const sdk: DocPage = {
  slug: "sdk",
  title: "Node SDK",
  summary: "@rootmail/node, the typed Node client.",
  blocks: [
    p("The official Node client covers sending, client domains, contacts, campaigns, webhooks and the rest of the public API with TypeScript types, one ", c("RootMailError"), " for anything that goes wrong, and sub-tenant scoping. What you pass in is camelCase. What comes back is the API's own snake_case JSON, as these pages show it."),
    h("Install"),
    code("bash", "npm install @rootmail/node", "terminal"),
    p("It needs Node 18 or newer and has no dependencies. Create a client with your API key:"),
    code(
      "ts",
      `import { RootMail } from "@rootmail/node";

const mail = new RootMail({
  apiKey: process.env.ROOTMAIL_API_KEY!,
  // baseUrl defaults to https://api.rootmail.io
});`,
      "init.ts",
    ),
    h("Resources"),
    p("Each API area is a resource on the client:"),
    params([
      { name: "mail.messages", type: "resource", desc: ["create, get, list, audit, proof, recordEvent"] },
      { name: "mail.templates", type: "resource", desc: ["create, get, list, update, delete"] },
      { name: "mail.contacts", type: "resource", desc: ["upsert, list, get, unsubscribe, isSuppressed"] },
      { name: "mail.lists", type: "resource", desc: ["create, get, list, update, delete, previewSegment, contacts, addContact, removeContact"] },
      { name: "mail.campaigns", type: "resource", desc: ["create, get, list, update, delete, preview, setRecipientCopy, send, cancel, analytics"] },
      { name: "mail.sequences", type: "resource", desc: ["create, get, list, update, delete, enroll, enrollments, cancelEnrollment, analytics"] },
      { name: "mail.threads", type: "resource", desc: ["list, get, reply"] },
      { name: "mail.subTenants", type: "resource", desc: ["create, get, list, verify, pause, resume, auth"] },
      { name: "mail.webhooks", type: "resource", desc: ["create, get, list, update, delete, test, deliveries, replay"] },
      { name: "mail.deliverability / mail.analytics", type: "resource", desc: ["get"] },
      { name: "mail.suppressions", type: "resource", desc: ["check"] },
      { name: "mail.imports", type: "resource", desc: ["contacts, suppressions"] },
      { name: "mail.testing", type: "resource", desc: ["the test recipients: list, reset"] },
      { name: "mail.privacy", type: "resource", desc: ["export, erase"] },
      { name: "mail.sendingProvider", type: "resource", desc: ["get, connect, check, disconnect"] },
      { name: "mail.assistant", type: "resource", desc: ["ask"] },
    ]),
    callout(
      "note",
      "npm has version 0.2. ",
      c("contacts.list"),
      ", ",
      c("imports.contacts"),
      ", ",
      c("campaigns.cancel"),
      ", ",
      c("subTenants.pause"),
      " and ",
      c("resume"),
      ", ",
      c("webhooks.test"),
      " and ",
      c("replay"),
      ", and ",
      c("sendingProvider.check"),
      " come with 0.3. Until it's out, call those over HTTP.",
    ),
    h("Sub-tenant scoping"),
    code("ts", `const scoped = mail.withSubTenant("tnt_123");
await scoped.messages.create({ to, subject, html }); // sends as that client`, "scoped.ts"),
    callout("tip", "Set ", c("idempotencyKey"), " on ", c("messages.create"), " to make a send safe to retry."),
  ],
};

export const cli: DocPage = {
  slug: "cli",
  title: "CLI",
  summary: "@rootmail/cli, for your shell and CI. Not on npm yet.",
  blocks: [
    callout("note", "The CLI isn't published to npm yet, so installing it won't work today. Until it is, use ", c("curl"), " against the API: see the ", a("Quickstart", "quickstart"), ". This page shows how the CLI will work."),
    p("Common commands:"),
    code(
      "bash",
      `rootmail send --to ada@example.com --template welcome
rootmail deliverability                       # reputation score + rates
rootmail import:suppressions sendgrid-export.csv
rootmail assistant "set up a 3-step onboarding sequence"`,
      "terminal",
    ),
    list([
      ["Each command is one call to the same API, so it works in CI too."],
      ["Use a ", c("rm_test_…"), " key to dry-run in the sandbox."],
    ]),
  ],
};

export const migration: DocPage = {
  slug: "migration",
  title: "Migrating in",
  summary: "Move from SendGrid, Postmark, or Mailgun.",
  blocks: [
    p("Bring your contacts and your suppression list, so nobody who opted out hears from you again. If you're on Mailgun, Amazon SES or your own mail server you don't have to leave: ", a("connect it", "sending-provider"), " and it keeps carrying your email."),
    h("Steps"),
    list([
      ["Export your ", b("suppression/unsubscribe list"), " from your current provider and ", a("import it first", "imports"), "."],
      ["Export your ", b("contacts"), " and import them. Anyone previously suppressed stays suppressed."],
      ["Add the ", a("address you send from", "senders"), " and open the link it gets."],
      ["Swap your send calls to ", c("POST /v1/messages"), ". ", a("Messages", "messages"), " has every field."],
      ["Point a ", a("webhook", "webhooks"), " at your app for deliveries, bounces, opens and clicks."],
    ], true),
    callout("tip", "Run in the sandbox with a test key while you cut over. Sandbox sends are free and run everything but the delivery."),
  ],
};
