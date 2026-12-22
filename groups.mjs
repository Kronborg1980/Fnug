// Lasses egne grupper af lys og stik (fx "Stuen", "Godnat"). Gemmes i KV "devgroups" – skrives kun når han gemmer.
import { lightsPanel, listLights, setLight } from "./lights.mjs";
import { aqaraSwitches, aqaraSet, aqaraConfigured, aqaraSceneList } from "./aqara.mjs";
import { tuyaConfigured, tuyaDevices, tuyaSet } from "./tuya.mjs";
import { eweConnected, eweDevices, eweSet } from "./ewelink.mjs";
import { wizDevices, wizLamps, wizSet } from "./wiz.mjs";
import { ROLES, guessRole } from "./tryghed.mjs";

export const devKey = (d) => [d.kind, d.id, d.res || ""].join(":");

export async function getGroups(env) {
  try { return JSON.parse((await env.FNUG.get("devgroups")) || "[]"); } catch { return []; }
}
export async function saveGroups(env, groups) {
  if (!Array.isArray(groups)) throw new Error("Forkert format");
  const clean = groups.slice(0, 20).map((g, i) => ({
    id: String(g.id || "g" + Date.now() + i).slice(0, 30),
    name: String(g.name || "").trim().slice(0, 30),
    members: [...new Set((Array.isArray(g.members) ? g.members : []).map(String))].slice(0, 40).map((m) => m.slice(0, 120)),
    ...(ROLES.includes(g.type) ? { type: g.type } : {}), // rum-type (stue, køkken …) – uden den gættes ud fra navnet
  })).filter((g) => g.name);
  await env.FNUG.put("devgroups", JSON.stringify(clean));
  return clean;
}

// Alle enheder fra Govee + Aqara + Tuya (Spectrum, LDV, Nedis) + eWeLink + WiZ, med forklaring på dem der ikke kan styres
export async function allDevices(env, logError = () => {}) {
  const [g, a, t, w, z] = await Promise.all([
    env.GOVEE_API_KEY ? lightsPanel(env).catch((e) => (logError(env, "lights", e), { error: e.message })) : null,
    aqaraConfigured(env) && (await env.FNUG.get("aqara:token")) ? aqaraSwitches(env).catch((e) => (logError(env, "aqara", e), { error: e.message })) : null,
    tuyaConfigured(env) ? tuyaDevices(env).catch((e) => (logError(env, "lights", e), { error: e.message })) : null,
    (await eweConnected(env)) ? eweDevices(env).catch((e) => (logError(env, "lights", e), { error: e.message })) : null,
    wizDevices(env).catch((e) => (logError(env, "lights", e), { items: [], total: 0 })),
  ]);
  const items = applyNames([...((g && g.items) || []), ...((a && a.items) || []), ...((t && t.items) || []), ...((w && w.items) || []), ...z.items].map((d) => ({ ...d, key: devKey(d) })), await getNames(env));
  const hidden = [...((g && g.hidden) || []).map((h) => ({ ...h, kind: "govee" })), ...((a && a.hidden) || []).map((h) => ({ ...h, kind: "aqara" })), ...((t && t.hidden) || []).map((h) => ({ ...h, kind: "tuya" })), ...((w && w.hidden) || []).map((h) => ({ ...h, kind: "ewe" }))];
  const errors = [g && g.error && "Govee: " + g.error, a && a.error && "Aqara: " + a.error, t && t.error, w && w.error].filter(Boolean);
  if (a && a.error && a.items) logError(env, "aqara", a.error);
  const scenes = a && !a.error ? await aqaraSceneList(env) : [];
  const stats = { govee: g && !g.error ? g.total : null, aqara: a && !a.error ? a.total : null, goveeOn: !!env.GOVEE_API_KEY, aqaraOn: !!a, tuya: t && !t.error ? t.total : null, tuyaOn: !!t, ewe: w && !w.error ? w.total : null, eweOn: !!w, wiz: z.total || null, wizOn: z.total > 0, wizBox: !!z.box };
  return { items, hidden, errors, stats, scenes };
}

export async function setDevice(env, d, patch) {
  if (d.kind === "wiz") return wizSet(env, { id: d.id, ...patch });
  if (d.kind === "ewe") return eweSet(env, { id: d.id, res: d.res, ...patch });
  if (d.kind === "tuya") return tuyaSet(env, { id: d.id, res: d.res, ...patch });
  return d.kind === "aqara" ? aqaraSet(env, { id: d.id, res: d.res, ...patch }) : setLight(env, { id: d.id, sku: d.sku, ...patch });
}

