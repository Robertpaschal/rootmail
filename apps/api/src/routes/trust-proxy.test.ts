import assert from "node:assert/strict";
import { describe, it } from "node:test";
import Fastify from "fastify";
import { parseTrustProxy } from "../server";

// Fastify 5.12 trusts no proxy for a bare hop count. TRUST_PROXY=1 (the prod
// value) must still yield the client's address behind a local or private proxy,
// or every visitor shares one per-IP signup and rate-limit bucket.
async function ipSeen(trust: string, remoteAddress: string, xff?: string) {
  const app = Fastify({ trustProxy: parseTrustProxy(trust) });
  app.get("/ip", async (req) => ({ ip: req.ip }));
  const res = await app.inject({ method: "GET", url: "/ip", remoteAddress, headers: xff ? { "x-forwarded-for": xff } : {} });
  await app.close();
  return res.json().ip as string;
}

describe("TRUST_PROXY", () => {
  it("reads the client address behind a loopback or private proxy", async () => {
    assert.equal(await ipSeen("1", "127.0.0.1", "203.0.113.9"), "203.0.113.9");
    assert.equal(await ipSeen("1", "172.18.0.4", "203.0.113.9"), "203.0.113.9");
    assert.equal(await ipSeen("1", "10.0.3.7", "198.51.100.2"), "198.51.100.2");
  });

  it("ignores a forwarded header sent straight from a public address", async () => {
    assert.equal(await ipSeen("1", "198.51.100.50", "203.0.113.9"), "198.51.100.50");
  });

  it("keeps false and allowlists as they were", async () => {
    assert.equal(parseTrustProxy("false"), false);
    assert.equal(parseTrustProxy("0"), false);
    assert.equal(parseTrustProxy("true"), true);
    assert.equal(parseTrustProxy("10.0.0.0/8"), "10.0.0.0/8");
  });
});
