// 📷 Kamera-hændelser fra telefonens kamera-vagt (Eufy/Aqara-notifikationer). Kun tekst, ingen billeder.
const MAX = 100, PER_DAY = 80;
export async function camList(env) { try { return JSON.parse((await env.FNUG.get("cam:events")) || "[]"); } catch { return []; } }
export async function camAdd(env, body = {}) {
  const app = /aqara/i.test(body.app) ? "Aqara" : /eufy/i.test(body.app) ? "Eufy" : null;
  if (!app) return { ok: false };
  const ev = { app, title: String(body.title || "").slice(0, 80), text: String(body.text || "").slice(0, 160), at: Number(body.at) || Date.now() };
  const list = (await camList(env)).filter((e) => Date.now() - e.at < 3 * 86400e3);
  // Spar på KV: højst PER_DAY hændelser pr. døgn
  if (list.filter((e) => Date.now() - e.at < 86400e3).length >= PER_DAY) return { ok: true, skipped: true };
  await env.FNUG.put("cam:events", JSON.stringify([ev, ...list].slice(0, MAX)), { expirationTtl: 3 * 86400 });
  return { ok: true };
}
export async function camSummary(env, { hours = 12 } = {}, fmt = (t) => new Date(t).toISOString()) {
  const list = (await camList(env)).filter((e) => Date.now() - e.at < hours * 3600e3);
  return { hours, count: list.length, events: list.slice(0, 30).map((e) => ({ when: fmt(e.at), camera: e.title || e.app, what: e.text, app: e.app })) };
}
