// 🔌 eWeLink / Sonoff: lys og kontakter via eWeLinks officielle API v2 (login på deres egen side, OAuth2).
// Nøgler: EWELINK_ID + EWELINK_SECRET (dev.ewelink.cc). Login-token ligger krypteret i KV "ewe:token" og fornyes selv.
const enc = new TextEncoder();
export const eweConfigured = (env) => !!(env.EWELINK_ID && env.EWELINK_SECRET);
const host = (region) => `https://${["cn", "as", "us", "eu"].includes(region) ? region : "eu"}-apia.coolkit.${region === "cn" ? "cn" : "cc"}`;
const nonce = () => [...crypto.getRandomValues(new Uint8Array(8))].map((x) => "abcdefghijkmnpqrstuvwxyz23456789"[x % 32]).join("");
export async function eweSign(env, text) {
  const key = await crypto.subtle.importKey("raw", enc.encode(env.EWELINK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text)))));
}
async function send(env, region, method, path, body, auth) {
  const b = body ? JSON.stringify(body) : undefined;
  const r = await fetch(host(region) + path, { method, body: b, signal: AbortSignal.timeout(10000),
    headers: { "X-CK-Appid": env.EWELINK_ID, "X-CK-Nonce": nonce(), Authorization: auth || "Sign " + (await eweSign(env, b)), ...(b ? { "Content-Type": "application/json" } : {}) } });
  const j = await r.json();
  if (j.error) throw Object.assign(new Error(j.error === 4002 || j.error === 503 ? "er offline" : [401, 402].includes(j.error) ? "eWeLink skal forbindes igen (⚙️ → Lys)" : "eWeLink: " + String(j.msg || j.error).slice(0, 120)), { code: j.error });
  return j.data || {};
}
export async function eweLoginUrl(env, redirectUrl, state) {
  if (!eweConfigured(env)) throw new Error("Gem først eWeLinks APP ID og APP Secret");
  const seq = String(Date.now());
  return "https://c2ccdn.coolkit.cc/oauth/index.html?" + new URLSearchParams({ clientId: env.EWELINK_ID, seq, authorization: await eweSign(env, `${env.EWELINK_ID}_${seq}`), redirectUrl, grantType: "authorization_code", state, nonce: nonce(), showQRCode: "false" });
}
const save = async (env, t) => { await env.FNUG.put("ewe:token", JSON.stringify(t)); return t; };
export async function eweFinish(env, { code, region, redirectUrl }) {
  const d = await send(env, region, "POST", "/v2/user/oauth/token", { redirectUrl, code, grantType: "authorization_code" });
  if (!d.accessToken) throw new Error("eWeLink gav intet login");
  return save(env, { at: d.accessToken, rt: d.refreshToken, region, exp: Number(d.atExpiredTime) || Date.now() + 30 * 86400e3 });
}
async function login(env) {
  let t = null; try { t = JSON.parse((await env.FNUG.get("ewe:token")) || "null"); } catch {}
  if (!t || !t.at) throw new Error("eWeLink er ikke forbundet endnu (⚙️ → Lys)");
  if (t.exp - Date.now() < 7 * 86400e3 && t.rt) try { const d = await send(env, t.region, "POST", "/v2/user/refresh", { rt: t.rt }); if (d.at) t = await save(env, { ...t, at: d.at, rt: d.rt || t.rt, exp: Date.now() + 30 * 86400e3 }); } catch (e) { if (t.exp < Date.now()) throw e; }
  return t;
}
export const eweConnected = async (env) => eweConfigured(env) && !!(await env.FNUG.get("ewe:token"));

/** Lys og kontakter. Enheder med flere udgange bliver til én linje pr. udgang (res = "0", "1" …) */
export async function eweDevices(env) {
  const t = await login(env), d = await send(env, t.region, "GET", "/v2/device/thing?num=0", null, "Bearer " + t.at);
  const items = [], hidden = [];
  for (const x of d.thingList || []) {
    const i = x.itemData || {}, p = i.params || {};
    if (![1, 2].includes(x.itemType) || !i.deviceid) continue;
    const base = { kind: "ewe", id: i.deviceid, online: i.online !== false };
    if (typeof p.switch === "string") { const dim = typeof p.brightness === "number"; items.push({ ...base, res: "", name: i.name, on: p.switch === "on", dim, bri: dim ? Math.max(1, Math.min(100, p.brightness)) : null, plug: !dim }); }
    else if (Array.isArray(p.switches) && p.switches.length) {
      const n = Math.max(1, Math.min(p.switches.length, Number(i.extra?.uiid === 126 ? 2 : i.tags?.ck_channel_name ? Object.keys(i.tags.ck_channel_name).length || p.switches.length : p.switches.length)));
      p.switches.slice(0, n).forEach((s, k) => items.push({ ...base, res: String(s.outlet ?? k), name: i.tags?.ck_channel_name?.[s.outlet ?? k] || i.name + (n > 1 ? ` (${k + 1})` : ""), on: s.switch === "on", dim: false, bri: null, plug: true }));
    } else hidden.push({ name: i.name, why: "kan ikke tændes/slukkes via eWeLink" });
  }
  return { items, hidden, total: items.length + hidden.length };
}
export async function eweSet(env, { id, res = "", on, bri } = {}) {
  if (!/^[\w-]{6,40}$/.test(String(id)) || !/^\d{0,2}$/.test(String(res))) throw new Error("Mangler enhed");
  const sw = (on !== undefined ? !!on : true) ? "on" : "off", b = Math.round(Number(bri));
  if (bri !== undefined && !(b >= 1 && b <= 100)) throw new Error("Lysstyrke skal være 1-100");
  const params = res !== "" ? { switches: [{ switch: sw, outlet: Number(res) }] } : { switch: sw, ...(bri !== undefined && sw === "on" ? { brightness: b } : {}) };
  const t = await login(env);
  await send(env, t.region, "POST", "/v2/device/thing/status", { type: 1, id, params }, "Bearer " + t.at);
  return { ok: true };
}
