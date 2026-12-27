// Fnug – kerne: sikkerhed, fejllog, overvågning og handlingslog.
// Rene funktioner, så de kan testes uden Cloudflare (se tests/).

/* ================= Sikkerhed ================= */

// Sammenlign hemmeligheder i konstant tid (lækker ikke længden af det rigtige prefix via timing)
export function safeEqual(a, b) {
  a = String(a ?? "");
  b = String(b ?? "");
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

// Brute-force-værn: maks. N forkerte app-koder pr. IP pr. 15 min
export const AUTH_MAX_FAILS = 10;
// Tælleren ligger i Cloudflares cache (ikke KV), så forkerte forsøg ikke bruger af KV-grænsen
const failKey = (ip) => "https://fnug.internal/authfail2/" + encodeURIComponent(ip);
async function failGet(env, ip) {
  const c = globalThis.caches && caches.default;
  if (c) { const r = await c.match(failKey(ip)); return r ? Number(await r.text()) || 0 : 0; }
  return Number(await env.FNUG.get("authfail:" + ip)) || 0;
}
async function failSet(env, ip, n) {
  const c = globalThis.caches && caches.default;
  if (c) return c.put(failKey(ip), new Response(String(n), { headers: { "cache-control": "max-age=900" } }));
  return env.FNUG.put("authfail:" + ip, String(n), { expirationTtl: 900 });
}
export async function authBlocked(env, ip) {
  return (await failGet(env, ip)) >= AUTH_MAX_FAILS;
}
export async function authFailed(env, ip) {
  const n = (await failGet(env, ip)) + 1;
  await failSet(env, ip, n);
  if (n === AUTH_MAX_FAILS) await logError(env, "auth", `For mange forkerte app-koder fra ${ip} – blokeret i 15 min`);
  return n;
}

export async function checkAuth(req, env) {
  const ip = req.headers.get("CF-Connecting-IP") || "ukendt";
  if (!env.APP_TOKEN) return { ok: false, status: 500, error: "APP_TOKEN mangler i workeren" };
  if (await authBlocked(env, ip)) return { ok: false, status: 429, error: "For mange forsøg – vent 15 minutter" };
  const got = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!safeEqual(got, env.APP_TOKEN)) {
    // Kald helt uden kode (fx en frisk installeret app, der ikke har fået koden endnu) er ikke gætteforsøg
    if (got) await authFailed(env, ip);
    return { ok: false, status: 401, error: "Forkert app-kode" };
  }
  return { ok: true };
}

/* ---- Kryptering af login-tokens i KV (AES-GCM). Aktiv når secret TOKEN_KEY findes ---- */
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const keyCache = new Map();
async function tokenKey(env) {
  if (!env.TOKEN_KEY) return null;
  if (keyCache.has(env.TOKEN_KEY)) return keyCache.get(env.TOKEN_KEY);
  const raw = await crypto.subtle.digest("SHA-256", enc.encode("fnug-token-v1:" + env.TOKEN_KEY));
  const k = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  keyCache.set(env.TOKEN_KEY, k);
  return k;
}
export async function seal(env, plain) {
  const k = await tokenKey(env);
  if (!k || plain == null) return plain;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, enc.encode(String(plain))));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return "enc1:" + b64(out);
}
export async function unseal(env, stored) {
  if (stored == null || !String(stored).startsWith("enc1:")) return stored; // gammel, ukrypteret værdi
  const k = await tokenKey(env);
  if (!k) throw new Error("Login-data er krypteret, men TOKEN_KEY mangler i workeren");
  const all = unb64(String(stored).slice(5));
  try {
    return dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, k, all.slice(12)));
  } catch {
    throw new Error("Kunne ikke låse login-data op (er TOKEN_KEY ændret?) – forbind kontoen igen");
  }
}
export const isSealed = (s) => typeof s === "string" && s.startsWith("enc1:");