export const withTypes = (groups) => groups.map((g) => ({ ...g, type: g.type || guessRole(g.name) }));

// "govee:AA:BB:" / "aqara:lumi.1:4.1.85" → det, der skal til for at styre lampen. Govee kræver modelnummer (ét opslag for alle).
export function parseKey(key) {
  const k = String(key), i = k.indexOf(":"), kind = k.slice(0, i), rest = k.slice(i + 1);
  if (kind === "govee") return { kind, id: rest.replace(/:$/, ""), res: "" };
  if (kind === "aqara" || kind === "tuya" || kind === "ewe" || kind === "wiz") { const j = rest.indexOf(":"); return j > 0 ? { kind, id: rest.slice(0, j), res: rest.slice(j + 1) } : null; }
  return null;
}
// Lasses egne navne på lamper: KV "devnames" { nøgle: navn }. To lamper med samme navn får et nummer, så man kan kende dem.
export async function getNames(env) { try { return JSON.parse((await env.FNUG.get("devnames")) || "{}"); } catch { return {}; } }
export async function saveName(env, key, name) {
  if (!parseKey(key)) throw new Error("Kender ikke lampen");
  const all = await getNames(env), n = String(name || "").trim().slice(0, 40);
  if (n) all[String(key)] = n; else delete all[String(key)];
  await env.FNUG.put("devnames", JSON.stringify(all));
  return all;
}
export function applyNames(items, names) {
  const out = items.map((d) => ({ ...d, name: names[d.key] || d.name, ...(names[d.key] ? { orig: d.name } : {}) })), by = new Map();
  for (const d of out) { const k = String(d.name).toLowerCase(); by.set(k, [...(by.get(k) || []), d]); }
  for (const l of by.values()) if (l.length > 1) [...l].sort((a, b) => (a.key < b.key ? -1 : 1)).forEach((d, i) => { d.orig = d.orig || d.name; d.name = `${d.name} ${i + 1}`; });
  return out;
}
const plain = (d) => (d.kind === "wiz" ? d : { ...d, name: { tuya: "Tuya-lys", ewe: "eWeLink" }[d.kind] || "Aqara", dim: d.res === "switch_led" });
export async function resolveKeys(env, keys) {
  let list = keys.map(parseKey).filter(Boolean);
  if (list.some((d) => d.kind === "wiz")) { const z = await wizLamps(env); list = list.map((d) => { const l = d.kind === "wiz" && z.find((x) => x.id === d.id); return d.kind !== "wiz" ? d : l ? { ...d, name: l.name, dim: l.dim } : null; }).filter(Boolean); }
  if (!list.some((d) => d.kind === "govee")) return list.map(plain);
  const all = env.GOVEE_API_KEY ? await listLights(env) : [];
  return list.map((d) => {
    if (d.kind !== "govee") return plain(d);
    const g = all.find((x) => x.device === d.id);
    return g && { ...d, sku: g.sku, name: g.deviceName || g.sku, dim: (g.capabilities || []).some((c) => c.instance === "brightness") };
  }).filter(Boolean);
}
// Mange lamper på én gang – højst 5 ad gangen. Lamper uden dæmper tændes bare.
export async function setMany(env, list, patch, set = setDevice) {
  const fail = []; let ok = 0, next = 0;
  await Promise.all(Array.from({ length: Math.min(5, list.length) }, async () => {
    while (next < list.length) {
      const d = list[next++], p = { ...patch };
      if (p.bri !== undefined && !d.dim) { delete p.bri; if (p.on === undefined) p.on = true; }
      try { await set(env, d, p); ok++; } catch { fail.push(d.name || d.id); }
    }
  }));
  return { ok, fail };
}

const norm = (s) => String(s || "").toLowerCase().trim().replace(/(en|et|n)$/, "");
export async function findGroup(env, name) {
  const q = norm(name);
  if (!q) return null;
  return (await getGroups(env)).find((g) => norm(g.name) === q) || null;
}
export async function groupSet(env, group, on, bri) {
  const targets = await resolveKeys(env, group.members);
  if (!targets.length) throw new Error(`Gruppen "${group.name}" har ingen enheder, der kan styres`);
  const r = await setMany(env, targets, on && bri ? { on: true, bri } : { on });
  if (!r.ok) throw new Error(`${group.name} svarer ikke lige nu`);
  return `💡 ${group.name}: ${r.ok} ${r.ok === 1 ? "enhed" : "enheder"} ${on ? "tændt" + (bri ? ` (${bri} %)` : "") : "slukket"}${r.fail.length ? ` · svarer ikke: ${r.fail.join(", ")}` : ""}`;
}
