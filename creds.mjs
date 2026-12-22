// 🔐 Logins skrevet ind i Fnug-appen (i stedet for i Cloudflare).
// Gemmes KUN krypteret (seal, AES-GCM med TOKEN_KEY) i KV "creds" – og sendes aldrig tilbage til appen eller AI'en.
// Ved hver kørsel lægges de ind i env, så resten af Fnug bruger dem præcis som Cloudflare-Secrets.
// En Secret i Cloudflare vinder altid over det, der er skrevet i appen.
import { seal, unseal } from "./core.mjs";

export const SERVICES = {
  melcloud: { label: "Varmepumpe (MELCloud)", fields: { MELCLOUD_EMAIL: "E-mail", MELCLOUD_PASSWORD: "Adgangskode" }, user: "MELCLOUD_EMAIL", reset: ["mel:token"] },
  anthbot: { label: "Plæneklipper (Anthbot)", fields: { ANTHBOT_USER: "Bruger (e-mail)", ANTHBOT_PASSWORD: "Adgangskode", ANTHBOT_AREA: "Landekode (fx 45 eller 298)" }, user: "ANTHBOT_USER", reset: ["anth:token"] },
  ecovacs: { label: "Robotstøvsuger (Ecovacs)", fields: { ECOVACS_AK: "Access Key fra open.ecovacs.com" }, user: null, reset: [] },
  tuya: { label: "Spectrum, LDV og Nedis (Tuya)", fields: { TUYA_ID: "Access ID", TUYA_SECRET: "Access Secret" }, user: null, reset: ["tuya:token"] },
  ewelink: { label: "eWeLink (Sonoff)", fields: { EWELINK_ID: "APP ID", EWELINK_SECRET: "APP Secret" }, user: null, reset: ["ewe:token"] },
  wiz: { label: "WiZ", fields: { WIZ_KEY: "Hjemmets nøgle (32 tegn)" }, user: null, reset: [] },
  ifttt: { label: "IFTTT", fields: { IFTTT_KEY: "Webhooks-nøgle" }, user: null, reset: [] },
};
const ALL = Object.values(SERVICES).flatMap((s) => Object.keys(s.fields));

async function load(env) {
  const raw = await env.FNUG.get("creds");
  if (!raw) return {};
  try { return JSON.parse(await unseal(env, raw)) || {}; } catch { return {}; }
}

// Kaldes i starten af hver forespørgsel/cron: læg appens logins ind i env (Cloudflare-Secrets vinder)
export async function withCreds(env) {
  if (!env.FNUG || !env.TOKEN_KEY) return env;
  const c = await load(env);
  const add = {};
  for (const k of ALL) if (!env[k] && c[k]) add[k] = c[k];
  return Object.keys(add).length ? { ...env, ...add } : env;
}

const mask = (v) => { const s = String(v || ""); const at = s.indexOf("@"); return at > 1 ? s.slice(0, 2) + "…" + s.slice(at) : s.slice(0, 2) + "…"; };

// Kun ja/nej og et maskeret brugernavn – aldrig selve værdierne
export async function credStatus(env) {
  const c = await load(env);
  const out = {};
  for (const [id, s] of Object.entries(SERVICES)) {
    const keys = Object.keys(s.fields);
    const cloud = keys.some((k) => env[k] && !c[k]);
    const app = keys.some((k) => c[k]);
    out[id] = { label: s.label, fields: s.fields, set: cloud || app, where: cloud ? "cloudflare" : app ? "app" : null, user: s.user ? (env[s.user] || c[s.user] ? mask(env[s.user] || c[s.user]) : null) : null };
  }
  return { services: out, canSave: !!env.TOKEN_KEY };
}

export async function credSave(env, service, fields) {
  const s = SERVICES[service];
  if (!s) throw new Error("Ukendt tjeneste");
  if (!env.TOKEN_KEY) throw new Error("Fnug kan ikke kryptere endnu – TOKEN_KEY mangler i Cloudflare");
  const c = await load(env);
  let n = 0;
  for (const k of Object.keys(s.fields)) {
    const v = String((fields || {})[k] ?? "").trim();
    if (v) { c[k] = v.slice(0, 300); n++; }
  }
  if (!n) throw new Error("Udfyld felterne");
  const sealed = await seal(env, JSON.stringify(c));
  if (!String(sealed).startsWith("enc1:")) throw new Error("Kryptering fejlede – intet gemt");
  await env.FNUG.put("creds", sealed);
  for (const k of s.reset) await env.FNUG.delete(k); // nyt login → log ind forfra
  return { ok: true };
}

export async function credDelete(env, service) {
  const s = SERVICES[service];
  if (!s) throw new Error("Ukendt tjeneste");
  const c = await load(env);
  for (const k of Object.keys(s.fields)) delete c[k];
  await env.FNUG.put("creds", await seal(env, JSON.stringify(c)));
  for (const k of s.reset) await env.FNUG.delete(k);
  return { ok: true };
}