// Begræns størrelsen på det, appen sender (beskytter CPU-tid og AI-kvote)
export const MAX_BODY = 256 * 1024;
export async function readBody(req) {
  if (req.method !== "POST") return {};
  const len = Number(req.headers.get("Content-Length") || 0);
  if (len > MAX_BODY) throw httpError(413, "Beskeden er for stor");
  const txt = await req.text();
  if (txt.length > MAX_BODY) throw httpError(413, "Beskeden er for stor");
  if (!txt) return {};
  try {
    const v = JSON.parse(txt);
    return v && typeof v === "object" ? v : {};
  } catch {
    throw httpError(400, "Ugyldig JSON");
  }
}
export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

// 🔐 Personlige data krypteres automatisk i KV (hukommelse, mails, sundhed, placering, lister).
// Gamle ukrypterede værdier læses stadig – de krypteres næste gang de gemmes.
export const SEALED_PREFIXES = ["memory", "inbox", "health:", "loc:last", "home:loc", "reminders", "shop:list", "week:log", "cam:", "browse:", "bills", "passes", "tuya:", "ewe:", "wiz:"];
const sealedKey = (k) => SEALED_PREFIXES.some((p) => k === p || (p.endsWith(":") && k.startsWith(p)));
export function sealedKV(kv, env) {
  if (!kv || !env.TOKEN_KEY || kv.__sealed) return kv;
  return {
    __sealed: true,
    async get(key, opt) {
      const v = await kv.get(key, opt);
      if (v == null || !sealedKey(key) || typeof v !== "string") return v;
      try { return await unseal(env, v); } catch { return null; }
    },
    async put(key, value, opt) { return kv.put(key, sealedKey(key) && typeof value === "string" ? await seal(env, value) : value, opt); },
    delete: (key) => kv.delete(key),
    list: (o) => kv.list(o),
  };
}

export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Strict-Transport-Security": "max-age=31536000",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
};

/* ================= Fejllog og overvågning ================= */

const LOG_MAX = 60;
// Gem en fejl (de seneste 60). Tæller også fejl pr. område, så vi kan se om noget er gået i stykker.
export async function logError(env, area, err, extra) {
  const msg = String((err && err.message) || err || "ukendt fejl").slice(0, 300);
  try {
    console.error(`[fnug:${area}]`, msg, extra || "");
    const list = JSON.parse((await env.FNUG.get("log:errors")) || "[]");
    const last = list[0];
    // Spar KV: samme fejl igen inden for 1 time skrives IKKE igen (gratis grænse: 1.000 skrivninger/døgn)
    const same = list.find((e) => e.area === area && e.msg === msg);
    if (!same || Date.now() - same.at >= 3600e3) {
      list.unshift({ at: Date.now(), area, msg, n: 1 });
      await env.FNUG.put("log:errors", JSON.stringify(list.slice(0, LOG_MAX)));
    }
    await markHealth(env, area, false, msg);
  } catch (e) {
    console.error("[fnug:log] kunne ikke gemme fejl", e && e.message);
  }
}

// Status pr. integration: sidste ok, sidste fejl, antal fejl i træk
export async function markHealth(env, area, ok, msg) {
  try {
    const all = JSON.parse((await env.FNUG.get("log:health")) || "{}");
    const h = all[area] || { fails: 0 };
    if (ok) {
      // Spar KV-skrivninger (gratis: 1.000/døgn): skriv kun når status SKIFTER (fejl → ok, eller første gang)
      if (h.fails === 0 && h.okAt) return;
      h.okAt = Date.now(); h.fails = 0; h.alerted = false;
    } else {
      // Skriv kun de første 3 fejl i træk (så alarmen kan udløses) – derefter højst én gang i timen
      if ((h.fails || 0) >= 3 && h.failAt && Date.now() - h.failAt < 3600e3) return;
      h.failAt = Date.now(); h.fails = (h.fails || 0) + 1; h.msg = String(msg || "").slice(0, 200);
    }
    all[area] = h;
    await env.FNUG.put("log:health", JSON.stringify(all));
  } catch {}
}

// Kør en del af et job; fejl logges i stedet for at forsvinde
export async function guard(env, area, fn) {
  try {
    const r = await fn();
    await markHealth(env, area, true);
    return r;
  } catch (e) {
    await logError(env, area, e);
    return null;
  }
}

