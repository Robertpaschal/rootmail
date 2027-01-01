import { mock } from "node:test";
import { SESv2Client, SNSClient, STSClient } from "@rootmail/core/own-ses";

// A small Amazon for tests: one account that remembers its identities, tenants,
// topics and pauses, and refuses what the real one refuses. Tests then assert on
// what the account holds and sent, not on which calls were made.

type Command = { constructor: { name: string }; input: Record<string, any> };

export class AwsError extends Error {
  constructor(name: string, message: string) {
    super(message);
    this.name = name;
  }
}

export interface SentMail {
  from: string;
  to: string;
  tenant: string | null;
  configurationSet: string | null;
}

export class FakeAws {
  region = "us-east-1";
  production = true;
  identities = new Map<string, { verified: boolean }>();
  sets = new Set<string>();
  destinations = new Map<string, string>();
  topics = new Set<string>();
  subscriptions: { topicArn: string; endpoint: string }[] = [];
  tenants = new Map<string, { arn: string; resources: Set<string>; customer: string; amazon: string; cause?: string }>();
  sent: SentMail[] = [];
  calls: string[] = [];
  /** Actions this account's policy leaves out, e.g. "ses:CreateTenant". */
  denied = new Set<string>();

  constructor(readonly accountId = "111122223333") {}

  addIdentity(name: string, verified = true): this {
    this.identities.set(name, { verified });
    return this;
  }

  install(): void {
    const answer = (service: string) => {
      const account = this;
      return async function (this: unknown, command: Command) {
        // Resolving credentials is what makes a role be assumed.
        const credentials = (this as { config: { credentials: unknown } }).config.credentials;
        if (typeof credentials === "function") await credentials();
        return account.handle(service, command);
      };
    };
    mock.method(SESv2Client.prototype, "send", answer("ses") as never);
    mock.method(SNSClient.prototype, "send", answer("sns") as never);
    mock.method(STSClient.prototype, "send", answer("sts") as never);
  }

  private tenant(name: string) {
    const t = this.tenants.get(name);
    if (!t) throw new AwsError("NotFoundException", `Tenant ${name} does not exist.`);
    return t;
  }

  private byArn(arn: string) {
    const t = [...this.tenants.values()].find((x) => x.arn === arn);
    if (!t) throw new AwsError("NotFoundException", "Reputation entity does not exist.");
    return t;
  }

  /** Amazon's own team stops a tenant, or lets it go. */
  setAmazonStatus(tenantName: string, status: "DISABLED" | "ENABLED", cause?: string): void {
    Object.assign(this.tenant(tenantName), { amazon: status, cause });
  }
  /** The account's reputation policy stops a tenant. */
  setPolicyStatus(tenantName: string, status: string, cause?: string): void {
    Object.assign(this.tenant(tenantName), { customer: status, cause });
  }

  private entity(t: { arn: string; customer: string; amazon: string; cause?: string }) {
    const off = t.customer === "DISABLED" || t.amazon === "DISABLED";
    return {
      ReputationEntityReference: t.arn,
      ReputationEntityType: "RESOURCE",
      CustomerManagedStatus: { Status: t.customer, Cause: t.customer === "DISABLED" ? t.cause : undefined },
      AwsSesManagedStatus: { Status: t.amazon, Cause: t.amazon === "DISABLED" ? t.cause : undefined },
      SendingStatusAggregate: off ? "DISABLED" : "ENABLED",
    };
  }

  private arn(kind: string, name: string) {
    return `arn:aws:ses:${this.region}:${this.accountId}:${kind}/${name}`;
  }

