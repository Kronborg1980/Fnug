// 💡 Tuya: Spectrum SMART, LDV WiFi, Nedis SmartLife og andre lys og stik fra appen "Smart Life" (Tuya OpenAPI).
// Nøgler: TUYA_ID + TUYA_SECRET (platform.tuya.com → Cloud → dit projekt). Skrives i appen under ⚙️ (krypteret) eller som Secrets.
// Valgfri TUYA_REGION: eu (standard, Centraleuropa), weu, us. Kun tænd/sluk og lysstyrke bruges.
const HOSTS = { eu: "https://openapi.tuyaeu.com", weu: "https://openapi-weaz.tuyaeu.com", us: "https://openapi.tuyaus.com" };
const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
export const tuyaConfigured = (env) => !!(env.TUYA_ID && env.TUYA_SECRET);

/** Signatur efter Tuyas regler: id + (token) + tid + metode\nsha256(krop)\n\nsti */
export async function tuyaSign({ id, secret, token = "", t, method, path, body = "" }) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const text = id + token + t + [method, await sha(body), "", path].join("\n");
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(text))).toUpperCase();
}
function explain(j) {
  const c = Number(j.code);
  if (c === 28841002) return "Tuyas gratis adgang er udløbet. Forlæng den på platform.tuya.com under Cloud Services → IoT Core.";
  if (c === 1004 || c === 1005 || c === 2009 || c === 1001) return "Tuya afviste nøglen. Kopiér Access ID og Access Secret igen.";
  if (c === 1106 || c === 28841105) return "Tuya mangler tilladelse. Slå IoT Core til for projektet, og tjek at Smart Life er tilknyttet.";
  if (c === 2001) return "er offline";
  return "Tuya: " + String(j.msg || j.code || "ukendt fejl").slice(0, 120);
}
async function raw(env, method, path, body, token = "") {
  const t = String(Date.now()), b = body ? JSON.stringify(body) : "";
  const sign = await tuyaSign({ id: env.TUYA_ID, secret: env.TUYA_SECRET, token, t, method, path, body: b });
  const r = await fetch((HOSTS[env.TUYA_REGION] || HOSTS.eu) + path, {
    method, headers: { client_id: env.TUYA_ID, sign, t, sign_method: "HMAC-SHA256", ...(token ? { access_token: token } : {}), ...(b ? { "Content-Type": "application/json" } : {}) },
    ...(b ? { body: b } : {}), signal: AbortSignal.timeout(10000),
  });
  return r.json();
}
async function token(env, fresh = false) {
  if (!fresh) try { const s = JSON.parse((await env.FNUG.get("tuya:token")) || "null"); if (s && s.exp > Date.now() + 60e3) return s.t; } catch {}
  const j = await raw(env, "GET", "/v1.0/token?grant_type=1");
  if (!j.success) throw new Error(explain(j));
  const ttl = Math.max(120, Number(j.result.expire_time) || 7200);
  await env.FNUG.put("tuya:token", JSON.stringify({ t: j.result.access_token, exp: Date.now() + ttl * 1000 }), { expirationTtl: ttl });
  return j.result.access_token;
}
async function call(env, method, path, body) {
  let j = await raw(env, method, path, body, await token(env));
  if (!j.success && [1010, 1011, 1012].includes(Number(j.code))) j = await raw(env, method, path, body, await token(env, true)); // token udløbet
  if (!j.success) throw new Error(explain(j));
  return j.result;
}

const val = (st, code) => (st || []).find((x) => x.code === code)?.value;
const pct = (v, lo, hi) => Math.max(1, Math.min(100, Math.round(((v - lo) / (hi - lo)) * 99 + 1)));
const unpct = (p, lo, hi) => Math.round(lo + ((p - 1) / 99) * (hi - lo));
const color = (st) => { const v2 = val(st, "colour_data_v2") !== undefined, k = v2 ? "colour_data_v2" : "colour_data"; let v = val(st, k); try { if (typeof v === "string") v = JSON.parse(v); } catch { v = null; } return v && typeof v === "object" ? { k, v, max: v2 ? 1000 : 255 } : null; };
export function tuyaBri(st) {
  if (val(st, "work_mode") === "colour") { const c = color(st); if (c) return pct(c.v.v, 0, c.max); }
  const b2 = val(st, "bright_value_v2"), b1 = val(st, "bright_value");
  return b2 !== undefined ? pct(b2, 10, 1000) : b1 !== undefined ? pct(b1, 25, 255) : null;
}

/** Alle lys og stik med tilstand – ét kald giver det hele */
export async function tuyaDevices(env) {
  const all = []; let row = "";
  for (let i = 0; i < 4; i++) {
    const r = await call(env, "GET", `/v1.0/iot-01/associated-users/devices?${row ? `last_row_key=${encodeURIComponent(row)}&` : ""}size=100`);
    all.push(...(r.devices || [])); row = r.last_row_key || "";
    if (!r.has_more || !row) break;
  }
  const items = [], hidden = [];
  for (const d of all) {
    const st = d.status || [], sw = st.filter((x) => /^switch(_led|_\d+)?$/.test(x.code) && typeof x.value === "boolean");
    if (!sw.length) { hidden.push({ name: d.name, why: "kan ikke tændes/slukkes via Tuya" }); continue; }
    const bri = tuyaBri(st);
    sw.forEach((x, i) => items.push({ kind: "tuya", id: d.id, res: x.code, name: d.name + (sw.length > 1 ? ` (${i + 1})` : ""), online: d.online !== false, on: x.value,
      dim: x.code === "switch_led" && bri !== null, bri: x.code === "switch_led" ? bri : null, plug: x.code !== "switch_led" }));
  }
  return { items, hidden, total: all.length };
}
export async function tuyaSet(env, { id, res, on, bri } = {}) {
  if (!/^[\w-]{6,64}$/.test(String(id)) || !/^switch(_led|_\d+)?$/.test(String(res))) throw new Error("Mangler enhed");
  const commands = [];
  if (on !== undefined || bri !== undefined) commands.push({ code: res, value: on !== undefined ? !!on : true });
  if (bri !== undefined && on !== false) {
    const p = Math.round(Number(bri));
    if (!(p >= 1 && p <= 100)) throw new Error("Lysstyrke skal være 1-100");
    const st = await call(env, "GET", `/v1.0/iot-03/devices/${id}/status`), c = val(st, "work_mode") === "colour" ? color(st) : null;
    if (c) commands.push({ code: c.k, value: { ...c.v, v: Math.max(10, Math.round((p / 100) * c.max)) } }); // farvet lys beholder sin farve
    else if (val(st, "bright_value_v2") !== undefined) commands.push({ code: "bright_value_v2", value: unpct(p, 10, 1000) });
    else if (val(st, "bright_value") !== undefined) commands.push({ code: "bright_value", value: unpct(p, 25, 255) });
  }
  await call(env, "POST", `/v1.0/iot-03/devices/${id}/commands`, { commands });
  return { ok: true };
}
