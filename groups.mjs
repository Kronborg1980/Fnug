// Lasses egne grupper af lys og stik (fx "Stuen", "Godnat"). Gemmes i KV "devgroups" – skrives kun når han gemmer.
import { lightsPanel, setLight } from "./lights.mjs";
import { aqaraSwitches, aqaraSet, aqaraConfigured, aqaraSceneList } from "./aqara.mjs";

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
  })).filter((g) => g.name);
  await env.FNUG.put("devgroups", JSON.stringify(clean));
  return clean;
}

// Alle enheder fra Govee + Aqara, med forklaring på dem der ikke kan styres
export async function allDevices(env, logError = () => {}) {
  const [g, a] = await Promise.all([
    env.GOVEE_API_KEY ? lightsPanel(env).catch((e) => (logError(env, "lights", e), { error: e.message })) : null,
    aqaraConfigured(env) && (await env.FNUG.get("aqara:token")) ? aqaraSwitches(env).catch((e) => (logError(env, "aqara", e), { error: e.message })) : null,
  ]);
  const items = [...((g && g.items) || []), ...((a && a.items) || [])].map((d) => ({ ...d, key: devKey(d) }));
  const hidden = [...((g && g.hidden) || []).map((h) => ({ ...h, kind: "govee" })), ...((a && a.hidden) || []).map((h) => ({ ...h, kind: "aqara" }))];
  const errors = [g && g.error && "Govee: " + g.error, a && a.error && "Aqara: " + a.error].filter(Boolean);
  if (a && a.error && a.items) logError(env, "aqara", a.error);
  const scenes = a && !a.error ? await aqaraSceneList(env) : [];
  const stats = { govee: g && !g.error ? g.total : null, aqara: a && !a.error ? a.total : null, goveeOn: !!env.GOVEE_API_KEY, aqaraOn: !!a };
  return { items, hidden, errors, stats, scenes };
}

export async function setDevice(env, d, patch) {
  return d.kind === "aqara" ? aqaraSet(env, { id: d.id, res: d.res, ...patch }) : setLight(env, { id: d.id, sku: d.sku, ...patch });
}

const norm = (s) => String(s || "").toLowerCase().trim().replace(/(en|et|n)$/, "");
export async function findGroup(env, name) {
  const q = norm(name);
  if (!q) return null;
  return (await getGroups(env)).find((g) => norm(g.name) === q) || null;
}
export async function groupSet(env, group, on) {
  const { items } = await allDevices(env);
  const targets = items.filter((d) => group.members.includes(d.key));
  if (!targets.length) throw new Error(`Gruppen "${group.name}" har ingen enheder, der kan styres`);
  await Promise.all(targets.map((d) => setDevice(env, d, { on })));
  return `💡 ${group.name}: ${targets.length} ${targets.length === 1 ? "enhed" : "enheder"} ${on ? "tændt" : "slukket"}`;
}
