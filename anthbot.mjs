// 🌱 Anthbot robotplæneklipper via Anthbots cloud (samme vej som Anthbot-appen – uofficiel).
// Login: ANTHBOT_USER + ANTHBOT_PASSWORD (+ ANTHBOT_AREA, landekode, standard 45) som Secrets i Cloudflare.
// Brug helst en ekstra Anthbot-konto, som klipperen er delt med, så din egen app ikke bliver logget ud.
// Status: hentes kun når der spørges. Start/pause/hjem kræver altid Lasses Ja.
import { seal, unseal } from "./core.mjs";

export const anthConfigured = (env) => !!(env.ANTHBOT_USER && env.ANTHBOT_PASSWORD);
const host = (env) => env.ANTHBOT_HOST || "api.anthbot.com";
const UA = "LdMower/1581 CFNetwork/3860.400.51 Darwin/25.3.0";
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (data) => hex(await crypto.subtle.digest("SHA-256", typeof data === "string" ? enc.encode(data) : data));
const hmac = async (key, msg) => new Uint8Array(await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), enc.encode(msg)));

// MD5 (Anthbots "verification_token" bruger md5 – Web Crypto har ikke MD5, så den er her)
export function md5(str) {
  const k = [], s = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  for (let i = 0; i < 64; i++) k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0;
  const bytes = [...enc.encode(str)];
  const len = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 0; i < 8; i++) bytes.push(Math.floor(len / 2 ** (8 * i)) & 0xff);
  let [a0, b0, c0, d0] = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (let o = 0; o < bytes.length; o += 64) {
    const m = []; for (let i = 0; i < 16; i++) m[i] = bytes[o + i * 4] | (bytes[o + i * 4 + 1] << 8) | (bytes[o + i * 4 + 2] << 16) | (bytes[o + i * 4 + 3] << 24);
    let [a, b, c, d] = [a0, b0, c0, d0];
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16) { f = (b & c) | (~b & d); g = i; } else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; } else { f = c ^ (b | ~d); g = (7 * i) % 16; }
      const t = d; d = c; c = b;
      const x = (a + f + k[i] + m[g]) >>> 0;
      b = (b + ((x << s[i]) | (x >>> (32 - s[i])))) >>> 0; a = t;
    }
    a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0; c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
  }
  return [a0, b0, c0, d0].map((v) => [0, 1, 2, 3].map((i) => ((v >>> (8 * i)) & 0xff).toString(16).padStart(2, "0")).join("")).join("");
}

