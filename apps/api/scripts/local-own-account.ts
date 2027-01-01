import "../src/db-pool";
import { mock } from "node:test";
import { createServer } from "node:http";
import { Worker } from "bullmq";
import { BULL_PREFIX, createRedis, env, PROVIDER_CHANGED_CHANNEL, SEND_QUEUE, type SendJobData } from "@rootmail/core";
import { awsAssume } from "@rootmail/core/aws-assume";
import { FakeAws } from "../src/test-support/fake-aws";
import { processOwnAccountSweep } from "../../worker/src/own-accounts";
import { processSend } from "../../worker/src/pipeline";
import { forgetOrgProvider } from "../../worker/src/providers/for-org";

// The API and worker with a stand-in Amazon, to look at own-account sending in
// the dashboard without an AWS account. Any role ARN connects. A domain is
// accepted on the second check. Mail to bounce@… bounces, complain@… complains.
//
//   pnpm --filter @rootmail/api exec tsx scripts/local-own-account.ts
//
// POST localhost:4010/<policy|amazon>/<tenant name> stops a client at Amazon,
// DELETE lets it go. POST /deny/<ses:Action> and /sandbox change the account.

async function main() {
  Object.assign(env, {
    BYO_PROVIDER_ENABLED: "true", BYO_OPEN: "true",
    PROVIDER_CREDENTIALS_KEY: env.PROVIDER_CREDENTIALS_KEY ?? "local-provider-credentials-key-0123456789",
    BYO_ASSUMER_ROLE_ARN: env.BYO_ASSUMER_ROLE_ARN ?? "arn:aws:iam::130299713609:role/rootmail-byo-assumer",
    BYO_WEBHOOK_BASE_URL: `http://127.0.0.1:${env.API_PORT}`,
  });
  const aws = new FakeAws().addIdentity("yourplatform.com");
  aws.install();
  mock.method(awsAssume, "assumeTenantRole", async () => ({ accessKeyId: "ASIA", secretAccessKey: "s", sessionToken: "t", expiration: new Date(Date.now() + 900_000) }));
  aws.post = (url, message) => fetch(url, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify(message) }).catch(() => undefined);
  const handle = aws.handle.bind(aws);
  const asked = new Map<string, number>();
  aws.handle = (service, command) => {
    const domain = command.input?.EmailIdentity;
    if (command.constructor.name === "GetEmailIdentityCommand" && aws.identities.has(domain)) {
      asked.set(domain, (asked.get(domain) ?? 0) + 1);
      if (asked.get(domain)! > 1) aws.addIdentity(domain);
    }
    return handle(service, command);
  };
  await import("../src/index");
  // The worker's sending and its sweep, in this process so both see the same Amazon.
  new Worker<SendJobData>(SEND_QUEUE, (job) => processSend(job.data), { connection: createRedis() as never, prefix: BULL_PREFIX });
  const changes = createRedis();
  await changes.subscribe(PROVIDER_CHANGED_CHANNEL);
  changes.on("message", (_c: string, org: string) => forgetOrgProvider(org));
  setInterval(() => void processOwnAccountSweep(), 5_000);

  createServer((req, res) => {
    const [, what = "", name = ""] = decodeURIComponent(req.url ?? "").split("/");
    const off = req.method === "POST";
    try {
      if (what === "policy") aws.setPolicyStatus(name, off ? "DISABLED" : "REINSTATED", "Bounce rate above 10% over the last day.");
      else if (what === "amazon") aws.setAmazonStatus(name, off ? "DISABLED" : "ENABLED", "Unusual sending pattern, under review.");
      else if (what === "deny") off ? aws.denied.add(name) : aws.denied.delete(name);
      else if (what === "sandbox") aws.production = !off;
      res.end(JSON.stringify({ tenants: [...aws.tenants.keys()], denied: [...aws.denied], production: aws.production }) + "\n");
    } catch (e) {
      res.statusCode = 400;
      res.end(String(e));
    }
  }).listen(4010, "127.0.0.1");
}
void main();
