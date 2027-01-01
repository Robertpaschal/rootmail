import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import sensible from "@fastify/sensible";
import Fastify, { type FastifyInstance } from "fastify";
import { API_REQUESTS_PER_MINUTE, assertProofSigningKey, closeAuthContentVault, createRedis, DASHBOARD_REQUESTS_PER_MINUTE, env } from "@rootmail/core";
import { authMessageRoutes } from "./routes/auth-messages";
import "./context";
import { registerAuth } from "./plugins/auth";
import { registerErrorHandler } from "./plugins/errors";
import { apiKeyRoutes } from "./routes/apikeys";
import { assetRoutes } from "./routes/assets";
import { assistantRoutes } from "./routes/assistant";
import { authRoutes } from "./routes/auth";
import { billingRoutes } from "./routes/billing";
import { analyticsRoutes } from "./routes/analytics";
import { announcementRoutes } from "./routes/announcements";
import { liveImageRoutes } from "./routes/live";
import { viewInBrowserRoutes } from "./routes/view";
import { campaignRoutes } from "./routes/campaigns";
import { cmsRoutes } from "./routes/cms";
import { contactRoutes } from "./routes/contacts";
import { supportRoutes } from "./routes/support";
import { testRecipientRoutes } from "./routes/test-recipients";
import { deliverabilityRoutes } from "./routes/deliverability";
import { exportRoutes } from "./routes/exports";
import { importRoutes } from "./routes/imports";
import { listRoutes } from "./routes/lists";
import { healthRoutes } from "./routes/health";
import { leadRoutes } from "./routes/leads";
import { memberRoutes } from "./routes/members";
import { messageRoutes } from "./routes/messages";
import { adminRoutes } from "./routes/admin";
import { accountRecordRoutes } from "./routes/account-record";
import { organizationRoutes } from "./routes/organization";
import { proofRoutes } from "./routes/proof";
import { privacyRoutes } from "./routes/privacy";
import { verifiedRecipientRoutes } from "./routes/verified-recipients";
import { sendingProviderRoutes } from "./routes/sending-providers";
import { mailgunWebhookRoutes } from "./routes/webhooks-mailgun";
import { byoWebhookRoutes } from "./routes/webhooks-byo";
import { retentionRoutes } from "./routes/retention";
import { roleRoutes } from "./routes/roles";
import { samlRoutes } from "./routes/saml";
import { scimRoutes } from "./routes/scim";
import { senderRoutes } from "./routes/senders";
import { sequenceRoutes } from "./routes/sequences";
import { betaWaitlistRoutes } from "./routes/beta-waitlist";
import { subscribeRoutes } from "./routes/subscribe";
import { subTenantRoutes } from "./routes/subtenants";
import { templateRoutes } from "./routes/templates";
import { templateAiRoutes } from "./routes/templates-ai";
import { threadRoutes } from "./routes/threads";
import { webhookRoutes } from "./routes/webhooks";
import { sesWebhookRoutes } from "./routes/webhooks-ses";
import { billingWebhookRoutes } from "./routes/webhooks-billing";
import { workspaceRoutes } from "./routes/workspaces";

/** Fastify's trustProxy: a boolean, an IP/CIDR allowlist, or (here only) a hop count, translated below. */
export function parseTrustProxy(v: string): boolean | string {
  if (v === "true") return true;
  if (v === "false") return false;
  const n = Number(v);
  if (Number.isInteger(n) && n >= 0) {
    // Fastify 5.12 stopped honouring a bare hop count: a number now trusts NO
    // proxy (it cannot tell a real proxy from a client claiming hops). Left as
    // a number, every request behind nginx/ALB would carry the proxy's address,
    // so all visitors would share one per-IP signup and rate-limit bucket.
    // A hop count here always meant "the load balancer or reverse proxy in
    // front of us", which sits on loopback or a private network, so trust
    // exactly those ranges. A public client still cannot spoof X-Forwarded-For.
    return n === 0 ? false : "loopback,linklocal,uniquelocal";
  }
  return v; // comma-separated IP/CIDR allowlist, passed through to Fastify
}

