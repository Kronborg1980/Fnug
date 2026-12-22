// Aqara (sensorer, kontakter, stik, scener) via Aqara Open API.
// Secrets: AQARA_APP_ID, AQARA_KEY_ID, AQARA_APP_KEY (fra developer.aqara.com). Valgfri: AQARA_REGION (ger/usa/sg/kr/ru/cn – standard ger = Europa).
// Lasses token gemmes krypteret i KV (aqara:token) – han forbinder én gang i appen med en kode fra sin mail.
import { seal, unseal } from "./core.mjs";

const host = (env) => `https://open-${env.AQARA_REGION || "ger"}.aqara.com/v3.0/open/api`;
export const aqaraConfigured = (env) => !!(env.AQARA_APP_ID && env.AQARA_KEY_ID && env.AQARA_APP_KEY);

// ---- MD5 (Aqaras signatur kræver MD5; WebCrypto i Node har det ikke, så vi har vores egen lille) ----
export function md5(str) {
  const b = new TextEncoder().encode(str);
  const n = (((b.length + 8) >>> 6) + 1) * 16, w = new Uint32Array(n);
  for (let i = 0; i < b.length; i++) w[i >> 2] |= b[i] << ((i % 4) * 8);
  w[b.length >> 2] |= 0x80 << ((b.length % 4) * 8);
  w[n - 2] = b.length * 8;
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
  let [a0, b0, c0, d0] = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (let o = 0; o < n; o += 16) {
    let [A, B, C, D] = [a0, b0, c0, d0];
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      const t = D; D = C; C = B;
      const x = (A + F + K[i] + w[o + g]) >>> 0;
      const s = S[(i >> 4) * 4 + (i % 4)];
      B = (B + ((x << s) | (x >>> (32 - s)))) >>> 0; A = t;
    }
    a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
  }
  return [a0, b0, c0, d0].map((v) => [0, 8, 16, 24].map((s) => ((v >>> s) & 255).toString(16).padStart(2, "0")).join("")).join("");
}

export function aqaraSign({ accessToken, appId, keyId, nonce, time, appKey }) {
  const base = (accessToken ? `Accesstoken=${accessToken}&` : "") + `Appid=${appId}&Keyid=${keyId}&Nonce=${nonce}&Time=${time}`;
  return md5((base + appKey).toLowerCase());
}

