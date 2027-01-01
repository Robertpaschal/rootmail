import { GetTenantCommand } from "@aws-sdk/client-sesv2";
import { awsAssume } from "@rootmail/core/aws-assume";
import {
  awsAccountId,
  ensureOwnEvents,
  listOwnIdentities,
  listPausedTenants,
  missingPermission,
  ownSesClient,
  ownSnsClient,
  type SNSClient,
  subscribeOwnEvents,
} from "@rootmail/core/own-ses";
import type { OwnAccount } from "@rootmail/db/own-account";
import { checkSesAccount } from "./provider-check";

// The AWS calls a connection makes before it is saved, and when someone asks us
// to look again. Nothing here sends mail. One object, so tests can stand in for
// Amazon with mock.method.

type SessionInput = { orgId: string; region: string } & (
  | { roleArn: string; externalId: string }
  | { accessKeyId: string; secretAccessKey: string }
);

export interface AccountLook {
  ok: true;
  identities: string[];
  sandbox: boolean;
  /** Permissions Amazon refused just now. Empty: clients can be kept apart. */
  missing: string[];
  configurationSet: string | null;
}

export const ownAws = {
  open(input: SessionInput) {
    const credentials =
      "roleArn" in input
        ? () => awsAssume.assumeTenantRole({ orgId: input.orgId, roleArn: input.roleArn, externalId: input.externalId })
        : { accessKeyId: input.accessKeyId, secretAccessKey: input.secretAccessKey };
    return {
      accountId: () => awsAccountId(input.region, credentials),
      ensureEvents: (at: Parameters<typeof ensureOwnEvents>[2]) =>
        ensureOwnEvents(ownSesClient(input.region, credentials), ownSnsClient(input.region, credentials), at),
    };
  },

  subscribe(sns: SNSClient, topicArn: string, url: string): Promise<void> {
    return subscribeOwnEvents(sns, topicArn, url);
  },

  /** Read the account again and name every permission that is still missing. */
  async look(account: Extract<OwnAccount, { kind: "ses" }>): Promise<AccountLook | { ok: false; reason: string }> {
    const check = await checkSesAccount(account.ses, true);
    if (!check.ok) return check;
    const missing = new Set<string>();
    const attempt = async <T>(fallback: string, run: () => Promise<T>): Promise<T | null> => {
      try {
        return await run();
      } catch (e) {
        const permission = missingPermission(e, fallback);
        if (permission) missing.add(permission);
        return null;
      }
    };
    let identities: string[];
    try {
      identities = await listOwnIdentities(account.ses);
    } catch (e) {
      return { ok: false, reason: missingPermission(e, "ses:ListEmailIdentities") ? "it doesn't allow ses:ListEmailIdentities." : (e as Error).message };
    }
    await attempt("ses:ListReputationEntities", () => listPausedTenants(account.ses));
    // A tenant that can't exist: "not found" proves we may ask, "denied" that we may not.
    await attempt("ses:GetTenant", () => account.ses.send(new GetTenantCommand({ TenantName: "rootmail-permission-check" })));
    const events = await attempt("ses:CreateConfigurationSet", () =>
      ensureOwnEvents(account.ses, account.sns, {
        region: account.region,
        accountId: account.accountId,
        configurationSet: account.conn.configurationSet,
        topicArn: account.conn.snsTopicArn,
      }),
    );
    return { ok: true, identities, sandbox: check.sandbox === true, missing: [...missing], configurationSet: events?.configurationSet ?? null };
  },
};
