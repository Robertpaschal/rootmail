import { and, eq } from "drizzle-orm";
import { env, generateApiKey, newId } from "@rootmail/core";
import {
  apiKeys,
  closeDb,
  db,
  organizations,
  type Organization,
  templates,
  type Workspace,
  workspaces,
} from "./index";

// No staff are seeded — the first staff account is created via the gated
// first-run bootstrap (POST /v1/admin/auth/bootstrap), so there's never a
// hardcoded admin login in any environment.

/** The demo account is on Paid, so every screen and the smoke test have room. */
const DEMO_ORDER = {
  transactionalBlocks: 1,
  marketingContacts: 1_000,
  paidSince: new Date("2026-01-01T00:00:00Z"),
} as const;

async function ensureOrganization(): Promise<Organization> {
  const [existing] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.slug, "acme"))
    .limit(1);
  if (existing) {
    if (existing.transactionalBlocks < 1 || existing.marketingContacts < 1_000) {
      await db
        .update(organizations)
        .set({ ...DEMO_ORDER, updatedAt: new Date() })
        .where(eq(organizations.id, existing.id));
      Object.assign(existing, DEMO_ORDER);
    }
    return existing;
  }

  const [row] = await db
    .insert(organizations)
    .values({
      id: newId("organization"),
      name: "Acme Inc",
      slug: "acme",
      // Marketing and sales sends are refused without one — CAN-SPAM requires a
      // physical address on commercial mail. A seed org without it cannot
      // exercise the marketing path at all, which is not a realistic demo of an
      // organisation that would be sending any.
      postalAddress: "500 Terry Francine St, San Francisco, CA 94158, USA",
      ...DEMO_ORDER,
    })
    .returning();
  return row;
}

async function ensureWorkspace(
  organizationId: string,
  name: string,
  slug: string,
  environment: "live" | "test",
): Promise<Workspace> {
  const [existing] = await db
    .select()
    .from(workspaces)
    .where(and(eq(workspaces.organizationId, organizationId), eq(workspaces.slug, slug)))
    .limit(1);
  if (existing) return existing;

  const [row] = await db
    .insert(workspaces)
    .values({ id: newId("workspace"), organizationId, name, slug, environment })
    .returning();
  return row;
}

async function ensureWelcomeTemplate(workspaceId: string): Promise<void> {
  const [existing] = await db
    .select()
    .from(templates)
    .where(and(eq(templates.workspaceId, workspaceId), eq(templates.slug, "welcome")))
    .limit(1);
  if (existing) return;

  await db.insert(templates).values({
    id: newId("template"),
    workspaceId,
    name: "Welcome",
    slug: "welcome",
    type: "transactional",
    subject: "Welcome to {{product}}, {{name}}!",
    html:
      '<h1>Welcome, {{name}} 👋</h1>' +
      "<p>Thanks for joining {{product}} — we're glad you're here.</p>" +
      '<p><a href="{{action_url}}">Get started</a></p>',
    text: "Welcome, {{name}}!\n\nThanks for joining {{product}}.\nGet started: {{action_url}}",
    variablesSchema: { name: "string", product: "string", action_url: "string (url)" },
  });
}

async function createApiKey(
  workspaceId: string,
  name: string,
  mode: "live" | "test",
): Promise<string> {
  const generated = generateApiKey(mode);
  await db.insert(apiKeys).values({
    id: newId("apiKey"),
    workspaceId,
    name,
    prefix: generated.prefix,
    last4: generated.last4,
    keyHash: generated.hash,
    mode,
  });
  return generated.key;
}

async function main() {
  const org = await ensureOrganization();
  const production = await ensureWorkspace(org.id, "Production", "production", "live");
  const sandbox = await ensureWorkspace(org.id, "Sandbox", "sandbox", "test");
  await ensureWelcomeTemplate(production.id);

  const liveKey = await createApiKey(production.id, "Seed key", "live");
  const testKey = await createApiKey(sandbox.id, "Seed test key", "test");

  const line = "─".repeat(64);
  console.log(`\n${line}`);
  console.log("  rootmail — seed complete");
  console.log(line);
  console.log(`  Organization : ${org.name}  (${org.id})`);
  console.log(`  Workspace    : ${production.name}  (${production.id})  [live]`);
  console.log(`  Workspace    : ${sandbox.name}  (${sandbox.id})  [test]`);
  console.log(`  Template     : welcome  (transactional)`);
  console.log(line);
  console.log("  LIVE API key (copy now — only its hash is stored):\n");
  console.log(`      ${liveKey}\n`);
  console.log("  TEST API key:\n");
  console.log(`      ${testKey}`);
  console.log(line);
  console.log("  Admin console (apps/admin): bootstrap the first staff with\n");
  console.log("      POST /v1/admin/auth/bootstrap  { email, password, secret: INTERNAL_API_SECRET }");
  console.log(line);
  console.log("  Send your first email:\n");
  console.log(`    curl -s ${env.PUBLIC_API_URL}/v1/messages \\`);
  console.log(`      -H "Authorization: Bearer ${liveKey}" \\`);
  console.log(`      -H "Content-Type: application/json" \\`);
  console.log(
    `      -d '{"to":"ada@example.com","template":"welcome",` +
      `"variables":{"name":"Ada","product":"rootmail","action_url":"https://rootmail.io"}}'`,
  );
  console.log(`${line}\n`);

  await closeDb();
}

main().catch(async (err) => {
  console.error(err);
  await closeDb().catch(() => {});
  process.exit(1);
});
