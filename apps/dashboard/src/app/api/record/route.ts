import { API_URL } from "@/lib/rootmail";
import { getSessionToken } from "@/lib/session";

/**
 * The account's whole record as a file, or one client's with `?client=`. Like the assistant's stream, a thin
 * pipe: the session is attached here and never reaches the browser, and the
 * history passes straight through however long it is.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  const token = await getSessionToken();
  if (!token) return Response.redirect(new URL("/login", req.url), 303);
  // Never the acting-as-client scope: what the file holds is what the link said.
  const client = new URL(req.url).searchParams.get("client");
  const path = client ? `/v1/sub-tenants/${encodeURIComponent(client)}/record` : "/v1/account/record";
  const upstream = await fetch(`${API_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: req.signal,
  }).catch(() => null);
  if (!upstream?.ok || !upstream.body) {
    const said = (await upstream?.json().catch(() => null)) as { error?: { message?: string } } | null;
    return new Response(said?.error?.message ?? "We couldn't build your file just now. Try again in a minute.", { status: upstream?.status ?? 502 });
  }
  return new Response(upstream.body, {
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "application/x-ndjson",
      "Content-Disposition": upstream.headers.get("content-disposition") ?? 'attachment; filename="rootmail-record.ndjson"',
      "Cache-Control": "no-store",
    },
  });
}
