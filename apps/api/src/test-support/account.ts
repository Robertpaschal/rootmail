import { eq } from "drizzle-orm";
import { hashApiKey } from "@rootmail/core";
import { apiKeys, db, organizations, rootmailRouteHours, workspaces } from "@rootmail/db";
import type { buildServer } from "../server";

type App = Awaited<ReturnType<typeof buildServer>>;
let n = 0;

/** One account with a workspace and a key, and a way to call the API as it. */
export async function testAccount(mode: "live" | "test" = "test", org: Partial<typeof organizations.$inferInsert> = {}) {
  const s = `acc${Date.now()}${++n}`;
  const key = `rm_${mode}_${s}`;
  // Everyone on Rootmail's setup shares a limit: one test's mail must not stop the next.
  await db.delete(rootmailRouteHours);
  await db.insert(organizations).values({ id: `org_${s}`, name: "Acme", slug: s, ...org });
  await db.insert(workspaces).values({ id: `ws_${s}`, organizationId: `org_${s}`, name: "Acme", slug: s, environment: mode });
  await db.insert(apiKeys).values({ id: `key_${s}`, workspaceId: `ws_${s}`, name: "k", prefix: `rm_${mode}`, last4: key.slice(-4), keyHash: hashApiKey(key), mode });
  return {
    org: `org_${s}`,
    ws: `ws_${s}`,
    key,
    /** The answer's status and JSON. `body` is sent as JSON, or as text with `text/plain`. */
    async call(app: App, method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", url: string, body?: unknown, headers: Record<string, string> = {}) {
      const res = await app.inject({ method, url, headers: { authorization: `Bearer ${key}`, ...headers }, ...(body === undefined ? {} : { payload: body as object }) });
      return { status: res.statusCode, headers: res.headers, body: res.json() as any };
    },
    remove: () => db.delete(organizations).where(eq(organizations.id, `org_${s}`)),
  };
}
