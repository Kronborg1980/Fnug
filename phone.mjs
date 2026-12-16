import { safeEqual } from "./core.mjs";
// Opkald og SMS fra telefonen – kommer med den enkelte chat-besked og gemmes ALDRIG på serveren.
const CODE = /(kode|code|mitid|nemid|otp|engangs|verif|bekræft|confirm|password|adgangs|\bpin\b|login|2fa|sikkerhed|security)/i;
const clip = (s, n) => String(s ?? "").slice(0, n);

// Ekstra værn på serveren: skjul koder igen, begræns størrelse
export function cleanDevice(d) {
  if (!d || typeof d !== "object") return null;
  const calls = Array.isArray(d.calls) ? d.calls.slice(0, 40).map((c) => ({ name: clip(c.name, 40), number: clip(c.number, 20), type: clip(c.type, 12), at: Number(c.at) || 0, sec: Number(c.sec) || 0, new: !!c.new })) : null;
  const sms = Array.isArray(d.sms) ? d.sms.slice(0, 40).map((m) => {
    const text = clip(m.text, 240);
    return { from: clip(m.from, 40), to: clip(m.to, 40), text: CODE.test(text) ? "[kode/sikkerhedsbesked skjult]" : text.replace(/\b\d[\d -]{3,}\d\b/g, "•••"), at: Number(m.at) || 0, read: m.read !== false };
  }) : null;
  return calls || sms ? { calls, sms } : null;
}

const when = (ms, tz) => new Intl.DateTimeFormat("da-DK", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(ms));
const has = (s, q) => String(s || "").toLowerCase().includes(String(q || "").toLowerCase());

export function getCalls(device, { missed_only, name, hours = 72 } = {}, tz = "Europe/Copenhagen") {
  if (!device || !device.calls) return { error: "Ingen adgang til opkald. Åbn Fnug på telefonen → ⚙️ → 📞 Opkald → Giv adgang." };
  const since = Date.now() - Math.min(Number(hours) || 72, 168) * 3600e3;
  const list = device.calls.filter((c) => c.at >= since && (!missed_only || c.type === "ubesvaret") && (!name || has(c.name, name) || has(c.number, name)));
  return { count: list.length, calls: list.slice(0, 20).map((c) => ({ hvem: c.name || c.number, type: c.type, tid: when(c.at, tz), varighed_min: Math.round(c.sec / 60), ny: c.new })) };
}

export function getSms(device, { query, from, hours = 72, unread_only } = {}, tz = "Europe/Copenhagen", stored = []) {
  if ((!device || !device.sms) && !stored.length) return { error: "Ingen SMS endnu. SMS virker via MacroDroid: Fnug-appen → ⚙️ → 💬 SMS til Fnug. (Kun nye SMS efter opsætningen.)" };
  device = { sms: [...((device && device.sms) || []), ...stored].sort((a, b) => b.at - a.at) };
  const since = Date.now() - Math.min(Number(hours) || 72, 168) * 3600e3;
  const list = device.sms.filter((m) => m.at >= since && (!from || has(m.from, from) || has(m.to, from)) && (!query || has(m.text, query)) && (!unread_only || !m.read));
  return { count: list.length, sms: list.slice(0, 15).map((m) => ({ fra: m.from, til: m.to, tid: when(m.at, tz), tekst: m.text, læst: m.read })) };
}

// ---- Indgående SMS via automatik-app (fx MacroDroid fra Play Butik) ----
// Telefonen sender hver ny SMS til /sms/in?k=<hemmelig nøgle>. Vi skjuler koder, krypterer og gemmer højst 7 dage / 60 beskeder.
export async function smsHookKey(env, rotate = false) {
  let k = await env.FNUG.get("smshook:key");
  if (!k || rotate) {
    k = [...crypto.getRandomValues(new Uint8Array(18))].map((b) => b.toString(16).padStart(2, "0")).join("");
    await env.FNUG.put("smshook:key", k);
  }
  return k;
}
export async function smsIncoming(env, { seal, unseal }, key, body) {
  const want = await env.FNUG.get("smshook:key");
  if (!want || !key || !safeEqual(key, want)) return { ok: false, status: 403 };
  const m = cleanDevice({ sms: [{ from: body.from || body.sender || body.number, text: body.text || body.message || body.body, at: Date.now(), read: false }] }).sms[0];
  if (!m.text && !m.from) return { ok: false, status: 400 };
  let list = [];
  try { const raw = await env.FNUG.get("sms:in"); if (raw) list = JSON.parse(await unseal(env, raw)); } catch {}
  list = [m, ...list].filter((x) => Date.now() - x.at < 7 * 86400e3).slice(0, 60);
  await env.FNUG.put("sms:in", await seal(env, JSON.stringify(list)), { expirationTtl: 7 * 86400 });
  return { ok: true, status: 200 };
}
export async function smsStored(env, { unseal }) {
  try { const raw = await env.FNUG.get("sms:in"); return raw ? JSON.parse(await unseal(env, raw)) : []; } catch { return []; }
}
