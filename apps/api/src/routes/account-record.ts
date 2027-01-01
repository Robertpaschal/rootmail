import { Readable } from "node:stream";
import { and, asc, eq, getTableColumns, gt, inArray } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { Errors } from "@rootmail/core";
import {
  auditEntries,
  campaigns,
  contacts,
  db,
  listContacts,
  lists,
  messages,
  sequences,
  subTenants,
  suppressions,
  templates,
  threadMessages,
  threads,
  workspaces,
} from "@rootmail/db";
import { requirePermission } from "../lib/permissions";

/**
 * Everything a customer has here, in one file they can keep.
 *
 * The product's promise is that the record is theirs, so leaving has to be one
 * download and not a support ticket. It is newline-delimited JSON, one thing to
 * a line, each naming its `object`, because that is readable without us and a
 * long history can be streamed a page at a time instead of built in memory.
 *
 * The last line counts what was written. A file without it was cut short.
 *
 * It is free on every plan and unsigned. The signed, range-bound version for an
 * auditor is /v1/exports/compliance.
 */
const PAGE = 500;

// What stays behind: keys that sign as the customer, and bookkeeping that is
// ours rather than theirs. Anything added to a table later is exported unless
// it is named here, so a new SECRET must be added to this list (the test fails
// on a column that looks like one).
const KEPT_BACK: Record<string, readonly string[]> = {
  client: [
    "dkimPrivateKey", "nextDkimPrivateKey", "nextDkimPublicKey", "nextDkimSelector", "verificationToken",
    "sesDkimTokens", "sesIdentityStatus", "sesTenantName", "sesTenantArn", "sesTenantIdentities", "identityAccount",
  ],
  message: ["authRequestFingerprint", "idempotencyKey", "retryCount"],
};

const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

type Row = Record<string, unknown> & { id: string };
type Source = PgTable & { id: PgColumn; workspaceId: PgColumn; subTenantId?: PgColumn };

function line(object: string, row: Record<string, unknown>): string {
  const out: Record<string, unknown> = { object };
  const held = KEPT_BACK[object] ?? [];
  for (const [k, v] of Object.entries(row)) if (!held.includes(k)) out[snake(k)] = v;
  return `${JSON.stringify(out)}\n`;
}

/** A table a page at a time, in id order, so memory stays flat at any size. */
async function* pages(table: Source, workspaceId: string, client: string | null): AsyncGenerator<Row[]> {
  // The clients table is the one place a client is named by its own id.
  const theirs = client ? eq(table.subTenantId ?? table.id, client) : undefined;
  let after = "";
  for (;;) {
    const rows = (await db
      .select()
      .from(table as PgTable)
      .where(and(eq(table.workspaceId, workspaceId), theirs, gt(table.id, after)))
      .orderBy(asc(table.id))
      .limit(PAGE)) as Row[];
    if (rows.length) yield rows;
    if (rows.length < PAGE) return;
    after = rows[rows.length - 1]!.id;
  }
}

function groupBy<T, K extends keyof T>(rows: T[], key: K): Map<T[K], T[]> {
  const out = new Map<T[K], T[]>();
  for (const r of rows) out.set(r[key], [...(out.get(r[key]) ?? []), r]);
  return out;
}

const PLAIN: [string, Source][] = [
  ["client", subTenants as unknown as Source],
  ["contact", contacts as unknown as Source],
  ["suppression", suppressions as unknown as Source],
  ["template", templates as unknown as Source],
  ["campaign", campaigns as unknown as Source],
  ["sequence", sequences as unknown as Source],
];

