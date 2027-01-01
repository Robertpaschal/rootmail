# @rootmail/node

The Node.js client for [Rootmail](https://rootmail.io). Send your product's
email, give each of your customers their own sending domain, and see what
happened to every message.

```bash
npm install @rootmail/node
```

Requires Node.js ≥ 18 (uses the global `fetch`).

## Usage

```ts
import { RootMail } from "@rootmail/node";

const mail = new RootMail({ apiKey: process.env.ROOTMAIL_API_KEY! });
```

Create a key in the [dashboard](https://app.rootmail.io), under Developers. A
test key (`rm_test_…`) runs everything and sends nothing. The full reference is
at [developers.rootmail.io](https://developers.rootmail.io/docs/sdk).

### Send

```ts
// Via a template
await mail.send({
  to: "user@example.com",
  template: "welcome",
  variables: { name: "Ada", product: "rootmail" },
  idempotencyKey: `welcome-${user.id}`,
});

// Inline HTML
await mail.send({
  to: { email: "user@example.com", name: "Ada" },
  subject: "Hello {{name}}",
  html: "<h1>Hi {{name}}</h1>",
  variables: { name: "Ada" },
  priority: "high",
  sendAt: new Date(Date.now() + 60_000), // schedule
});
```

`send()` returns the created `Message`. A `{{placeholder}}` with no value is
refused rather than sent with a gap. Reusing an `idempotencyKey` returns the
original message instead of sending again.

### Messages

```ts
const message = await mail.messages.get(id);
const page = await mail.messages.list({ limit: 100, status: "delivered" });
if (page.has_more) await mail.messages.list({ limit: 100, status: "delivered", cursor: page.next_cursor! });
const { trail } = await mail.messages.audit(id);  // full lifecycle
await mail.messages.recordEvent(id, { event: "opened", ip: "102.x.x.x" });
```

### Sub-tenants

Give your platform's customers their own verified sending domain.

```ts
const tenant = await mail.subTenants.create({
  name: "Sunset Villas",
  sendingDomain: "sunsetvillas.com",
  externalId: "customer_8821",        // your id for this customer
});

// tenant.dns_records — show these in your own onboarding UI
for (const r of tenant.dns_records!) {
  console.log(r.type, r.host, "→", r.value);
}

const result = await mail.subTenants.verify(tenant.id);
if (result.verified) {
  // Send from the customer's domain
  await mail.withSubTenant(tenant.id).send({
    to: "guest@gmail.com",
    subject: "Booking confirmed",
    html: "<h1>See you soon!</h1>",
  });
}
```

`mail.withSubTenant(id)` returns a client scoped to that sub-tenant (every
request carries the `X-Rootmail-Subtenant` header).

### Contacts & suppression

```ts
await mail.contacts.upsert({ email: "user@example.com", name: "Ada", tags: ["beta"] });
await mail.contacts.unsubscribe("user@example.com");
const suppressed = await mail.contacts.isSuppressed("user@example.com");
```

### More resources

The same typed client covers the rest of the API:

```ts
await mail.templates.create({ name, slug, type, subject, html });   // + list/get/update/delete
await mail.lists.create({ name });                                  // + addContact/removeContact/contacts
await mail.campaigns.create({ name, listId, templateId });          // + get/update/send/delete
await mail.sequences.create({ name, steps });                       // + enroll/enrollments/cancelEnrollment
await mail.threads.list();                                          // + get/reply
const hook = await mail.webhooks.create({ url, events: ["message.delivered"] });
//      hook.secret — signing secret, shown once; verify it on inbound deliveries
await mail.webhooks.test(hook.id);                                  // one signed webhook.test, now
await mail.webhooks.deliveries(hook.id);                            // + replay/list/get/update/delete
await mail.imports.contacts({ listId, permissionConfirmed: true, entries: [{ email, name }] });
```

## Error handling

Failed requests throw `RootMailError` with `status`, `code`, `message`, and
optional `details`:

```ts
import { RootMailError } from "@rootmail/node";

try {
  await mail.send({ to: "x@example.com", subject: "Hi", html: "<p>Hi</p>" });
} catch (err) {
  if (err instanceof RootMailError) {
    console.error(err.status, err.code, err.message);
  }
}
```

## License

MIT
