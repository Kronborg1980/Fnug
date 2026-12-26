// 🛒 Indkøbsliste + "hvor er det billigst?" ud fra ugens tilbud (eTilbudsavis/Tjek – Netto, Rema, Lidl, Føtex, Bilka, Coop 365, Meny …).
// OBS: Tjek har kun TILBUD – ikke alle hyldepriser. Varer uden tilbud vises som "ikke på tilbud".
// Listen gemmes i KV "shop:list" (skrives kun når den ændres). Område: "shop:area" {lat,lon,name} – ellers telefonens placering.
import { liteJSON } from "./news.mjs";

const TJEK = "https://api.etilbudsavis.dk/v2/offers/search";

export async function shopGet(env) {
  try { return JSON.parse((await env.FNUG.get("shop:list")) || "[]"); } catch { return []; }
}
export async function shopSave(env, items) {
  if (!Array.isArray(items)) throw new Error("Forkert format");
  const clean = items.slice(0, 60).map((x, i) => ({ id: String(x.id || Date.now().toString(36) + i).slice(0, 20), text: String(x.text || "").trim().slice(0, 60), done: !!x.done })).filter((x) => x.text);
  await env.FNUG.put("shop:list", JSON.stringify(clean));
  return clean;
}
export async function shopAdd(env, texts) {
  const list = await shopGet(env);
  const have = new Set(list.map((x) => x.text.toLowerCase()));
  const add = (Array.isArray(texts) ? texts : String(texts || "").split(/,|\n| og /)).map((t) => String(t).trim()).filter((t) => t && !have.has(t.toLowerCase()));
  add.forEach((t, i) => list.push({ id: Date.now().toString(36) + i, text: t.slice(0, 60), done: false }));
  return { list: await shopSave(env, list), added: add };
}
// eTilbudsavis har kun danske butikker. Er du fx på Færøerne, bruges hjemmet i stedet for din placering.
export const inDenmark = (lat, lon) => lat >= 54.5 && lat <= 57.8 && lon >= 8 && lon <= 15.3;
export async function shopArea(env) {
  try {
    const a = JSON.parse((await env.FNUG.get("shop:area")) || "null");
    if (a && a.lat) return a;
  } catch {}
  const read = async (k) => { try { return JSON.parse((await env.FNUG.get(k)) || "null"); } catch { return null; } };
  const loc = await read("loc:last");
  if (loc && loc.lat && inDenmark(Number(loc.lat), Number(loc.lon))) return { lat: Number(loc.lat), lon: Number(loc.lon), name: "din placering" };
  const home = await read("home:loc");
  if (home && home.lat) return { lat: Number(home.lat), lon: Number(home.lon), name: "hjemme" };
  if (env.HOME_LAT) return { lat: Number(env.HOME_LAT), lon: Number(env.HOME_LON), name: "hjemme" };
  if (loc && loc.lat) return { lat: Number(loc.lat), lon: Number(loc.lon), name: "din placering" };
  return null;
}
export async function setShopArea(env, a) {
  if (!a || !Number.isFinite(Number(a.lat))) { await env.FNUG.delete("shop:area"); return { ok: true }; }
  await env.FNUG.put("shop:area", JSON.stringify({ lat: Number(a.lat), lon: Number(a.lon), name: String(a.name || "").slice(0, 40) }));
  return { ok: true };
}

