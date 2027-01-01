import { eq, sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import { Errors } from "@rootmail/core";
import { db } from "@rootmail/db";

// Every list endpoint pages the same way: newest first, `?limit=` and `?cursor=`
// in, `next_cursor` and `has_more` out.

export const pageFields = {
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().min(1).max(400).optional(),
};
export const pageQuery = z.object(pageFields);

/** The columns a list is ordered by: a time, then the row's id to break ties. */
export interface PageOrder {
  at: PgColumn;
  id: PgColumn;
}

/** `created_at` holds microseconds and a JS Date only milliseconds, so the time travels as text. */
const exact = (at: PgColumn) => sql<string>`to_char(${at} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

const badCursor = () => Errors.badRequest("That cursor isn't valid. Pass next_cursor exactly as the last page gave it, or leave it out to start again.");

/** A cursor that only its own list can read. */
export const encodeCursor = (...parts: string[]) => Buffer.from(JSON.stringify(parts)).toString("base64url");
export function decodeCursor(cursor: string, length: number): string[] {
  try {
    const parts: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString());
    if (Array.isArray(parts) && parts.length === length && parts.every((p) => typeof p === "string")) return parts;
  } catch {
    /* refused below */
  }
  throw badCursor();
}

/**
 * Run one page. `run` gets what to add to its own query: the condition (undefined
 * on the first page), the order and a limit one past the page, which is how we
 * know whether there is another. Rows added since the first page are newer, so
 * they never shift or repeat what is still to come.
 */
export async function pageOf<T>(
  q: { limit: number; cursor?: string },
  by: PageOrder,
  run: (page: { after: SQL | undefined; order: [SQL, SQL]; take: number }) => Promise<T[]>,
  idOf: (row: T) => string = (row) => (row as { id: string }).id,
): Promise<{ rows: T[]; next_cursor: string | null; has_more: boolean }> {
  let after: SQL | undefined;
  if (q.cursor) {
    const [at, id] = decodeCursor(q.cursor, 2) as [string, string];
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(at)) throw badCursor();
    after = sql`(${by.at}, ${by.id}) < (${at}::timestamptz, ${id})`;
  }
  const rows = await run({ after, order: [sql`${by.at} desc`, sql`${by.id} desc`], take: q.limit + 1 });
  if (rows.length <= q.limit) return { rows, next_cursor: null, has_more: false };
  const page = rows.slice(0, q.limit);
  const last = idOf(page[page.length - 1]!);
  const [mark] = await db.select({ at: exact(by.at) }).from(by.id.table).where(eq(by.id, last)).limit(1);
  return { rows: page, next_cursor: mark ? encodeCursor(mark.at, last) : null, has_more: mark !== undefined };
}