/** The whole account, or one client of one workspace: everything of theirs and nothing of anyone else's. */
async function* record(of: { organizationId: string } | { workspaceId: string; client: string }): AsyncGenerator<string> {
  const client = "client" in of ? of.client : null;
  const counts: Record<string, number> = {};
  const put = (object: string, row: Record<string, unknown>) => {
    counts[object] = (counts[object] ?? 0) + 1;
    return line(object, row);
  };

  const spaces = await db
    .select({ id: workspaces.id, name: workspaces.name, environment: workspaces.environment, createdAt: workspaces.createdAt })
    .from(workspaces)
    .where("client" in of ? eq(workspaces.id, of.workspaceId) : eq(workspaces.organizationId, of.organizationId))
    .orderBy(asc(workspaces.createdAt));

  for (const space of spaces) {
    if (!client) yield put("workspace", space);
    for (const [object, table] of PLAIN) {
      for await (const rows of pages(table, space.id, client)) for (const row of rows) yield put(object, row);
    }

    for await (const rows of pages(lists as unknown as Source, space.id, client)) {
      const members = groupBy(
        await db
          .select({ listId: listContacts.listId, contactId: listContacts.contactId })
          .from(listContacts)
          .where(inArray(listContacts.listId, rows.map((r) => r.id))),
        "listId",
      );
      for (const row of rows) yield put("list", { ...row, contactIds: (members.get(row.id) ?? []).map((m) => m.contactId) });
    }

    // Each email with its whole story attached, so a line stands on its own.
    for await (const rows of pages(messages as unknown as Source, space.id, client)) {
      const trail = groupBy(
        await db
          .select({
            messageId: auditEntries.messageId,
            event: auditEntries.event,
            occurred_at: auditEntries.occurredAt,
            actor: auditEntries.actor,
            provider: auditEntries.provider,
            detail: auditEntries.metadata,
          })
          .from(auditEntries)
          .where(inArray(auditEntries.messageId, rows.map((r) => r.id)))
          .orderBy(asc(auditEntries.occurredAt)),
        "messageId",
      );
      for (const row of rows) {
        // Sign-in mail has no content to leave out: the database refuses to hold it.
        yield put("message", { ...row, events: (trail.get(row.id) ?? []).map(({ messageId: _, ...e }) => e) });
      }
    }

    for await (const rows of pages(threads as unknown as Source, space.id, client)) {
      const said = groupBy(
        await db.select().from(threadMessages).where(inArray(threadMessages.threadId, rows.map((r) => r.id))).orderBy(asc(threadMessages.createdAt)),
        "threadId",
      );
      for (const row of rows) {
        yield put("conversation", {
          ...row,
          messages: (said.get(row.id) ?? []).map(({ threadId: _, ...m }) => Object.fromEntries(Object.entries(m).map(([k, v]) => [snake(k), v]))),
        });
      }
    }
  }
  yield `${JSON.stringify({ object: "end", counts, finished_at: new Date().toISOString() })}\n`;
}

/** Column names by exported object, for the test that looks for new secrets. */
export function exportedColumns(): Record<string, string[]> {
  const all: [string, PgTable][] = [...PLAIN, ["list", lists], ["message", messages], ["conversation", threads]];
  return Object.fromEntries(
    all.map(([object, table]) => [object, Object.keys(getTableColumns(table)).filter((c) => !(KEPT_BACK[object] ?? []).includes(c))]),
  );
}

function download(reply: FastifyReply, name: string, lines: AsyncGenerator<string>) {
  const day = new Date().toISOString().slice(0, 10);
  return reply
    .header("content-type", "application/x-ndjson; charset=utf-8")
    .header("content-disposition", `attachment; filename="${name}-${day}.ndjson"`)
    .header("cache-control", "no-store")
    .send(Readable.from(lines));
}

export async function accountRecordRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/account/record", async (req: FastifyRequest, reply) => {
    await requirePermission(req, "billing.manage");
    // The whole account, so never through a key or session held to one client.
    if (req.auth.subTenant) throw Errors.forbidden("This downloads the whole account. Use it without acting as a client.");
    return download(reply, "rootmail-record", record({ organizationId: req.auth.workspace.organizationId }));
  });

  // Handing a client's account back: their people, mail, events and replies in
  // one file, and nothing of the platform's or of anyone else's.
  app.get("/v1/sub-tenants/:id/record", async (req: FastifyRequest, reply) => {
    await requirePermission(req, "domains.manage");
    const { id } = req.params as { id: string };
    const [client] = await db
      .select({ id: subTenants.id, domain: subTenants.sendingDomain })
      .from(subTenants)
      .where(and(eq(subTenants.id, id), eq(subTenants.workspaceId, req.auth.workspace.id)))
      .limit(1);
    if (!client || (req.auth.subTenant && req.auth.subTenant.id !== id)) throw Errors.notFound(`Sub-tenant ${id} not found`);
    return download(reply, `rootmail-record-${client.domain.replace(/[^a-z0-9.-]/gi, "")}`, record({ workspaceId: req.auth.workspace.id, client: id }));
  });
}
