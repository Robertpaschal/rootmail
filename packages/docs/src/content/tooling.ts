import { a, b, c, callout, code, DocPage, h, list, p, params } from "../types";

export const sdk: DocPage = {
  slug: "sdk",
  title: "Node SDK",
  summary: "@rootmail/node, the typed Node client.",
  blocks: [
    p("The official Node client covers sending, client domains, contacts, campaigns, webhooks and the rest of the public API with TypeScript types, maps snake_case JSON to camelCase, normalizes errors into one ", c("RootMailError"), ", and adds sub-tenant scoping."),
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
      { name: "mail.contacts", type: "resource", desc: ["upsert, get, unsubscribe, isSuppressed"] },
      { name: "mail.lists", type: "resource", desc: ["audiences + membership"] },
      { name: "mail.campaigns", type: "resource", desc: ["create, send, analytics"] },
      { name: "mail.sequences", type: "resource", desc: ["create, enroll, enrollments, analytics"] },
      { name: "mail.threads", type: "resource", desc: ["list, get, reply"] },
      { name: "mail.subTenants", type: "resource", desc: ["client domains + verify"] },
      { name: "mail.webhooks", type: "resource", desc: ["endpoints + deliveries"] },
      { name: "mail.deliverability / mail.analytics", type: "resource", desc: ["reputation + the funnel"] },
      { name: "mail.suppressions / mail.imports", type: "resource", desc: ["do-not-send list + migration"] },
      { name: "mail.privacy / mail.retention", type: "resource", desc: ["data requests + how long mail is kept"] },
      { name: "mail.exports / mail.sendingProvider", type: "resource", desc: ["a signed export of what you sent + your own sender"] },
      { name: "mail.assistant", type: "resource", desc: ["the AI agent"] },
    ]),
    h("Sub-tenant scoping"),
    code("ts", `const scoped = mail.withSubTenant("tnt_123");
await scoped.messages.create({ to, subject, html }); // sends as that client`, "scoped.ts"),
    callout("tip", "Set ", c("idempotencyKey"), " on any create call to make it safe to retry."),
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
      ["Everything is a subcommand of the same API. Scriptable in CI."],
      ["Use a ", c("rm_test_…"), " key to dry-run in the sandbox."],
    ]),
  ],
};

export const migration: DocPage = {
  slug: "migration",
  title: "Migrating in",
  summary: "Move from SendGrid, Postmark, or Mailgun in minutes.",
  blocks: [
    p("Bring your contacts and your suppression list, so nobody who opted out hears from you again. If you're on Mailgun, Amazon SES or your own mail server you don't have to leave: ", a("connect it", "sending-provider"), " and it keeps carrying your email."),
    h("Steps"),
    list([
      ["Export your ", b("suppression/unsubscribe list"), " from your current provider and ", a("import it first", "imports"), "."],
      ["Export your ", b("contacts"), " and import them. Anyone previously suppressed stays suppressed."],
      ["Add and verify your ", a("sender domain", "senders"), " (publish a few DNS records; the dashboard checks them)."],
      ["Swap your send calls to ", a("mail.messages.create", "messages"), ": the shape is familiar."],
      ["Point a ", a("webhook", "webhooks"), " at your app for delivery + engagement events."],
    ], true),
    callout("tip", "Run in the sandbox with a test key while you cut over. Sandbox sends are free and exercise your full integration."),
  ],
};
