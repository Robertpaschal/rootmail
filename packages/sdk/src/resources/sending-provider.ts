import type { RootMail } from "../client";
import type { SendingProviderInfo } from "../types";

/** Connecting your own Amazon SES, Mailgun or mail server. */
export type ConnectProvider =
  /** An IAM role in your AWS account. `get()` returns the command that makes it. */
  | { provider: "ses_role"; role_arn: string; region?: string; sns_topic_arn?: string; configuration_set?: string }
  | { provider: "ses"; access_key_id: string; secret_access_key: string; region?: string; sns_topic_arn?: string; configuration_set?: string }
  | { provider: "mailgun"; api_key: string; domain: string; region?: "us" | "eu"; webhook_signing_key?: string }
  | { provider: "smtp"; host: string; port: number; username: string; password: string; sending_domains: string[] };

export class SendingProvider {
  constructor(private readonly client: RootMail) {}

  /** What's connected, if anything. Never returns the credentials themselves. */
  get(): Promise<SendingProviderInfo> {
    return this.client.request({ method: "GET", path: "/v1/sending-provider" });
  }

  /**
   * Connect an account. Mail then sends on YOUR credentials and reputation.
   *
   * The credentials are checked against the provider before they are stored, so
   * a rejection here is a real answer. An Amazon account starts sending once it
   * confirms that bounces reach us, usually within a minute (`status` is
   * "awaiting_feedback" until then).
   */
  connect(body: ConnectProvider): Promise<SendingProviderInfo> {
    return this.client.request({ method: "POST", path: "/v1/sending-provider", body });
  }

  /** Look at the account again, after adding a permission or a domain over there. */
  check(): Promise<SendingProviderInfo> {
    return this.client.request({ method: "POST", path: "/v1/sending-provider/check" });
  }

  /** Disconnect. Sending returns to rootmail's own account. */
  disconnect(): Promise<{ disconnected: boolean; note: string }> {
    return this.client.request({ method: "DELETE", path: "/v1/sending-provider" });
  }
}