// Ugens tilbud for én vare i området
export async function searchOffers(area, query, fetchImpl = fetch) {
  const u = `${TJEK}?r_lat=${area.lat}&r_lng=${area.lon}&r_radius=${area.radius || 20000}&r_locale=da_DK&api_av=0.3.0&query=${encodeURIComponent(query)}&offset=0&limit=14`;
  const r = await fetchImpl(u, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error("Tilbud: HTTP " + r.status);
  const list = await r.json();
  const now = Date.now();
  return (Array.isArray(list) ? list : []).filter((o) => !o.run_till || Date.parse(o.run_till) > now).map((o) => ({
    store: (o.branding && o.branding.name) || (o.dealer && o.dealer.name) || "Ukendt butik",
    title: String(o.heading || "").slice(0, 70),
    price: Number(o.pricing && o.pricing.price),
    pre: o.pricing && o.pricing.pre_price ? Number(o.pricing.pre_price) : null,
    size: o.quantity && o.quantity.size && o.quantity.unit ? `${o.quantity.size.from}${o.quantity.size.to && o.quantity.size.to !== o.quantity.size.from ? "–" + o.quantity.size.to : ""} ${o.quantity.unit.symbol || ""}`.trim() : "",
    till: o.run_till ? String(o.run_till).slice(0, 10) : "",
  })).filter((o) => o.price > 0);
}

// Vælg det bedste tilbud pr. vare og lav en plan: én butik eller højst to
export function makePlan(items, picks) {
  const stores = {};
  for (const it of items) for (const o of picks[it] || []) {
    const s = (stores[o.store] = stores[o.store] || {});
    if (!s[it] || o.price < s[it].price) s[it] = o;
  }
  const names = Object.keys(stores);
  const score = (set) => {
    let found = 0, sum = 0; const by = {};
    for (const it of items) {
      let best = null, where = null;
      for (const n of set) { const o = stores[n][it]; if (o && (!best || o.price < best.price)) { best = o; where = n; } }
      if (best) { found++; sum += best.price; (by[where] = by[where] || []).push({ item: it, ...best }); }
    }
    return { stores: set, found, sum: Math.round(sum * 100) / 100, by };
  };
  const better = (a, b) => a.found !== b.found ? a.found > b.found : a.sum < b.sum;
  let one = null;
  for (const n of names) { const sc = score([n]); if (!one || better(sc, one)) one = sc; }
  let two = null;
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) { const sc = score([names[i], names[j]]); if (!two || better(sc, two)) two = sc; }
  if (two && one && !(two.found > one.found || one.sum - two.sum >= 15)) two = null; // kun hvis det er besværet værd
  const missing = items.filter((it) => !(picks[it] || []).length);
  return { one, two, missing };
}

export async function shopCompare(env, deps = {}) {
  const fetchImpl = deps.fetch || fetch;
  const list = (await shopGet(env)).filter((x) => !x.done);
  if (!list.length) return { empty: true };
  const area = await shopArea(env);
  if (!area) return { error: "Jeg ved ikke hvor du handler – vælg et område i indkøbslisten" };
  const items = list.slice(0, 25).map((x) => x.text);
  const raw = {};
  await Promise.all(items.map(async (it) => { raw[it] = await searchOffers(area, it, fetchImpl).catch(() => []); }));
  if (!Object.values(raw).some((x) => x.length)) return { area: area.name, items, plan: { one: null, two: null, missing: items }, note: "Ingen tilbud fundet i området (tilbudsaviserne dækker kun Danmark)." };
  // AI'en vælger hvilke tilbud der faktisk ER varen (søgningen er bred: "mælk" giver også chokolademælk)
  let picks = {};
  try {
    const ask = items.map((it, n) => `${n}. "${it}": ` + raw[it].map((o, k) => `[${k}] ${o.store}: ${o.title}${o.size ? " (" + o.size + ")" : ""} ${o.price} kr`).join(" | ")).join("\n");
    const j = await (deps.liteJSON || liteJSON)(env, `Til en indkøbsliste: vælg for hver vare de tilbud, der rent faktisk er den vare (ikke noget andet, der bare ligner). Vælg gerne flere butikker.\n${ask}\nSvar KUN med JSON: {"m":{"0":[0,2],"1":[]}}`, 900);
    items.forEach((it, n) => { picks[it] = ((j.m || {})[n] || []).map((k) => raw[it][k]).filter(Boolean); });
  } catch { items.forEach((it) => { const w = it.toLowerCase().split(" ")[0]; picks[it] = raw[it].filter((o) => o.title.toLowerCase().includes(w)); }); }
  return { area: area.name, items, plan: makePlan(items, picks), note: "Priserne er ugens tilbud fra tilbudsaviserne – varer uden tilbud kan du købe hvor du handler." };
}

// Butikker i nærheden (til "du er ved Netto – husk …" på telefonen)
export async function nearbyStores(env, fetchImpl = fetch) {
  const area = await shopArea(env);
  if (!area) return [];
  const r = await fetchImpl(`https://api.etilbudsavis.dk/v2/stores?r_lat=${area.lat}&r_lng=${area.lon}&r_radius=15000&limit=60&order_by=distance`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
  if (!r.ok) return [];
  const list = await r.json();
  return (Array.isArray(list) ? list : []).map((x) => ({
    id: String(x.id).slice(0, 40),
    name: (x.branding && x.branding.name) || (x.dealer && x.dealer.name) || "Butik",
    lat: Number(x.latitude), lon: Number(x.longitude),
    street: String(x.street || "").slice(0, 60),
  })).filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lon)).slice(0, 60);
}