export async function buildServer(): Promise<FastifyInstance> {
  // Fail closed before anything listens: in production a missing, malformed,
  // non-Ed25519 or committed-dev proof key throws here (packages/core/src/proof.ts).
  const proofKey = assertProofSigningKey();

  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
      // Defensive: bodies are not logged by default, but a provider credential
      // must never reach a log even if someone adds body logging later.
      redact: {
        paths: [
          "req.body", "body", // auth codes must never enter request-body logs
          "req.body.secret_access_key",
          "req.body.api_key",
          "req.body.webhook_signing_key",
          "body.secret_access_key",
          "body.api_key",
          "body.webhook_signing_key",
        ],
        censor: "[redacted]",
      },
    },
    // Bounded by default (trust one proxy hop) so a spoofed X-Forwarded-For can't
    // be used to evade per-IP rate limits; override via TRUST_PROXY per topology.
    trustProxy: parseTrustProxy(env.TRUST_PROXY),
    bodyLimit: 5 * 1024 * 1024,
  });
  // Public fingerprint only — lets a key rotation be confirmed from the logs.
  app.log.info({ proof_key_fingerprint: proofKey.fingerprint.slice(0, 16), dev_key: proofKey.dev }, "proof signing key loaded");

  await app.register(sensible);

  // Held so it can be CLOSED with the server. @fastify/rate-limit does not own
  // the client it is handed, so without this the connection outlives the app and
  // the process never exits — which is how a hung test suite happens rather than
  // a failing one.
  const rateLimitRedis = createRedis();
  app.addHook("onClose", async () => {
    await closeAuthContentVault();
    await rateLimitRedis.quit().catch(() => undefined);
  });

  await app.register(rateLimit, {
    max: (req) => (/^bearer rms_/i.test(req.headers.authorization ?? "") ? DASHBOARD_REQUESTS_PER_MINUTE : API_REQUESTS_PER_MINUTE),
    timeWindow: "1 minute",
    // SHARED store, not per-process. The default in-memory store meant the real
    // ceiling was replicas × this, and it reset on every deploy — so the number
    // in the config was never the number in force.
    redis: rateLimitRedis,
    // Deliberately still keyed on the credential, NOT the resolved account:
    // this is an `onRequest` hook registered before `registerAuth`, so `req.auth`
    // does not exist yet, and moving auth earlier would mean a bad token is
    // rejected before it is ever rate-limited — losing the brute-force brake to
    // gain a bucket. This limiter stays a coarse per-credential/per-IP guard.
    //
    // The abuse it therefore cannot stop — one account minting many keys to
    // multiply its own send ceiling — is handled where the account IS known, by
    // the per-organization send-rate limit in routes/messages.ts.
    keyGenerator: (req) => req.headers.authorization ?? req.ip,
    allowList: (req) => req.url === "/" || req.url.startsWith("/health"),
  });
  await app.register(multipart, {
    limits: { fileSize: env.UPLOAD_MAX_BYTES, files: 1 },
  });

  registerErrorHandler(app);
  registerAuth(app);

  await app.register(healthRoutes);
  await app.register(authRoutes);
  await app.register(samlRoutes);
  await app.register(scimRoutes);
  await app.register(senderRoutes);
  await app.register(messageRoutes);
  await app.register(authMessageRoutes);
  await app.register(subTenantRoutes);
  await app.register(contactRoutes);
  await app.register(subscribeRoutes);
  await app.register(betaWaitlistRoutes);
  await app.register(apiKeyRoutes);
  await app.register(templateRoutes);
  await app.register(templateAiRoutes);
  await app.register(sequenceRoutes);
  await app.register(listRoutes);
  await app.register(campaignRoutes);
  await app.register(deliverabilityRoutes);
  await app.register(analyticsRoutes);
  await app.register(announcementRoutes);
  await app.register(liveImageRoutes);
  await app.register(viewInBrowserRoutes);
  await app.register(cmsRoutes);
  await app.register(supportRoutes);
  await app.register(testRecipientRoutes);
  await app.register(exportRoutes);
  await app.register(importRoutes);
  await app.register(threadRoutes);
  await app.register(billingRoutes);
  await app.register(organizationRoutes);
  await app.register(accountRecordRoutes);
  await app.register(workspaceRoutes);
  await app.register(memberRoutes);
  await app.register(roleRoutes);
  await app.register(webhookRoutes);
  await app.register(billingWebhookRoutes);
  await app.register(sesWebhookRoutes);
  await app.register(assetRoutes);
  await app.register(proofRoutes);
  await app.register(retentionRoutes);
  await app.register(privacyRoutes);
  await app.register(verifiedRecipientRoutes);
  await app.register(mailgunWebhookRoutes);
  await app.register(byoWebhookRoutes);
  await app.register(sendingProviderRoutes);
  await app.register(assistantRoutes);
  await app.register(leadRoutes);
  await app.register(adminRoutes);

  return app;
}