export const AREA_NAMES = {
  cron: "Baggrundsjob", mail: "Mail-tjek", gmail: "Gmail", calendar: "Kalender", ai: "AI (Gemini)", growatt: "Growatt / strøm",
  prices: "Elpriser", house: "Kontakt til huset", fullprices: "Fulde elpriser (Growatt-appen)", car: "Bil", push: "Push-beskeder", github: "GitHub", reminders: "Husk-liste", auth: "Adgang", chat: "Chat", tts: "Stemme", news: "Nyheder", tide: "Tidevand",
};

// Integrationer der har fejlet 3+ gange i træk og endnu ikke er meldt → returneres så cron kan sende én besked
export async function brokenToAlert(env) {
  const all = JSON.parse((await env.FNUG.get("log:health")) || "{}");
  const out = [];
  for (const [area, h] of Object.entries(all)) {
    if (h.fails >= 3 && !h.alerted && area !== "auth") { h.alerted = true; out.push({ area, name: AREA_NAMES[area] || area, msg: h.msg }); }
  }
  if (out.length) await env.FNUG.put("log:health", JSON.stringify(all));
  return out;
}

// Cron kører hvert 5. min. "Slot" = hvilket 5-minutters vindue vi er i → bruges til at køre job sjældnere UDEN at gemme "sidst kørt" i KV
export const cronSlot = (t = Date.now()) => Math.floor(t / 300000);
export const everyMinutes = (min, t = Date.now()) => cronSlot(t) % Math.max(1, Math.round(min / 5)) === 0;

// Hjerteslag: højst hver 30. min (48 skrivninger/døgn i stedet for 288)
export const HEARTBEAT_MAX_AGE = 45 * 60e3;
export async function heartbeat(env) {
  if (!everyMinutes(30)) return;
  await env.FNUG.put("log:heartbeat", String(Date.now()));
}

/* ================= Handlingslog (hvad har Fnug gjort, og hvorfor) ================= */

export async function audit(env, entry) {
  try {
    const list = JSON.parse((await env.FNUG.get("log:audit")) || "[]");
    list.unshift({ at: Date.now(), ...entry });
    await env.FNUG.put("log:audit", JSON.stringify(list.slice(0, 100)));
  } catch (e) {
    console.error("[fnug:audit]", e && e.message);
  }
}

/* ================= Diagnose (/diag) ================= */

export async function diagnose(env, checks = {}) {
  const [errors, health, beat, auditLog] = await Promise.all([
    env.FNUG.get("log:errors"), env.FNUG.get("log:health"), env.FNUG.get("log:heartbeat"), env.FNUG.get("log:audit"),
  ]);
  const beatAt = Number(beat) || 0;
  const config = {
    "Gemini (AI)": !!env.GEMINI_API_KEY,
    "Gmail-login": !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    "Growatt": !!env.GROWATT_API_TOKEN,
    "Bil (Growatt-app)": !!env.GROWATT_APP_KEY,
    "Kryptering af login (TOKEN_KEY)": !!env.TOKEN_KEY,
    "GitHub": !!env.GITHUB_TOKEN,
  };
  const h = JSON.parse(health || "{}");
  const areas = Object.entries(h).map(([area, v]) => ({
    area, name: AREA_NAMES[area] || area,
    state: v.fails >= 3 ? "fejl" : v.fails > 0 ? "ustabil" : "ok",
    fails: v.fails || 0, okAt: v.okAt || null, failAt: v.failAt || null, msg: v.fails ? v.msg : "",
  })).sort((a, b) => (b.fails - a.fails) || a.name.localeCompare(b.name));
  return {
    version: env.FNUG_VERSION || null,
    cron: { lastAt: beatAt || null, ok: !!beatAt && Date.now() - beatAt < HEARTBEAT_MAX_AGE },
    config,
    areas,
    checks,
    errors: JSON.parse(errors || "[]").slice(0, 20),
    audit: JSON.parse(auditLog || "[]").slice(0, 30),
  };
}