  handle(service: string, command: Command): unknown {
    const action = command.constructor.name.replace(/Command$/, "");
    const i = command.input;
    this.calls.push(action);
    const permission = `${service}:${action}`;
    if (this.denied.has(permission)) {
      throw new AwsError("AccessDeniedException", `User: arn:aws:sts::${this.accountId}:assumed-role/x is not authorized to perform: ${permission} on resource: *`);
    }
    switch (action) {
      case "GetCallerIdentity":
        return { Account: this.accountId };
      case "GetAccount":
        return { ProductionAccessEnabled: this.production };
      case "ListEmailIdentities":
        return { EmailIdentities: [...this.identities].map(([IdentityName, v]) => ({ IdentityName, SendingEnabled: v.verified, VerificationStatus: v.verified ? "SUCCESS" : "PENDING" })) };
      case "GetEmailIdentity": {
        const id = this.identities.get(i.EmailIdentity);
        if (!id) throw new AwsError("NotFoundException", `Email identity ${i.EmailIdentity} does not exist.`);
        return { VerifiedForSendingStatus: id.verified, DkimAttributes: { Status: id.verified ? "SUCCESS" : "PENDING", Tokens: ["t1", "t2", "t3"] } };
      }
      case "CreateEmailIdentity":
        if (this.identities.has(i.EmailIdentity)) throw new AwsError("AlreadyExistsException", "exists");
        this.identities.set(i.EmailIdentity, { verified: false });
        return { VerifiedForSendingStatus: false, DkimAttributes: { Status: "NOT_STARTED", Tokens: ["t1", "t2", "t3"] } };
      case "CreateConfigurationSet":
        if (this.sets.has(i.ConfigurationSetName)) throw new AwsError("AlreadyExistsException", "exists");
        this.sets.add(i.ConfigurationSetName);
        return {};
      case "CreateConfigurationSetEventDestination":
        if (!this.sets.has(i.ConfigurationSetName)) throw new AwsError("NotFoundException", `Configuration set <${i.ConfigurationSetName}> does not exist.`);
        if (this.destinations.has(i.ConfigurationSetName)) throw new AwsError("AlreadyExistsException", "exists");
        this.destinations.set(i.ConfigurationSetName, i.EventDestination.SnsDestination.TopicArn);
        return {};
      case "CreateTopic": {
        const TopicArn = `arn:aws:sns:${this.region}:${this.accountId}:${i.Name}`;
        this.topics.add(TopicArn);
        return { TopicArn };
      }
      case "Subscribe":
        this.subscriptions.push({ topicArn: i.TopicArn, endpoint: i.Endpoint });
        return { SubscriptionArn: "pending confirmation" };
      case "CreateTenant": {
        if (this.tenants.has(i.TenantName)) throw new AwsError("AlreadyExistsException", "exists");
        const arn = `arn:aws:ses:${this.region}:${this.accountId}:tenant/${i.TenantName}/tn-${this.tenants.size + 1}`;
        this.tenants.set(i.TenantName, { arn, resources: new Set(), customer: "ENABLED", amazon: "ENABLED" });
        return { TenantName: i.TenantName, TenantArn: arn };
      }
      case "GetTenant":
        return { Tenant: { TenantName: i.TenantName, TenantArn: this.tenant(i.TenantName).arn } };
      case "CreateTenantResourceAssociation": {
        const t = this.tenant(i.TenantName);
        if (t.resources.has(i.ResourceArn)) throw new AwsError("AlreadyExistsException", "exists");
        t.resources.add(i.ResourceArn);
        return {};
      }
      case "ListReputationEntities":
        return { ReputationEntities: [...this.tenants.values()].map((t) => this.entity(t)).filter((e) => e.SendingStatusAggregate === (i.Filter?.SENDING_STATUS ?? e.SendingStatusAggregate)) };
      case "GetReputationEntity":
        return { ReputationEntity: this.entity(this.byArn(i.ReputationEntityReference)) };
      case "UpdateReputationEntityCustomerManagedStatus":
        this.byArn(i.ReputationEntityReference).customer = i.SendingStatus;
        return {};
      case "SendEmail":
        return this.send(i);
      default:
        throw new Error(`FakeAws has no ${permission}`);
    }
  }

  private send(i: Record<string, any>) {
    const from = /<([^>]+)>/.exec(i.FromEmailAddress)?.[1] ?? i.FromEmailAddress;
    const domain = from.split("@")[1];
    const identity = this.identities.get(from)?.verified ? from : this.identities.get(domain)?.verified ? domain : null;
    if (!identity) throw new AwsError("MessageRejected", `Email address is not verified. The following identities failed the check: ${from}`);
    if (i.ConfigurationSetName && !this.sets.has(i.ConfigurationSetName)) throw new AwsError("NotFoundException", `Configuration set <${i.ConfigurationSetName}> does not exist.`);
    if (i.TenantName) {
      const t = this.tenant(i.TenantName);
      for (const need of [this.arn("identity", identity), this.arn("configuration-set", i.ConfigurationSetName)]) {
        if (!t.resources.has(need)) throw new AwsError("BadRequestException", `Resource ${need} is not associated with the tenant`);
      }
      if (this.entity(t).SendingStatusAggregate === "DISABLED") throw new AwsError("SendingPausedException", `Sending is disabled for tenant ${i.TenantName}`);
    }
    this.sent.push({ from, to: i.Destination.ToAddresses[0], tenant: i.TenantName ?? null, configurationSet: i.ConfigurationSetName ?? null });
    return { MessageId: `ses-${Date.now()}-${this.sent.length}` };
  }
}
