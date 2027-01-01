import { keepWebhookBody, newId, postWebhook } from "@rootmail/core";
import { db } from "./client";
import { webhookDeliveries, type WebhookDelivery, type WebhookEndpoint } from "./schema";

/** Send one event to one endpoint and write it in the delivery log. The worker, a replay and a test all come through here. */
export async function deliverWebhook(endpoint: Pick<WebhookEndpoint, "id" | "url" | "secret">, event: string, body: string, attempt = 1): Promise<WebhookDelivery> {
  const answer = await postWebhook(endpoint, event, body);
  const [row] = await db
    .insert(webhookDeliveries)
    .values({
      id: newId("webhookDelivery"),
      endpointId: endpoint.id,
      event,
      status: answer.error === null ? "success" : "failed",
      attempt,
      responseStatus: answer.responseStatus,
      error: answer.error,
    })
    .returning();
  await keepWebhookBody(row!.id, body);
  return row!;
}
