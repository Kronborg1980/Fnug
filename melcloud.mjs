// 🌡️ Mitsubishi varmepumpe via MELCloud (samme adgang som MELCloud-appen – uofficiel, men brugt af mange i årevis).
// Login: MELCLOUD_EMAIL + MELCLOUD_PASSWORD som Secrets i Cloudflare. Sessionsnøglen gemmes krypteret i KV "mel:token"
// og skrives kun ved nyt login. Styring (tænd/sluk/temperatur) kræver altid Lasses Ja.
import { seal, unseal } from "./core.mjs";

const BASE = "https://app.melcloud.com/Mitsubishi.Wifi.Client";
export const melConfigured = (env) => !!(env.MELCLOUD_EMAIL && env.MELCLOUD_PASSWORD);
const MODES = { 1: "varme", 2: "affugt", 3: "køl", 7: "blæser", 8: "auto" };
const MODE_IN = { varme: 1, heat: 1, affugt: 2, dry: 2, køl: 3, cool: 3, blæser: 7, fan: 7, auto: 8 };

const hdr = (key) => ({
  "Accept": "application/json", "Content-Type": "application/json",
  "X-MitsContextKey": key, "X-Requested-With": "XMLHttpRequest", "Cookie": "policyaccepted=true",
});

async function login(env, f) {
  const r = await f(`${BASE}/Login/ClientLogin`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ Email: env.MELCLOUD_EMAIL, Password: env.MELCLOUD_PASSWORD, Language: 0, AppVersion: "1.19.1.1", Persist: true, CaptchaResponse: null }),
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw new Error("MELCloud svarede " + r.status);
  const j = await r.json();
  const key = j?.LoginData?.ContextKey;
  if (!key) throw new Error(j?.ErrorId === 1 ? "MELCloud: forkert e-mail eller kodeord" : "MELCloud-login fejlede");
  await env.FNUG.put("mel:token", await seal(env, key));
  return key;
}

async function api(env, path, { method = "GET", body } = {}, f = fetch) {
  if (!melConfigured(env)) throw new Error("Varmepumpen er ikke sat op endnu (MELCLOUD_EMAIL/MELCLOUD_PASSWORD mangler i Cloudflare)");
  let key = await unseal(env, await env.FNUG.get("mel:token"));
  for (let i = 0; i < 2; i++) {
    if (!key) key = await login(env, f);
    const r = await f(BASE + path, { method, headers: hdr(key), body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(12000) });
    if (r.status === 401 || r.status === 403) { key = null; continue; }
    if (r.status === 429) throw new Error("MELCloud vil have en pause – prøv igen om lidt");
    if (!r.ok) throw new Error("MELCloud svarede " + r.status);
    return r.json();
  }
  throw new Error("MELCloud afviste login");
}

function flatten(entries) {
  const out = [], seen = new Set();
  const add = (list) => (list || []).forEach((d) => { if (!seen.has(d.DeviceID)) { seen.add(d.DeviceID); out.push(d); } });
  for (const e of entries || []) {
    const s = e.Structure || {};
    add(s.Devices);
    (s.Areas || []).forEach((a) => add(a.Devices));
    (s.Floors || []).forEach((fl) => { add(fl.Devices); (fl.Areas || []).forEach((a) => add(a.Devices)); });
  }
  return out;
}

export function melShape(d) {
  const s = d.Device || {};
  const atw = s.DeviceType === 1;
  return {
    id: d.DeviceID, building: d.BuildingID, name: String(d.DeviceName || "Varmepumpe").slice(0, 40), kind: atw ? "luft/vand" : "luft/luft",
    on: !!s.Power, offline: !!s.Offline,
    mode: atw ? null : MODES[s.OperationMode] || null,
    room: s.RoomTemperature ?? s.RoomTemperatureZone1 ?? null,
    target: atw ? s.SetTemperatureZone1 ?? null : s.SetTemperature ?? null,
    outdoor: s.OutdoorTemperature ?? null,
    tank: atw ? s.TankWaterTemperature ?? null : null,
  };
}

export async function melList(env, f = fetch) {
  return flatten(await api(env, "/User/ListDevices", {}, f)).map(melShape);
}

export function melText(d) {
  if (d.offline) return `${d.name}: offline`;
  const t = (x) => (x == null ? "?" : String(Math.round(x * 10) / 10).replace(".", ",") + "°");
  return `${d.name}: ${d.on ? "tændt" : "slukket"}${d.mode ? " (" + d.mode + ")" : ""} · inde ${t(d.room)}, sat til ${t(d.target)}${d.outdoor != null ? " · ude " + t(d.outdoor) : ""}${d.tank != null ? " · vand " + t(d.tank) : ""}`;
}

const pick = (list, name) => {
  if (!list.length) throw new Error("Fandt ingen varmepumpe i MELCloud");
  const n = String(name || "").toLowerCase().trim();
  return (n && list.find((d) => d.name.toLowerCase().includes(n))) || list[0];
};

// a = { name?, action: "on"|"off"|"temp"|"warmer"|"cooler"|"mode", value? }
export async function melControl(env, a, f = fetch) {
  const d = pick(await melList(env, f), a.name);
  const st = await api(env, `/Device/Get?id=${d.id}&buildingID=${d.building}`, {}, f);
  const atw = st.DeviceType === 1;
  let flags = 0n; // BigInt: luft/vand-flagene er større end 32 bit
  const flag = (x) => { flags |= BigInt(x); };
  const cur = atw ? st.SetTemperatureZone1 : st.SetTemperature;
  const setT = (v) => {
    const t = Math.max(10, Math.min(atw ? 30 : 31, Math.round(Number(v) * 2) / 2));
    if (atw) { st.SetTemperatureZone1 = t; flag(0x200000080); } else { st.SetTemperature = t; flag(0x04); }
    return t;
  };
  let did;
  if (a.action === "on" || a.action === "off") { st.Power = a.action === "on"; flag(0x01); did = a.action === "on" ? "tændt" : "slukket"; }
  else if (a.action === "temp") { if (!isFinite(a.value)) throw new Error("Mangler temperatur"); did = `sat til ${setT(a.value)}°`; }
  else if (a.action === "warmer" || a.action === "cooler") { did = `sat til ${setT((cur ?? 21) + (a.action === "warmer" ? 1 : -1) * (Number(a.value) || 1))}°`; }
  else if (a.action === "mode" && !atw) {
    const m = MODE_IN[String(a.value || "").toLowerCase()];
    if (!m) throw new Error("Kender ikke den tilstand – vælg varme, køl, affugt, blæser eller auto");
    st.OperationMode = m; flag(0x02); did = "sat til " + MODES[m];
  } else throw new Error("Ukendt handling");
  if ((a.action === "temp" || a.action === "warmer" || a.action === "cooler") && !st.Power) { st.Power = true; flag(0x01); }
  st.EffectiveFlags = Number(flags);
  st.HasPendingCommand = true;
  await api(env, `/Device/${atw ? "SetAtw" : "SetAta"}`, { method: "POST", body: st }, f);
  return { name: d.name, did };
}

export function describeMel(a) {
  const what = { on: "Tænd", off: "Sluk", temp: `Sæt til ${String(a.value).replace(".", ",")}°`, warmer: `${Number(a.value) || 1}° varmere`, cooler: `${Number(a.value) || 1}° koldere`, mode: `Skift til ${a.value}` }[a.action] || a.action;
  return { icon: "🌡️", title: "Varmepumpe", lines: [what, a.name || "MELCloud"], body: "" };
}
