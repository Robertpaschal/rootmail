import type { RootMail } from "../client";
import type {
  CreatedWebhookEndpoint,
  CreateWebhookParams,
  ListResponse,
  PageParams,
  UpdateWebhookParams,
  WebhookDelivery,
  WebhookEndpoint,
} from "../types";

export class Webhooks {
  constructor(private readonly client: RootMail) {}

  list(params: PageParams = {}): Promise<ListResponse<WebhookEndpoint>> {
    return this.client.request({ method: "GET", path: "/v1/webhook-endpoints", query: { ...params } });
  }

  get(id: string): Promise<WebhookEndpoint> {
    return this.client.request({ method: "GET", path: `/v1/webhook-endpoints/${id}` });
  }

  /** Create an endpoint. The signing `secret` is returned only here. */
  create(params: CreateWebhookParams): Promise<CreatedWebhookEndpoint> {
    return this.client.request({ method: "POST", path: "/v1/webhook-endpoints", body: params });
  }

  update(id: string, params: UpdateWebhookParams): Promise<WebhookEndpoint> {
    return this.client.request({ method: "PATCH", path: `/v1/webhook-endpoints/${id}`, body: params });
  }

  delete(id: string): Promise<{ deleted: boolean }> {
    return this.client.request({ method: "DELETE", path: `/v1/webhook-endpoints/${id}` });
  }

  /** The delivery log, with what was sent and what your server answered. */
  deliveries(id: string, params: PageParams = {}): Promise<ListResponse<WebhookDelivery>> {
    return this.client.request({ method: "GET", path: `/v1/webhook-endpoints/${id}/deliveries`, query: { ...params } });
  }

  /** Send one signed `webhook.test` event now, and get back what your server answered. */
  test(id: string): Promise<WebhookDelivery> {
    return this.client.request({ method: "POST", path: `/v1/webhook-endpoints/${id}/test` });
  }

  /** Send a past delivery again, with the same event id. Works for 7 days. */
  replay(id: string, deliveryId: string): Promise<WebhookDelivery> {
    return this.client.request({ method: "POST", path: `/v1/webhook-endpoints/${id}/deliveries/${deliveryId}/replay` });
  }
}
