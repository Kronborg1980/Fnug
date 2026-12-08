// Test-hjælpere: falsk KV, falsk fetch og en falsk Cloudflare-"env"
export class MemoryKV {
  constructor() { this.m = new Map(); this.writes = 0; this.reads = 0; this.readKeys = {}; this.writeKeys = {}; }
  async get(k) { this.reads++; this.readKeys[k] = (this.readKeys[k] || 0) + 1; const v = this.m.get(k); if (!v) return null; if (v.exp && v.exp < Date.now()) { this.m.delete(k); return null; } return v.val; }
  async put(k, val, opts = {}) { this.writes++; this.writeKeys[k] = (this.writeKeys[k] || 0) + 1; this.m.set(k, { val: String(val), exp: opts.expirationTtl ? Date.now() + opts.expirationTtl * 1000 : 0 }); }
  async delete(k) { this.m.delete(k); }
  async list({ prefix = "" } = {}) { return { keys: [...this.m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }; }
}

export function makeEnv(extra = {}) {
  return {
    FNUG: new MemoryKV(),
    APP_TOKEN: "test-token-123",
    TIMEZONE: "Atlantic/Faroe",
    OWNER_NAME: "Lasse",
    ALLOWED_ORIGIN: "https://kronborg1980.github.io",
    APP_URL: "https://kronborg1980.github.io/Fnug/",
    ...extra,
  };
}

// Udskift global fetch med en router: [{ match: /regex/ | fn, reply: (url, opts) => Response|obj }]
export function mockFetch(routes) {
  const calls = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (input, opts = {}) => {
    const url = typeof input === "string" ? input : input.url;
    calls.push({ url, opts });
    for (const r of routes) {
      const hit = typeof r.match === "function" ? r.match(url, opts) : r.match.test(url);
      if (hit) {
        const out = await r.reply(url, opts);
        return out instanceof Response ? out : new Response(JSON.stringify(out), { status: 200, headers: { "content-type": "application/json" } });
      }
    }
    return new Response(JSON.stringify({ error: "ikke mocket: " + url }), { status: 599 });
  };
  return { calls, restore: () => { globalThis.fetch = orig; } };
}

export function req(path, { token = "test-token-123", body, method, ip = "1.2.3.4", headers = {} } = {}) {
  const h = { "CF-Connecting-IP": ip, ...headers };
  if (token) h.Authorization = "Bearer " + token;
  if (body !== undefined) h["Content-Type"] = "application/json";
  return new Request("https://fnug.test" + path, { method: method || (body !== undefined ? "POST" : "GET"), headers: h, body: body !== undefined ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined });
}