async function call(env, intent, data, accessToken) {
  if (!aqaraConfigured(env)) throw new Error("Aqara er ikke sat op endnu (mangler AQARA_APP_ID/KEY_ID/APP_KEY i Cloudflare)");
  const nonce = crypto.randomUUID().replace(/-/g, "").slice(0, 16), time = String(Date.now());
  const headers = {
    "Content-Type": "application/json", Lang: "en",
    Appid: env.AQARA_APP_ID, Keyid: env.AQARA_KEY_ID, Nonce: nonce, Time: time,
    Sign: aqaraSign({ accessToken, appId: env.AQARA_APP_ID, keyId: env.AQARA_KEY_ID, nonce, time, appKey: env.AQARA_APP_KEY }),
  };
  if (accessToken) headers.Accesstoken = accessToken;
  const r = await fetch(host(env), { method: "POST", headers, body: JSON.stringify({ intent, data }), signal: AbortSignal.timeout(12000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.code !== 0) {
    const hint = j.code === 106 ? " (signatur afvist – er projektet godkendt på developer.aqara.com, og er nøglerne rigtige?)" : j.code === 108 || j.code === 109 ? " (forbind Aqara igen i appen)" : "";
    throw new Error(`Aqara: ${j.message || j.msgDetails || "HTTP " + r.status}${hint}`);
  }
  return j.result;
}

// ---- Forbind: kode på mail → token (gemmes krypteret) ----
export async function aqaraSendCode(env, account) {
  const acc = String(account || "").trim().slice(0, 120);
  if (!acc) throw new Error("Skriv din Aqara-mail eller dit telefonnummer");
  try { await call(env, "config.auth.getAuthCode", { account: acc, accountType: 0, accessTokenValidity: "10y" }); }
  catch { await call(env, "config.auth.getAuthCode", { account: acc, accountType: 0, accessTokenValidity: "30d" }); }
  return { ok: true };
}
export async function aqaraConnect(env, account, authCode) {
  const res = await call(env, "config.auth.getToken", { authCode: String(authCode || "").trim(), account: String(account || "").trim(), accountType: 0 });
  await saveToken(env, res);
  return { ok: true };
}
async function saveToken(env, res) {
  const rec = { a: res.accessToken, r: res.refreshToken, exp: Date.now() + Number(res.expiresIn || 0) * 1000 };
  await env.FNUG.put("aqara:token", await seal(env, JSON.stringify(rec)));
}
async function token(env) {
  const raw = await env.FNUG.get("aqara:token");
  if (!raw) throw new Error("Aqara er ikke forbundet – gå til ⚙️ → 🏠 Aqara i appen");
  let rec = JSON.parse(await unseal(env, raw));
  if (rec.exp && rec.exp - Date.now() < 3 * 86400e3) { // forny i god tid (sjældent → få KV-skrivninger)
    const res = await call(env, "config.auth.refreshToken", { refreshToken: rec.r });
    await saveToken(env, res);
    rec = { a: res.accessToken };
  }
  return rec.a;
}
export async function aqaraStatus(env) {
  return { configured: aqaraConfigured(env), connected: !!(await env.FNUG.get("aqara:token")) };
}

// ---- Data ----
const modelInfo = new Map(); // model → { resourceId: {name, unit, access} }
async function resourcesOf(env, at, model) {
  if (modelInfo.has(model)) return modelInfo.get(model);
  let err = "";
  const list = await call(env, "query.resource.info", { model }, at).catch((e) => { err = e.message; return []; });
  if (err) return { __err: err }; // ikke cachet – prøv igen næste gang
  const m = {};
  for (const r of list || []) m[r.resourceId] = { name: r.name || r.description || r.resourceId, unit: r.unit, access: r.access, scale: r.scale };
  modelInfo.set(model, m);
  return m;
}

export async function aqaraDevices(env) {
  const at = await token(env);
  const [dev, pos] = await Promise.all([
    call(env, "query.device.info", { pageNum: 1, pageSize: 100 }, at),
    call(env, "query.position.info", { pageNum: 1, pageSize: 50 }, at).catch(() => ({ data: [] })),
  ]);
  const rooms = Object.fromEntries((pos?.data || []).map((p) => [p.positionId, p.positionName]));
  return { at, devices: (dev?.data || []).map((d) => ({ id: d.did, name: d.deviceName, model: d.model, room: rooms[d.positionId] || "", online: d.state !== 0 })) };
}

// Pæne værdier for de mest almindelige sensorer; resten vises med Aqaras eget navn
function pretty(id, v, info) {
  const n = Number(v);
  const name = String(info?.name || "").toLowerCase();
  if (/temperature/.test(name) || id === "0.1.85") return ["temperatur", `${(n / 100).toFixed(1)} °C`];
  if (/humidity/.test(name) || id === "0.2.85") return ["fugt", `${Math.round(n / 100)} %`];
  if (/pressure/.test(name) || id === "0.3.85") return ["lufttryk", `${Math.round(n / 100)} hPa`];
  if (/battery/.test(name) || id === "8.0.2001") return ["batteri", `${n} %`];
  if (/contact|magnet/.test(name) || id === "3.1.85") return ["dør/vindue", n ? "åben" : "lukket"];
  if (/motion/.test(name) || id === "3.1.85") return ["bevægelse", n ? "ja" : "nej"];
  if (/illuminance|lux/.test(name) || id === "0.4.85") return ["lys", `${n} lux`];
  if (/leak|water/.test(name)) return ["vand", n ? "LÆKAGE!" : "tørt"];
  if (/power|load/.test(name) && /w/i.test(info?.unit || "W")) return [info?.name || "effekt", `${n} W`];
  if (/^4\.\d+\.85$/.test(id)) return [info?.name || "tænd/sluk", n ? "tændt" : "slukket"];
  return null;
}

export async function aqaraOverview(env, query = "") {
  const { at, devices } = await aqaraDevices(env);
  const q = String(query || "").toLowerCase();
  const pick = q ? devices.filter((d) => (d.name + " " + d.room).toLowerCase().includes(q)) : devices;
  const list = pick.slice(0, 40);
  const vals = list.length ? await call(env, "query.resource.value", { resources: list.map((d) => ({ subjectId: d.id })) }, at).catch(() => []) : [];
  const out = [];
  for (const d of list) {
    const info = await resourcesOf(env, at, d.model);
    const values = {};
    for (const v of (vals || []).filter((x) => x.subjectId === d.id)) {
      const p = pretty(v.resourceId, v.value, info[v.resourceId]);
      if (p) values[p[0]] = p[1];
    }
    out.push({ name: d.name, room: d.room, online: d.online, values });
  }
  return { devices: out, total: devices.length };
}

export async function aqaraScenes(env) {
  const at = await token(env);
  let list = ((await call(env, "query.scene.listByPositionId", { pageNum: 1, pageSize: 50 }, at).catch(() => null))?.data) || [];
  if (!list.length) { // nogle konti kræver et rum (positionId)
    const pos = ((await call(env, "query.position.info", { pageNum: 1, pageSize: 50 }, at).catch(() => null))?.data) || [];
    for (const p of pos.slice(0, 15)) {
      const r = await call(env, "query.scene.listByPositionId", { positionId: p.positionId, pageNum: 1, pageSize: 50 }, at).catch(() => null);
      list.push(...((r && r.data) || []));
    }
  }
  const seen = new Set();
  return { at, scenes: list.filter((x) => !seen.has(x.sceneId) && seen.add(x.sceneId)).map((x) => ({ id: x.sceneId, name: x.name })) };
}

const norm = (s) => String(s || "").toLowerCase().trim();
export function matchByName(items, name) {
  const q = norm(name);
  if (!q) return [];
  const exact = items.filter((i) => norm(i.name) === q);
  if (exact.length) return exact;
  const stem = q.replace(/(en|et|n)$/, "");
  return items.filter((i) => norm(i.name).includes(q) || (stem.length >= 3 && norm(i.name + " " + (i.room || "")).includes(stem)));
}

// Udføres først efter Lasses Ja (godkendelseskort)
export async function aqaraControl(env, { action, device, scene } = {}) {
  if (action === "scene") {
    const { at, scenes } = await aqaraScenes(env);
    const hit = matchByName(scenes, scene || device);
    if (!hit.length) throw new Error(`Fandt ingen Aqara-scene der hedder "${scene || device}"`);
    if (isUnlockName(hit[0].name) || isUnlockName(scene || device)) throw new Error(DOOR_ONLY_APP); // AI'en må aldrig åbne døren
    await call(env, "config.scene.run", { sceneId: hit[0].id }, at);
    return `🏠 Scenen "${hit[0].name}" er kørt`;
  }
  if (!["on", "off", "toggle"].includes(action)) throw new Error("Ukendt handling");
  const { items } = await aqaraSwitches(env);
  const hit = matchByName(items, device);
  if (!hit.length) throw new Error(`Fandt ingen Aqara-enhed der hedder "${device}" og kan tændes/slukkes`);
  const d = hit[0];
  const on = action === "toggle" ? !d.on : action === "on";
  await aqaraSet(env, { id: d.id, res: d.res, on });
  return `🏠 ${d.name}${d.room ? " (" + d.room + ")" : ""} er ${on ? "tændt" : "slukket"}`;
}

// ---- Panel: stik og kontakter med tilstand ----
const LIGHTISH = /light|switch|plug|ctrl|relay|bulb|lamp|dimmer|^aqara\.matter\.|^app\.group\.(color|temperature|light|switch)/i;
// Nyere enheder (T2-pærer, Matter, nye kontakter) har ingen "resources" – de styres via traits:
// spec.query.specdevice.config (Matter) / spec.query.qlinkmodel.config (andre) → endpoint + functionCode med traitCode OnOff
const specCache = new Map(); // model → [{ep, fc}]
function onOffPoints(endpoints) {
  const pts = [];
  for (const e of endpoints || []) for (const f of e.functions || []) for (const t of f.traits || [])
    if (/^(OnOff|LightOnOff|PowerOnOff|Switch)$/.test(t.traitCode) && (!t.parameter || t.parameter.writable !== false)) pts.push({ ep: e.endpointId, fc: f.functionCode, tc: t.traitCode });
  return pts;
}
async function specPoints(env, at, devs) {
  const out = new Map(); // did → points
  const matter = devs.filter((d) => /^aqara\.matter\./.test(d.model));
  for (let i = 0; i < matter.length; i += 10) {
    const r = await call(env, "spec.query.specdevice.config", { dids: matter.slice(i, i + 10).map((d) => d.id) }, at).catch(() => null);
    for (const x of (r && r.data) || []) out.set(x.deviceId, onOffPoints(x.endpoints));
  }
  const other = devs.filter((d) => !/^aqara\.matter\./.test(d.model));
  const models = [...new Set(other.map((d) => d.model))].filter((m) => !specCache.has(m));
  for (let i = 0; i < models.length; i += 5) {
    const r = await call(env, "spec.query.qlinkmodel.config", { models: models.slice(i, i + 5) }, at).catch(() => null);
    const data = (r && r.data) || {};
    for (const m of models.slice(i, i + 5)) specCache.set(m, onOffPoints((data[m] || {}).endpoints));
  }
  for (const d of other) out.set(d.id, specCache.get(d.model) || []);
  // Model ukendt for qlink (fx lumi.models.* – Permanent Outdoor Lights) → prøv enhedens egen konfiguration
  const missing = other.filter((d) => !(out.get(d.id) || []).length && !/camera|sensor|sen_/i.test(d.model));
  for (let i = 0; i < missing.length; i += 10) {
    const r = await call(env, "spec.query.specdevice.config", { dids: missing.slice(i, i + 10).map((d) => d.id) }, at).catch(() => null);
    for (const x of (r && r.data) || []) { const p = onOffPoints(x.endpoints); if (p.length) out.set(x.deviceId, p); }
  }
  return out;
}

export async function aqaraSwitches(env) {
  const { at, devices } = await aqaraDevices(env);
  const out = [], hidden = [], needSpec = [];
  for (const d of devices.slice(0, 60)) {
    let info = await resourcesOf(env, at, d.model);
    if (info.__err) info = {};
    // Gamle enheder: 4.x.85 (access-bitmaske: 1 læs, 2 rapportér, 4 skriv)
    const sw = Object.keys(info).filter((id) => /^4\.\d+\.85$/.test(id) && (info[id].access == null || (Number(info[id].access) & 4)));
    if (sw.length) sw.forEach((res, i) => out.push({ kind: "aqara", id: d.id, res, name: d.name + (sw.length > 1 ? ` (${i + 1})` : ""), room: d.room, online: d.online, on: null }));
    else needSpec.push(d);
  }
  // Nyere enheder via traits
  const pts = needSpec.length ? await specPoints(env, at, needSpec) : new Map();
  for (const d of needSpec) {
    const p = pts.get(d.id) || [];
    if (!p.length) { hidden.push({ name: d.name, room: d.room, why: /camera|sensor|sen_|motion|weather|magnet/i.test(d.model) ? "sensor/kamera – kan ikke tændes/slukkes" : "Aqara giver ikke adgang til tænd/sluk (" + d.model + ")" }); continue; }
    p.forEach((x, i) => out.push({ kind: "aqara", id: d.id, res: `spec:${x.ep}:${x.fc}${x.tc && x.tc !== "OnOff" ? ":" + x.tc : ""}`, name: d.name + (p.length > 1 ? ` (${i + 1})` : ""), room: d.room, online: d.online, on: null }));
  }
  // Status
  let valErr = "", okCount = 0;
  const legacy = out.filter((o) => !o.res.startsWith("spec:"));
  for (const id of [...new Set(legacy.map((o) => o.id))]) {
    const mine = legacy.filter((o) => o.id === id);
    const vals = await call(env, "query.resource.value", { resources: [{ subjectId: id, resourceIds: mine.map((o) => o.res) }] }, at).catch((e) => { valErr = e.message; return []; });
    for (const o of mine) { const v = (vals || []).find((x) => x.resourceId === o.res); if (v) { o.on = String(v.value) === "1"; okCount++; } }
  }
  const spec = out.filter((o) => o.res.startsWith("spec:"));
  for (let i = 0; i < spec.length; i += 50) {
    const chunk = spec.slice(i, i + 50);
    const r = await call(env, "spec.query.trait", { traits: chunk.map((o) => { const [, ep, fc, tc] = o.res.split(":"); return { deviceId: o.id, endpointId: Number(ep), functionCode: fc, traitCode: tc || "OnOff" }; }) }, at).catch((e) => { valErr = e.message; return null; });
    for (const x of (r && r.data) || (Array.isArray(r) ? r : [])) {
      const o = chunk.find((c) => c.id === x.deviceId && c.res.startsWith(`spec:${x.endpointId}:${x.functionCode}`));
      if (o && x.value != null) { o.on = x.value === true || x.value === 1 || x.value === "1" || x.value === "true"; okCount++; }
    }
  }
  return { items: out, hidden, total: devices.length, error: valErr && !okCount && out.length ? "kunne ikke læse status: " + valErr : undefined };
}

export async function aqaraSet(env, { id, res, on } = {}) {
  const r = String(res || "");
  if (!id || !(/^4\.\d+\.85$/.test(r) || /^spec:\d+:\w+(:\w+)?$/.test(r))) throw new Error("Mangler enhed");
  const at = await token(env);
  if (r.startsWith("spec:")) {
    const [, ep, fc, tc] = r.split(":");
    const out = await call(env, "spec.write.trait", { traits: [{ deviceId: id, endpointId: Number(ep), functionCode: fc, traitCode: tc || "OnOff", value: !!on }] }, at);
    const item = ((out && out.data) || (Array.isArray(out) ? out : []))[0];
    if (item && item.code && item.code !== 0) throw new Error("Aqara: " + (item.message || "kunne ikke styre enheden"));
  } else {
    await call(env, "write.resource.device", [{ subjectId: id, resources: [{ resourceId: r, value: on ? "1" : "0" }] }], at);
  }
  return { ok: true };
}

// Fejlfinding: hvad siger Aqara om de første lys/kontakter (model, ressourcer, værdier)
export async function aqaraDebug(env) {
  const { at, devices } = await aqaraDevices(env);
  const sw = await aqaraSwitches(env).catch(() => ({ items: [] }));
  const ok = new Set(sw.items.map((x) => x.id));
  const notOk = devices.filter((d) => !ok.has(d.id) && !/camera/i.test(d.model));
  const pick = notOk.length ? notOk.slice(0, 3) : [...devices.filter((d) => /^lumi\.light/.test(d.model)).slice(0, 1), ...devices.filter((d) => /^aqara\.matter/.test(d.model)).slice(0, 1), ...devices.filter((d) => /^app\.group/.test(d.model)).slice(0, 1), ...devices.filter((d) => /plug|switch/.test(d.model)).slice(0, 1)];
  const out = [];
  for (const d of (pick.length ? pick : devices.slice(0, 3))) {
    const r = { name: d.name, model: d.model, online: d.online };
    try { r.resources = ((await call(env, "query.resource.info", { model: d.model }, at)) || []).map((x) => `${x.resourceId} ${x.name || ""} access=${x.access}`).slice(0, 25); } catch (e) { r.infoError = e.message; }
    try { r.values = ((await call(env, "query.resource.value", { resources: [{ subjectId: d.id }] }, at)) || []).map((x) => `${x.resourceId}=${x.value}`).slice(0, 25); } catch (e) { r.valueError = e.message; }
    try { r.power = ((await call(env, "query.resource.value", { resources: [{ subjectId: d.id, resourceIds: ["4.1.85", "1.7.85", "14.1.85"] }] }, at)) || []).map((x) => `${x.resourceId}=${x.value}`); } catch (e) { r.powerError = e.message; }
    try {
      let cfg = /^aqara\.matter\./.test(d.model) ? null : ((await call(env, "spec.query.qlinkmodel.config", { models: [d.model] }, at).catch(() => null)) || {}).data?.[d.model];
      if (!cfg) cfg = ((await call(env, "spec.query.specdevice.config", { dids: [d.id] }, at)) || {}).data?.[0];
      r.traits = (cfg?.endpoints || []).flatMap((e) => (e.functions || []).map((f) => `ep${e.endpointId} ${f.functionCode}: ${(f.traits || []).map((t) => t.traitCode + (t.parameter && t.parameter.writable ? "(w)" : "")).join(",")}`)).slice(0, 15);
    } catch (e) { r.traitError = e.message; }
    r.id = String(d.id).slice(0, 6) + "…";
    out.push(r);
  }
  return { total: devices.length, devices: out };
}

export async function aqaraSceneList(env) {
  try { return (await aqaraScenes(env)).scenes.slice(0, 20); } catch { return []; }
}
export async function aqaraRunScene(env, id) {
  const { at, scenes } = await aqaraScenes(env);
  const sc = scenes.find((x) => String(x.id) === String(id));
  if (sc && isUnlockName(sc.name)) throw new Error(DOOR_ONLY_APP); // rutiner/links må aldrig åbne døren
  await call(env, "config.scene.run", { sceneId: String(id) }, at);
  return { ok: true };
}

// ================= 🚪 Dørlås (fx Smart Lock U200 via Aqara-hub) =================
// Aqaras Open API: LockState og DoorState kan læses, RemoteUnlock (Aqara privat) kan skrives.
// Der findes intet officielt "lås"-felt; derfor låser Fnug via en Aqara-scene, Lasse selv laver
// (fx "Lås hoveddøren"), eller et skrivbart RemoteLock-felt, hvis låsen har et.
// Åbning sker KUN fra knappen i appen (worker.js /door/unlock) – aldrig fra AI, rutiner, ur eller links.
export const DOOR_ONLY_APP = "Døren kan kun låses op med knappen i Fnug-appen (Huset → Hoveddør)";
const NB = "[^a-zæøå]";
const UNLOCK_RE = new RegExp(`(^|${NB})(lås|laas|lock)\\S*(\\s+\\S+){0,2}?\\s*op(${NB}|$)|oplås|unlock|åbn\\S*\\s+\\S*d[øo]r|open\\s+(the\\s+)?(front\\s+)?door`, "i");
const LOCK_RE = new RegExp(`(^|${NB})(lås|laas|lock)`, "i");
export const isUnlockName = (s) => UNLOCK_RE.test(String(s || ""));
export const isLockSceneName = (s) => !isUnlockName(s) && LOCK_RE.test(String(s || ""));

function lockPoints(endpoints) {
  const p = {};
  for (const e of endpoints || []) for (const f of e.functions || []) for (const t of f.traits || []) {
    const pt = { ep: e.endpointId, fc: f.functionCode, tc: t.traitCode, par: t.parameter || null };
    const w = !t.parameter || t.parameter.writable !== false;
    if (t.traitCode === "LockState" && !p.state) p.state = pt;
    else if (t.traitCode === "DoorState" && !p.door) p.door = pt;
    else if (t.traitCode === "RemoteUnlock" && w && !p.unlock) p.unlock = pt;
    else if (/^(RemoteLock|LockDoor)$/.test(t.traitCode) && w && !p.lock) p.lock = pt;
  }
  return p.state || p.unlock || p.lock ? p : null;
}
// Aqaras egen tekst for et tal (spec-config), hvis den findes
function enumText(par, v) {
  const walk = (o, depth) => {
    if (!o || depth > 3) return "";
    if (Array.isArray(o)) { for (const x of o) { if (x && typeof x === "object" && String(x.value ?? x.key ?? x.code) === String(v)) return String(x.name || x.desc || x.description || x.label || ""); const r = walk(x, depth + 1); if (r) return r; } return ""; }
    if (typeof o === "object") { if (typeof o[String(v)] === "string") return o[String(v)]; for (const k of Object.keys(o)) { const r = walk(o[k], depth + 1); if (r) return r; } }
    return "";
  };
  return walk(par, 0);
}
export function lockWord(v, par) {
  if (v == null || v === "") return "ukendt";
  const t = enumText(par, v);
  if (t) { if (/unlock|not.?fully|unlatch|open|ulåst/i.test(t)) return "ulåst"; if (/lock|låst/i.test(t)) return "låst"; }
  if (v === true || v === "true") return "låst"; if (v === false || v === "false") return "ulåst";
  const n = Number(v); // Matter DoorLock: 0 ikke helt låst, 1 låst, 2 ulåst, 3 åben (unlatched)
  return n === 1 ? "låst" : [0, 2, 3].includes(n) ? "ulåst" : "ukendt";
}
export function doorWord(v, par) {
  if (v == null || v === "") return null;
  const t = enumText(par, v);
  if (t) { if (/jam/i.test(t)) return "sidder fast"; if (/open|ajar|forced/i.test(t)) return "åben"; if (/clos/i.test(t)) return "lukket"; }
  const n = Number(v); // Matter: 0 åben, 1 lukket, 2 sidder fast, 3 tvunget op, 5 på klem
  return n === 1 ? "lukket" : n === 2 ? "sidder fast" : [0, 3, 5].includes(n) ? "åben" : null;
}

// Hvilke enheder er låse, og hvor sidder felterne? Gemmes i KV (1 skrivning når noget ændrer sig, ellers ingen)
async function lockMap(env, at, devices, fresh) {
  const cand = devices.filter((d) => /lock/i.test(d.model) || /^aqara\.matter\./.test(d.model));
  let map = fresh ? null : JSON.parse((await env.FNUG.get("aqara:locks")) || "null");
  if (map && cand.every((d) => d.id in map)) return map;
  const out = {};
  const matter = cand.filter((d) => /^aqara\.matter\./.test(d.model));
  for (let i = 0; i < matter.length; i += 10) {
    const r = await call(env, "spec.query.specdevice.config", { dids: matter.slice(i, i + 10).map((d) => d.id) }, at);
    for (const x of (r && r.data) || []) out[x.deviceId] = lockPoints(x.endpoints);
  }
  const other = cand.filter((d) => !/^aqara\.matter\./.test(d.model));
  for (const m of [...new Set(other.map((d) => d.model))]) {
    const r = await call(env, "spec.query.qlinkmodel.config", { models: [m] }, at).catch(() => null);
    let p = lockPoints((((r && r.data) || {})[m] || {}).endpoints);
    for (const d of other.filter((x) => x.model === m)) {
      if (!p) { const s = await call(env, "spec.query.specdevice.config", { dids: [d.id] }, at).catch(() => null); out[d.id] = lockPoints((((s && s.data) || [])[0] || {}).endpoints); }
      else out[d.id] = p;
    }
  }
  for (const d of cand) if (!(d.id in out)) out[d.id] = null;
  if (JSON.stringify(out) !== JSON.stringify(map)) await env.FNUG.put("aqara:locks", JSON.stringify(out), { expirationTtl: 14 * 86400 });
  return out;
}

export async function aqaraLocks(env, { fresh } = {}) {
  const { at, devices } = await aqaraDevices(env);
  const map = await lockMap(env, at, devices, fresh);
  const locks = devices.filter((d) => map[d.id]).map((d) => ({ d, p: map[d.id] }));
  if (!locks.length) return { items: [] };
  const reads = [];
  for (const { d, p } of locks) for (const k of ["state", "door"]) if (p[k]) reads.push({ k, id: d.id, pt: p[k] });
  const vals = {};
  if (reads.length) {
    const r = await call(env, "spec.query.trait", { traits: reads.map((x) => ({ deviceId: x.id, endpointId: Number(x.pt.ep), functionCode: x.pt.fc, traitCode: x.pt.tc })) }, at).catch(() => null);
    for (const v of (r && r.data) || (Array.isArray(r) ? r : [])) {
      const x = reads.find((y) => y.id === v.deviceId && y.pt.tc === v.traitCode && y.pt.fc === v.functionCode);
      if (x) vals[x.id + x.k] = v.value;
    }
  }
  const needScene = locks.some(({ p }) => !p.lock);
  const scene = needScene ? (await aqaraSceneList(env)).find((s) => isLockSceneName(s.name)) : null;
  return { items: locks.map(({ d, p }) => ({
    id: d.id, name: d.name, room: d.room, online: d.online,
    state: lockWord(vals[d.id + "state"], p.state && p.state.par), door: doorWord(vals[d.id + "door"], p.door && p.door.par),
    canUnlock: !!p.unlock, canLock: !!(p.lock || scene), lockScene: p.lock ? null : scene ? scene.name : null,
  })) };
}

// Selve styringen. action "unlock" må kun kaldes fra /door/unlock (Lasses tryk + bekræftelse i appen).
export async function aqaraDoor(env, { id, action } = {}) {
  if (!["lock", "unlock"].includes(action)) throw new Error("Ukendt handling");
  const { at, devices } = await aqaraDevices(env);
  const map = await lockMap(env, at, devices, false);
  const d = devices.find((x) => x.id === id && map[x.id]) || (!id && devices.find((x) => map[x.id]));
  if (!d) throw new Error("Fandt ingen Aqara-lås");
  const p = map[d.id];
  if (action === "unlock") {
    if (!p.unlock) throw new Error("Aqara giver ikke Fnug lov til at låse op på denne lås – brug Aqara Home-appen");
    await writeTrait(env, at, d.id, p.unlock, true);
    return { ok: true, name: d.name, message: `🔓 ${d.name} er låst op` };
  }
  if (p.lock) await writeTrait(env, at, d.id, p.lock, true);
  else {
    const sc = (await aqaraSceneList(env)).find((s) => isLockSceneName(s.name));
    if (!sc) throw new Error('Lav en scene i Aqara Home, der hedder "Lås hoveddøren" og låser døren – så kan Fnug bruge den');
    await call(env, "config.scene.run", { sceneId: String(sc.id) }, at);
  }
  return { ok: true, name: d.name, message: `🔒 ${d.name} er låst` };
}
async function writeTrait(env, at, id, pt, value) {
  const out = await call(env, "spec.write.trait", { traits: [{ deviceId: id, endpointId: Number(pt.ep), functionCode: pt.fc, traitCode: pt.tc, value }] }, at);
  const item = ((out && out.data) || (Array.isArray(out) ? out : []))[0];
  if (item && item.code && item.code !== 0) throw new Error("Aqara: " + (item.message || "låsen svarede ikke"));
}
