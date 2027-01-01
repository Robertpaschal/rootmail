import { newId } from "./ids";
import { webhookSignature } from "./crypto";
import { getRedis } from "./redis";
import { assertPublicUrl } from "./ssrf";

/** The exact bytes every receiver gets. `id` is the event's own: a retry or a replay repeats it. */
export function webhookBody(event: string, data: Record<string, unknown>, id = newId("event"), occurredAt = new Date().toISOString()): string {
  return JSON.stringify({ id, event, occurred_at: occurredAt, data });
}

export interface WebhookAnswer {
  responseStatus: number | null;
  /** Null when the receiver answered 2xx. */
  error: string | null;
}

/** fetch says only "fetch failed"; what went wrong is in its cause. */
function whyUnreachable(e: unknown): string {
  if (!(e instanceof Error)) return "network error";
  if (e.name === "TimeoutError") return "timeout";
  const cause = e.cause as { message?: string; code?: string } | undefined;
  return cause?.message || cause?.code || e.message;
}

/** POST one signed event to one endpoint, once. Never throws. */
export async function postWebhook(endpoint: { url: string; secret: string }, event: string, body: string): Promise<WebhookAnswer> {
  // Checked again at delivery time (defends against DNS rebinding / a host that
  // now points somewhere internal).
  try {
    await assertPublicUrl(endpoint.url);
  } catch (e) {
    return { responseStatus: null, error: e instanceof Error ? e.message : "blocked URL" };
  }
  try {
    const res = await fetch(endpoint.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "rootmail-webhooks/1",
        "Rootmail-Event": event,
        "Rootmail-Signature": webhookSignature(body, endpoint.secret, Math.floor(Date.now() / 1000)),
      },
      body,
      redirect: "error", // never follow redirects — a 30x to an internal host is an SSRF vector
      signal: AbortSignal.timeout(10_000),
    });
    void res.body?.cancel().catch(() => undefined);
    return { responseStatus: res.status, error: res.ok ? null : `HTTP ${res.status}` };
  } catch (e) {
    return { responseStatus: null, error: whyUnreachable(e) };
  }
}

/** How long a delivery can be looked at and sent again. */
export const WEBHOOK_REPLAY_DAYS = 7;
const bodyKey = (deliveryId: string) => `webhook:body:${deliveryId}`;

/** Keep what was sent, so it can be read and replayed. Losing one costs a replay, never a delivery. */
export async function keepWebhookBody(deliveryId: string, body: string): Promise<void> {
  await getRedis().set(bodyKey(deliveryId), body, "EX", WEBHOOK_REPLAY_DAYS * 86_400).catch(() => undefined);
}

/** What each delivery sent, in order. Null for one that is older than we keep. */
export async function webhookBodies(deliveryIds: string[]): Promise<(string | null)[]> {
  if (deliveryIds.length === 0) return [];
  return getRedis().mget(deliveryIds.map(bodyKey));
}