async function login(env, f) {
  const r = await f(`https://${host(env)}/api/v1/login`, {
    method: "POST", headers: { "Accept": "application/json", "content-type": "application/json", "version": "v2", "language": "en", "User-Agent": UA },
    body: JSON.stringify({ username: env.ANTHBOT_USER, password: env.ANTHBOT_PASSWORD, areaCode: String(env.ANTHBOT_AREA || "45") }),
    signal: AbortSignal.timeout(12000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.code !== 0 || !j.data?.access_token) throw new Error("Anthbot-login fejlede – tjek bruger, kodeord og ANTHBOT_AREA (landekode)");
  const tok = "Bearer " + j.data.access_token;
  await env.FNUG.put("anth:token", await seal(env, tok));
  return tok;
}

async function api(env, path, { method = "GET", body } = {}, f = fetch) {
  if (!anthConfigured(env)) throw new Error("Plæneklipperen er ikke sat op endnu (ANTHBOT_USER/ANTHBOT_PASSWORD mangler i Cloudflare)");
  let tok = await unseal(env, await env.FNUG.get("anth:token"));
  for (let i = 0; i < 2; i++) {
    if (!tok) tok = await login(env, f);
    const r = await f(`https://${host(env)}${path}`, {
      method, headers: { "Accept": "application/json", "content-type": "application/json", "version": "v2", "language": "en", "User-Agent": UA, "Authorization": tok },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(12000),
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 || j.code === 401 || j.code === 10001) { tok = null; continue; }
    if (!r.ok || j.code !== 0) throw new Error(`Anthbot svarede ${j.code ?? r.status}`);
    return j.data;
  }
  throw new Error("Anthbot afviste login");
}

export async function anthDevices(env, f = fetch) {
  return ((await api(env, "/api/v1/device/bind/list", {}, f)) || []).filter((d) => d && d.sn)
    .map((d) => ({ sn: String(d.sn), name: String(d.alias || d.sn).slice(0, 40), model: String(d.category_id ?? "") }));
}

// Midlertidige AWS-nøgler pr. klipper (holdes kun i hukommelsen – aldrig i KV)
const stsCache = new Map();
async function sts(env, sn, f) {
  const c = stsCache.get(sn);
  if (c && (!c.exp || c.exp * 1000 - Date.now() > 120e3)) return c;
  const ts = Math.floor(Date.now() / 1000);
  const d = await api(env, "/api/v1/device/v2/iot/sts/arn", { method: "POST", body: { sn, verification_token: md5(sn + ts) + ts } }, f);
  if (!d?.access_key_id || !d?.endpoint) throw new Error("Anthbot gav ingen adgang til klipperen");
  const v = { ak: d.access_key_id, sk: d.secret_access_key, tok: d.session_token, region: d.region_name, endpoint: String(d.endpoint).replace(/^https?:\/\//, "").replace(/\/.*$/, ""), exp: d.expiration };
  stsCache.set(sn, v);
  return v;
}

// AWS Signature V4 (service "iotdata")
const sigEnc = (s) => [...enc.encode(s)].map((b) => ((b >= 48 && b <= 57) || (b >= 65 && b <= 90) || (b >= 97 && b <= 122) || [45, 46, 95, 126, 47].includes(b) ? String.fromCharCode(b) : "%" + b.toString(16).toUpperCase().padStart(2, "0"))).join("");
export async function sigv4({ method, host: h, path, query = "", body = "", creds, now = new Date() }) {
  const amz = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const day = amz.slice(0, 8);
  const payloadHash = await sha256(body);
  const sh = { host: h, "x-amz-content-sha256": payloadHash, "x-amz-date": amz };
  if (method === "POST") { sh["content-type"] = "application/octet-stream"; sh["content-length"] = String(enc.encode(body).length); }
  if (creds.tok) sh["x-amz-security-token"] = creds.tok;
  const keys = Object.keys(sh).sort();
  const canon = [method, sigEnc(path), query, keys.map((k) => `${k}:${String(sh[k]).trim()}`).join("\n") + "\n", keys.join(";"), payloadHash].join("\n");
  const scope = `${day}/${creds.region}/iotdata/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", amz, scope, await sha256(canon)].join("\n");
  let key = await hmac(enc.encode("AWS4" + creds.sk), day);
  for (const p of [creds.region, "iotdata", "aws4_request"]) key = await hmac(key, p);
  const sig = hex(await hmac(key, toSign));
  const headers = { ...sh, Authorization: `AWS4-HMAC-SHA256 Credential=${creds.ak}/${scope}, SignedHeaders=${keys.join(";")}, Signature=${sig}` };
  delete headers.host;
  return headers;
}

const STATUS = {
  globalmowing: "klipper", zonemowing: "klipper en zone", pointmowing: "klipper", bordermowing: "klipper kanten", regionmowing: "klipper", nestmowing: "klipper",
  charge: "lader", charging: "lader", charge_start: "lader", backtodock: "kører hjem", idle: "venter", pause: "på pause", mapping: "tegner kort",
  position: "finder sin plads", resume_point: "fortsætter", sleep: "sover", ota: "opdaterer", shutdown: "slukket", camera_cleaning: "renser kamera",
};
const ROBOT_BY_CODE = ["idle", "globalmowing", "zonemowing", "pointmowing", "mapping", "backtodock", "resume_point", "shutdown", "remotectrl", "factory", "sleep", "camera_cleaning", "gototarget", "bordermowing", "regionmowing", "nestmowing"];
const ERR = { 1: "lavt batteri", 2: "meget lavt batteri", 3: "batteriet er for varmt", 4: "batteriet er for koldt" };

export function anthShape(rep = {}) {
  const v = (x) => (x && typeof x === "object" && "value" in x ? x.value : x);
  let raw = v(rep.robot_sta) ?? v(rep.mode);
  if (typeof raw === "number") raw = ROBOT_BY_CODE[raw] || String(raw);
  raw = String(raw ?? "").toLowerCase();
  const err = Number(v(rep.error) ?? v(rep.err_code) ?? 0) || 0;
  return { status: STATUS[raw] || raw || "ukendt", raw, battery: v(rep.elec) ?? null, error: err ? ERR[err] || "fejlkode " + err : null };
}

async function shadow(env, sn, f) {
  for (let i = 0; i < 2; i++) {
    const c = await sts(env, sn, f);
    const path = `/things/${encodeURIComponent(sn)}/shadow`;
    const headers = await sigv4({ method: "GET", host: c.endpoint, path, query: "name=property", creds: c });
    const r = await f(`https://${c.endpoint}${path}?name=property`, { headers, signal: AbortSignal.timeout(12000) });
    if (r.status === 403 && i === 0) { stsCache.delete(sn); continue; }
    if (!r.ok) throw new Error("Klipperen svarede " + r.status);
    return (await r.json())?.state?.reported || {};
  }
}

async function publish(env, sn, cmd, data, f) {
  const topic = `$aws/things/${sn}/shadow/name/service/update`;
  const path = "/topics/" + encodeURIComponent(topic);
  const body = JSON.stringify({ state: { desired: data === undefined ? { cmd } : { cmd, data } } });
  for (let i = 0; i < 2; i++) {
    const c = await sts(env, sn, f);
    const headers = await sigv4({ method: "POST", host: c.endpoint, path, body, creds: c });
    const r = await f(`https://${c.endpoint}${path}`, { method: "POST", headers, body, signal: AbortSignal.timeout(12000) });
    if (r.status === 403 && i === 0) { stsCache.delete(sn); continue; }
    if (!r.ok) throw new Error("Klipperen tog ikke imod kommandoen (" + r.status + ")");
    return true;
  }
}

export async function anthStatus(env, f = fetch) {
  const out = [];
  for (const d of (await anthDevices(env, f)).slice(0, 4)) {
    try { out.push({ ...d, ...anthShape(await shadow(env, d.sn, f)) }); }
    catch (e) { out.push({ ...d, status: "ukendt", error: String(e.message).slice(0, 80) }); }
  }
  return out;
}

export const anthText = (m) => `${m.name}: ${m.status}${m.battery != null ? ` · ${m.battery}%` : ""}${m.error ? ` · ⚠️ ${m.error}` : ""}`;

// a = { name?, action: "start"|"pause"|"continue"|"dock" }
export async function anthControl(env, a, f = fetch) {
  const list = await anthDevices(env, f);
  if (!list.length) throw new Error("Fandt ingen plæneklipper på Anthbot-kontoen");
  const n = String(a.name || "").toLowerCase().trim();
  const targets = n && n !== "alle" ? list.filter((d) => d.name.toLowerCase().includes(n)) : list;
  if (!targets.length) throw new Error(`Fandt ingen klipper der hedder "${a.name}"`);
  for (const d of targets) {
    if (a.action === "start") { await publish(env, d.sn, "app_state", 1, f); await publish(env, d.sn, "mow_start", 1, f); }
    else if (a.action === "pause") await publish(env, d.sn, "mow_pause", undefined, f);
    else if (a.action === "continue") await publish(env, d.sn, "mow_continue", undefined, f);
    else if (a.action === "dock") await publish(env, d.sn, "charge_start", undefined, f);
    else throw new Error("Ukendt handling");
  }
  const did = { start: "starter klipningen", pause: "holder pause", continue: "fortsætter", dock: "kører hjem" }[a.action];
  return `🌱 ${targets.map((d) => d.name).join(" og ")} ${did}`;
}

export function describeAnth(a) {
  return { icon: "🌱", title: "Plæneklipper", lines: [{ start: "Start klipning", pause: "Pause", continue: "Fortsæt", dock: "Kør hjem til laderen" }[a.action] || a.action, a.name || "Alle klippere"], body: "" };
}
