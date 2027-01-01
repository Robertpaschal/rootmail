import { mock } from "node:test";

// A small Mailgun for tests: domains, their webhooks and the mail it took. It
// answers what the real one answers, so tests assert on what the account holds.

export class FakeMailgun {
  domains = new Map<string, { active: boolean }>();
  /** Per domain, per event: who it tells. */
  hooks = new Map<string, Record<string, string[]>>();
  sent: { domain: string; from: string; to: string; tracking: string | null; id: string }[] = [];
  /** A key that may only send can't read or change settings. */
  sendOnly = false;
  readonly signingKey = "mg-signing-key-of-the-account";

  addDomain(name: string, active = true): this {
    this.domains.set(name, { active });
    return this;
  }

  install(): void {
    mock.method(globalThis, "fetch", async (input: string | URL, init: RequestInit = {}) => this.answer(new URL(String(input)), init));
  }

  private async answer(url: URL, init: RequestInit): Promise<Response> {
    if (!/^api\.(eu\.)?mailgun\.net$/.test(url.hostname)) throw new Error(`unexpected fetch ${url}`);
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    const method = init.method ?? "GET";
    const form = init.body instanceof FormData ? init.body : null;
    const [, version, kind, rest] = /^\/(v\d)\/([^/]+)(?:\/(.+))?$/.exec(url.pathname) ?? [];
    if (rest === "messages") {
      const domain = decodeURIComponent(kind!);
      if (!this.domains.get(domain)?.active) return json({ message: `Domain not found: ${domain}` }, 404);
      const id = `<mg-${this.sent.length + 1}-${Date.now()}@${domain}>`;
      this.sent.push({ domain, from: String(form!.get("from")), to: String(form!.get("to")), tracking: form!.get("o:tracking") as string | null, id });
      return json({ id, message: "Queued. Thank you." });
    }
    if (version === "v5") return this.sendOnly ? json({ message: "Forbidden" }, 401) : json({ http_signing_key: this.signingKey });
    const [name, what, event] = (rest ?? "").split("/").map(decodeURIComponent);
    if (what === "webhooks") {
      if (this.sendOnly) return json({ message: "Forbidden" }, 401);
      const hooks = this.hooks.get(name!) ?? {};
      this.hooks.set(name!, hooks);
      if (method === "GET") return json({ webhooks: Object.fromEntries(Object.entries(hooks).map(([k, urls]) => [k, { urls }])) });
      const urls = form!.getAll("url").map(String);
      if (method === "POST") {
        const id = String(form!.get("id"));
        if (hooks[id]) return json({ message: "Webhook already exists" }, 400);
        hooks[id] = urls;
      } else hooks[event!] = urls;
      return json({ message: "ok" });
    }
    const at = name ? this.domains.get(name) : undefined;
    if (method === "POST" && !name) {
      const added = new URLSearchParams(String(init.body)).get("name")!;
      this.addDomain(added, false);
      return json(this.describe(added));
    }
    return at ? json(this.describe(name!)) : json({ message: "Domain not found" }, 404);
  }

  private describe(name: string) {
    return {
      domain: { name, state: this.domains.get(name)!.active ? "active" : "unverified" },
      sending_dns_records: [
        { record_type: "TXT", name, value: "v=spf1 include:mailgun.org ~all" },
        { record_type: "TXT", name: `k1._domainkey.${name}`, value: "k=rsa; p=MIG" },
      ],
    };
  }
}
