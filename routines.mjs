// 🏡 Rutiner: ét ord, et klokkeslæt eller et IFTTT-link → flere ting på én gang.
// Lasse laver dem selv i appen. Hver rutine kører enten "spørg først" (kort/besked med Ja) eller "kør selv"
// (kun hvis han selv har valgt det for netop den rutine). Gemmes i KV "routines" – skrives kun når han gemmer.
import { allDevices, setDevice, findGroup, groupSet } from "./groups.mjs";
import { ecoConfigured, ecoControl } from "./ecovacs.mjs";
import { aqaraRunScene } from "./aqara.mjs";
import { melConfigured, melControl } from "./melcloud.mjs";
import { anthConfigured, anthControl } from "./anthbot.mjs";
import { safeEqual } from "./core.mjs";
import { offsetMin, toMin, toHm } from "./sol.mjs";

// Hvis …: det Fnug selv kan opdage. cd = hvor ofte samme regel højst må køre ("day" = én gang pr. dag)
export const EVENTS = {
  home_enter: { icon: "🏡", label: "Jeg kommer hjem", cd: 5 * 60e3 },
  home_leave: { icon: "👋", label: "Jeg tager hjemmefra", cd: 5 * 60e3 },
  sunset: { icon: "🌅", label: "Solnedgang", cd: "day" },
  sunrise: { icon: "🌄", label: "Solopgang", cd: "day" },
  cheap: { icon: "⚡", label: "Strømmen er billigst", cd: "day" },
  cam: { icon: "📷", label: "Kameraet ser bevægelse", cd: 15 * 60e3 },
  battery_low: { icon: "🪫", label: "Husbatteriet er under", unit: "%", def: 20, cd: "day" },
  battery_full: { icon: "🔋", label: "Husbatteriet er fuldt", cd: "day" },
  solar_high: { icon: "☀️", label: "Solcellerne giver over", unit: "kW", def: 3, cd: "day" },
  car_start: { icon: "🚗", label: "Bilen begynder at lade", cd: 30 * 60e3 },
  car_stop: { icon: "🔌", label: "Bilen er færdig med at lade", cd: 30 * 60e3 },
  steps_goal: { icon: "👟", label: "Jeg når mit skridtmål", cd: "day" },
  rain: { icon: "☔", label: "Det begynder at regne", cd: 3 * 3600e3 },
  parcel: { icon: "📦", label: "En pakke kommer i dag", cd: "day" },
  link: { icon: "🔗", label: "Link (IFTTT, MacroDroid, Google Home)", cd: 60e3 },
};

export const STEP_TYPES = ["lights_off", "group", "scene", "vacuum", "heat", "mower", "car_cheap", "ifttt", "notify", "tomorrow", "shop"];

export const DEFAULT_ROUTINES = [
  { id: "godnat", icon: "🌙", name: "Godnat", words: "godnat, sove, i seng", mode: "ask", on: true,
    when: { type: "time", at: "22:00", days: [] },
    steps: [{ t: "lights_off" }, { t: "car_cheap", until: "07:00" }, { t: "tomorrow" }] },
  { id: "hjemmefra", icon: "👋", name: "Jeg tager hjemmefra", words: "hjemmefra, går ud, ud af døren, tager afsted", mode: "ask", on: true,
    when: { type: "event", event: "home_leave", days: [] }, steps: [{ t: "lights_off" }, { t: "vacuum", action: "start" }] },
  { id: "kommerhjem", icon: "🏡", name: "Jeg kommer hjem", words: "kommer hjem, på vej hjem, kører hjem", mode: "ask", on: true,
    when: { type: "event", event: "home_enter", days: [] }, steps: [{ t: "vacuum", action: "home" }, { t: "shop" }] },
  { id: "bil", icon: "🚗", name: "Billig opladning om natten", words: "lad bilen billigt", mode: "auto", on: true,
    when: { type: "time", at: "21:30", days: [] }, steps: [{ t: "car_cheap", until: "07:00" }] },
];

const s = (v, n) => String(v ?? "").trim().slice(0, n);
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

function cleanStep(x) {
  const t = String(x && x.t);
  if (!STEP_TYPES.includes(t)) return null;
  if (t === "group") { const b = Math.round(Number(x.bri)); return s(x.group, 30) ? { t, group: s(x.group, 30), on: x.on !== false, ...(x.on !== false && x.bri != null && b >= 1 && b <= 100 ? { bri: b } : {}) } : null; }
  if (t === "scene") return s(x.id, 60) ? { t, id: s(x.id, 60), name: s(x.name, 40) } : null;
  if (t === "vacuum") return { t, action: x.action === "home" ? "home" : "start" };
  if (t === "heat") { const action = ["on", "off", "temp", "warmer", "cooler"].includes(x.action) ? x.action : "on"; const value = Number(x.value); return { t, action, ...(action === "temp" ? { value: isFinite(value) ? Math.max(10, Math.min(31, value)) : 21 } : action === "warmer" || action === "cooler" ? { value: isFinite(value) && value > 0 ? Math.min(5, value) : 1 } : {}) }; }
  if (t === "mower") return { t, action: ["start", "pause", "dock"].includes(x.action) ? x.action : "dock" };
  if (t === "car_cheap") return { t, until: HM.test(x.until) ? x.until : "07:00" };
  if (t === "ifttt") { const ev = s(x.event, 40).replace(/[^\w-]/g, ""); return ev ? { t, event: ev } : null; }
  if (t === "notify") return s(x.text, 160) ? { t, text: s(x.text, 160) } : null;
  return { t };
}

export function cleanRoutine(r, i = 0) {
  const name = s(r && r.name, 40);
  if (!name) return null;
  const id = (s(r.id, 30).toLowerCase().replace(/[^a-z0-9_-]/g, "") || "r" + Date.now().toString(36) + i);
  const w = r.when || {};
  const days = (Array.isArray(w.days) ? w.days : []).map(Number).filter((d) => d >= 0 && d <= 6).slice(0, 7);
  let when = { type: "manual" };
  if (w.type === "time" && HM.test(w.at)) when = { type: "time", at: w.at, days };
  else if (w.type === "event" && EVENTS[w.event]) {
    when = { type: "event", event: w.event, days };
    if (EVENTS[w.event].unit) when.value = Math.max(0, Math.min(w.event === "solar_high" ? 30 : 100, Number(w.value ?? EVENTS[w.event].def) || EVENTS[w.event].def));
    if (HM.test(w.from) && HM.test(w.to)) { when.from = w.from; when.to = w.to; }
  }
  const steps = (Array.isArray(r.steps) ? r.steps : []).map(cleanStep).filter(Boolean).slice(0, 12);
  if (!steps.length) return null;
  return { id, icon: s(r.icon, 4) || "✨", name, words: s(r.words, 120), mode: r.mode === "auto" ? "auto" : "ask", on: r.on !== false, when, steps };
}

export async function getRoutines(env) {
  try {
    const raw = await env.FNUG.get("routines");
    if (raw) return JSON.parse(raw);
  } catch {}
  return DEFAULT_ROUTINES.map((r) => ({ ...r }));
}

export async function saveRoutines(env, list) {
  if (!Array.isArray(list)) throw new Error("Forkert format");
  const clean = list.slice(0, 20).map(cleanRoutine).filter(Boolean);
  const seen = new Set();
  for (const r of clean) { while (seen.has(r.id)) r.id += "x"; seen.add(r.id); }
  await env.FNUG.put("routines", JSON.stringify(clean));
  return clean;
}

// Får et rum nyt navn, skal reglerne stadig finde det (de peger på navnet)
export async function renameGroups(env, before, after) {
  const map = new Map(before.map((g) => [g.name, (after.find((x) => x.id === g.id) || g).name]).filter(([a, b]) => a !== b));
  if (!map.size) return false;
  const list = await getRoutines(env); let hit = false;
  for (const r of list) for (const x of r.steps) if (x.t === "group" && map.has(x.group)) { x.group = map.get(x.group); hit = true; }
  if (hit) await saveRoutines(env, list);
  return hit;
}

const norm = (x) => String(x || "").toLowerCase().replace(/[^\wæøå ]/g, " ").replace(/\s+/g, " ").trim();
export function findRoutine(list, name) {
  const n = norm(name);
  if (!n) return null;
  const byId = list.find((r) => r.id === n || norm(r.name) === n);
  if (byId) return byId;
  for (const r of list) {
    const words = String(r.words || "").split(",").map(norm).filter(Boolean);
    if (words.some((w) => n.includes(w) || (w.length > 4 && w.includes(n)))) return r;
  }
  return list.find((r) => norm(r.name).includes(n) || n.includes(norm(r.name))) || null;
}

export function stepText(x, env = {}) {
  switch (x.t) {
    case "lights_off": return "💡 Sluk alle lys og stik der er tændt";
    case "group": return `💡 ${x.on ? "Tænd" : "Sluk"} ${x.group}${x.on && x.bri ? ` (${x.bri} %)` : ""}`;
    case "scene": return `✨ Aqara-scene: ${x.name || x.id}`;
    case "vacuum": return x.action === "home" ? "🧹 Send robotstøvsugeren hjem" : "🧹 Start robotstøvsugeren";
    case "heat": return { on: "🌡️ Tænd varmepumpen", off: "🌡️ Sluk varmepumpen", temp: `🌡️ Varmepumpen til ${x.value}°`, warmer: `🌡️ Varmepumpen ${x.value || 1}° op`, cooler: `🌡️ Varmepumpen ${x.value || 1}° ned` }[x.action];
    case "mower": return { start: "🌱 Start plæneklipperen", pause: "🌱 Pause plæneklipperen", dock: "🌱 Send plæneklipperen hjem" }[x.action];
    case "car_cheap": return `🚗 Bilen lader på den billigste strøm inden kl. ${x.until || "07:00"}`;
    case "ifttt": return `🔗 IFTTT: ${x.event}` + (env.IFTTT_KEY ? "" : " (mangler IFTTT-nøgle)");
    case "notify": return `💬 ${x.text}`;
    case "tomorrow": return "📅 Vis morgendagens første aftale";
    case "shop": return "🛒 Vis indkøbslisten";
  }
  return x.t;
}

// Trin der ikke kan køre (fx ingen støvsuger sat op) springes over i stedet for at fejle
function usable(x, env) {
  if (x.t === "vacuum") return ecoConfigured(env);
  if (x.t === "car_cheap") return !!env.GROWATT_APP_KEY;
  if (x.t === "heat") return melConfigured(env);
  if (x.t === "mower") return anthConfigured(env);
  return true;
}

export function describeRoutine(r, env = {}) {
  return { icon: r.icon, title: "Rutine: " + r.name, lines: r.steps.filter((x) => usable(x, env)).map((x) => stepText(x, env)), body: "" };
}

// deps: { carStatus, carCommand, carUntilMs, listEvents, tz, shopGet, fetch, allDevices, setDevice, findGroup, groupSet, ecoControl, aqaraRunScene }
export async function runRoutine(env, r, deps = {}) {
  if (!r || !Array.isArray(r.steps)) throw new Error("Ukendt rutine");
  const d = { allDevices, setDevice, findGroup, groupSet, ecoControl, aqaraRunScene, melControl, anthControl, fetch: (...a) => fetch(...a), ...deps };
  const done = [];
  for (const x of r.steps) {
    if (!usable(x, env)) continue;
    try {
      if (x.t === "lights_off") {
        const { items } = await d.allDevices(env);
        const on = items.filter((i) => i.on && i.online !== false);
        let n = 0;
        for (const i of on) { try { await d.setDevice(env, i, { on: false }); n++; } catch {} }
        done.push(on.length ? `💡 Slukkede ${n} af ${on.length}` : "💡 Alt var allerede slukket");
      } else if (x.t === "group") {
        const g = await d.findGroup(env, x.group);
        if (!g) throw new Error(`gruppen "${x.group}" findes ikke`);
        done.push(await d.groupSet(env, g, x.on, x.bri));
      } else if (x.t === "scene") {
        await d.aqaraRunScene(env, x.id);
        done.push(`✨ ${x.name || "Scene"} kørt`);
      } else if (x.t === "vacuum") {
        const v = await d.ecoControl(env, { action: x.action });
        done.push(`🧹 ${v.robot} ${v.did}`);
      } else if (x.t === "heat") {
        const h = await d.melControl(env, { action: x.action, value: x.value });
        done.push(`🌡️ ${h.name} ${h.did}`);
      } else if (x.t === "mower") {
        done.push(await d.anthControl(env, { action: x.action }));
      } else if (x.t === "car_cheap" && d.carStatus) {
        const st = await d.carStatus(env, {});
        if (!st.linked) continue;
        if (st.charging === true || st.mode === "cheap" || st.mode === "grid") done.push("🚗 Bilen er allerede sat til at lade");
        else done.push("🚗 " + (await d.carCommand(env, { mode: "cheap" }, d.carUntilMs(x.until || "07:00", d.tz))));
      } else if (x.t === "ifttt") {
        if (!env.IFTTT_KEY) throw new Error("læg IFTTT_KEY i Cloudflare");
        const res = await d.fetch(`https://maker.ifttt.com/trigger/${encodeURIComponent(x.event)}/with/key/${env.IFTTT_KEY}`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ value1: r.name }), signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error("IFTTT svarede " + res.status);
        done.push(`🔗 ${x.event} sendt til IFTTT`);
      } else if (x.t === "notify") {
        done.push(`💬 ${x.text}`);
      } else if (x.t === "tomorrow" && d.listEvents) {
        const ev = (await d.listEvents()).filter((e) => !e.error && String(e.start).length > 10);
        done.push(ev[0] ? `📅 I morgen: ${String(ev[0].start).slice(11, 16)} ${ev[0].title}` : "📅 Ingen aftaler i morgen – sov godt");
      } else if (x.t === "shop" && d.shopGet) {
        const items = (await d.shopGet(env)).filter((i) => !i.done).map((i) => i.text);
        done.push(items.length ? `🛒 Mangler: ${items.slice(0, 8).join(", ")}${items.length > 8 ? " …" : ""}` : "🛒 Indkøbslisten er tom");
      }
    } catch (e) {
      done.push(`⚠️ ${stepText(x, env).replace(/^\S+\s/, "")}: ${String(e.message || e).slice(0, 80)}`);
    }
  }
  return `${r.icon} ${r.name}\n` + (done.join("\n") || "Intet at gøre lige nu");
}

// Én rutine ad gangen fra et link/klokkeslæt: kør selv eller spørg med en besked
export async function triggerRoutine(env, r, deps, why) {
  if (r.mode === "auto") {
    const msg = await runRoutine(env, r, deps);
    const [title, ...rest] = msg.split("\n");
    return { title, body: rest.join("\n").slice(0, 600) || "Færdig", tag: "rt-" + r.id, url: "./" };
  }
  return { title: `${r.icon} ${r.name}?`, body: `${why} – tryk for at køre:\n` + r.steps.filter((x) => usable(x, env)).map((x) => stepText(x, env)).join("\n").slice(0, 500), tag: "rt-" + r.id, url: "./#rutine=" + r.id };
}

// "Og kun …": tidsrum (også hen over midnat) og ugedage
export function inWindow(when, hm, weekday) {
  if (when.days?.length && !when.days.includes(weekday)) return false;
  if (!when.from || !when.to) return true;
  return when.from <= when.to ? hm >= when.from && hm < when.to : hm >= when.from || hm < when.to;
}

export function whenText(when) {
  if (!when || when.type === "manual") return "Når du siger det";
  if (when.type === "time") return `Kl. ${when.at}`;
  const e = EVENTS[when.event];
  if (!e) return "?";
  return `${e.icon} ${e.label}${e.unit ? ` ${when.value ?? e.def} ${e.unit}` : ""}${when.from ? ` (kl. ${when.from}–${when.to})` : ""}`;
}

// Noget er sket → kør (eller spørg om) de regler, der lytter efter det. data.value bruges til grænser (batteri %, sol kW).
export async function fireEvent(env, event, { day, hm, weekday, value = null, now = Date.now() }, deps, list = null) {
  const msgs = [];
  for (const r of list || (await getRoutines(env))) {
    const w = r.when || {};
    if (!r.on || w.type !== "event" || w.event !== event || !inWindow(w, hm, weekday)) continue;
    if (event === "battery_low" && !(value != null && value <= (w.value ?? 20))) continue;
    if (event === "solar_high" && !(value != null && value >= (w.value ?? 3))) continue;
    const cd = EVENTS[event].cd, key = "rt:ev:" + r.id, last = await env.FNUG.get(key);
    if (cd === "day" ? last === day : last && now - Number(last) < cd) continue;
    await env.FNUG.put(key, cd === "day" ? day : String(now), { expirationTtl: 2 * 86400 });
    msgs.push(await triggerRoutine(env, r, deps, whenText(w)));
  }
  return msgs;
}

// Kigger efter det, reglerne lytter efter (kun det der bruges – sparer kald og KV).
// deps: { houseEnergy, fetchHourlyPrices, cheapestWindow, fetch, tz }
export async function eventsCron(env, { day, hm, weekday }, deps) {
  const list = await getRoutines(env);
  const used = new Set(list.filter((r) => r.on && r.when?.type === "event").map((r) => r.when.event));
  if (!used.size) return [];
  const fire = async (ev, value = null) => (used.has(ev) ? fireEvent(env, ev, { day, hm, weekday, value }, deps, list) : []);
  const out = [];
  const near = (t) => { const [h, m] = t.split(":").map(Number), [H, M] = hm.split(":").map(Number); const d = H * 60 + M - (h * 60 + m); return d >= 0 && d < 10; };
  const loc = async () => JSON.parse((await env.FNUG.get("home:loc")) || (await env.FNUG.get("loc:last")) || "null") || (env.HOME_LAT ? { lat: env.HOME_LAT, lon: env.HOME_LON } : null);
  const get = deps.fetch || ((...a) => fetch(...a));
  // ☀️ / 🔋 husets energi
  if ((used.has("battery_low") || used.has("battery_full") || used.has("solar_high")) && env.GROWATT_API_TOKEN && deps.houseEnergy) {
    try {
      const e = await deps.houseEnergy(env);
      if (e.battery_pct != null) out.push(...(await fire("battery_low", e.battery_pct)));
      if ((e.battery_pct || 0) >= 99) out.push(...(await fire("battery_full")));
      if (e.solar_kw != null) out.push(...(await fire("solar_high", e.solar_kw)));
    } catch {}
  }
  // 🚗 bilen starter/stopper (ladeloggens session findes mens den lader)
  if (used.has("car_start") || used.has("car_stop")) {
    const now = !!(await env.FNUG.get("ev:session"));
    const prev = (await env.FNUG.get("trg:car")) === "1";
    if (now !== prev) {
      await env.FNUG.put("trg:car", now ? "1" : "0");
      out.push(...(await fire(now ? "car_start" : "car_stop")));
    }
  }
  // 👟 skridtmål
  if (used.has("steps_goal")) {
    try { const h = JSON.parse((await env.FNUG.get("health:" + day)) || "null"); if (h && h.steps >= Number(env.STEP_GOAL || 8000)) out.push(...(await fire("steps_goal"))); } catch {}
  }
  // ⚡ dagens billigste 2 timer (07–23) starter
  if (used.has("cheap") && deps.fetchHourlyPrices && deps.cheapestWindow) {
    try {
      const tz = deps.tz || "Europe/Copenhagen";
      const ld = (t) => new Intl.DateTimeFormat("sv-SE", { timeZone: tz }).format(new Date(t));
      const lhm = (t) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(t));
      const today = (await deps.fetchHourlyPrices(env)).filter((h) => ld(h.t) === day && lhm(h.t) >= "07:00" && lhm(h.t) <= "21:00");
      const w = deps.cheapestWindow(today, 2);
      if (w && near(lhm(w.start))) out.push(...(await fire("cheap")));
    } catch {}
  }
  // 🌅 sol op/ned (hentes én gang om dagen)
  if (used.has("sunset") || used.has("sunrise")) {
    try {
      let sun = JSON.parse((await env.FNUG.get("sun:" + day)) || "null");
      const l = sun ? null : await loc();
      if (!sun && l) {
        const r = await get(`https://api.open-meteo.com/v1/forecast?latitude=${l.lat}&longitude=${l.lon}&daily=sunrise,sunset&forecast_days=1&timezone=auto`, { signal: AbortSignal.timeout(8000) });
        const j = await r.json(), d = j.daily || {};
        sun = { rise: String(d.sunrise?.[0] || "").slice(11, 16), set: String(d.sunset?.[0] || "").slice(11, 16) };
        // Solen kommer i husets lokale tid – reglerne kører i Fnugs tidszone (fx Færøerne, mens huset står i Danmark)
        const off = Number(j.utc_offset_seconds) / 60, here = offsetMin(Date.now(), deps.tz || env.TIMEZONE || "Atlantic/Faroe");
        if (j.utc_offset_seconds != null && off !== here) for (const k of ["rise", "set"]) if (sun[k]) sun[k] = toHm(toMin(sun[k]) + here - off);
        await env.FNUG.put("sun:" + day, JSON.stringify(sun), { expirationTtl: 2 * 86400 });
      }
      if (sun?.rise && near(sun.rise)) out.push(...(await fire("sunrise")));
      if (sun?.set && near(sun.set)) out.push(...(await fire("sunset")));
    } catch {}
  }
  // ☔ regn inden for 30 min (og tørt lige nu)
  if (used.has("rain")) {
    try {
      const l = await loc();
      if (l) {
        const r = await get(`https://api.open-meteo.com/v1/forecast?latitude=${l.lat}&longitude=${l.lon}&minutely_15=precipitation&forecast_minutely_15=3&past_minutely_15=1&timezone=UTC`, { signal: AbortSignal.timeout(8000) });
        const p = ((await r.json()).minutely_15 || {}).precipitation || [];
        if (p.length >= 3 && p[0] <= 0.05 && p.slice(1).some((x) => x >= 0.3)) out.push(...(await fire("rain")));
      }
    } catch {}
  }
  return out;
}

// Klokkeslæt: kører én gang pr. dag inden for 10 min efter tidspunktet (cron hvert 5. min)
export async function routineCron(env, { day, hm, weekday }, deps) {
  const list = await getRoutines(env);
  const msgs = [];
  for (const r of list) {
    if (!r.on || r.when?.type !== "time") continue;
    if (r.when.days?.length && !r.when.days.includes(weekday)) continue;
    const [h, m] = r.when.at.split(":").map(Number);
    const [H, M] = hm.split(":").map(Number);
    const diff = H * 60 + M - (h * 60 + m);
    if (diff < 0 || diff >= 10) continue;
    const key = `rt:ran:${r.id}`;
    if ((await env.FNUG.get(key)) === day) continue;
    await env.FNUG.put(key, day, { expirationTtl: 2 * 86400 });
    msgs.push(await triggerRoutine(env, r, deps, `Klokken er ${r.when.at}`));
  }
  return msgs;
}

// IFTTT/MacroDroid/Google Home: hemmelig nøgle i adressen (ikke app-koden), højst én gang i minuttet pr. rutine
export async function hookKey(env, rotate = false) {
  let k = await env.FNUG.get("rthook:key");
  if (!k || rotate) {
    k = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
    await env.FNUG.put("rthook:key", k);
  }
  return k;
}
export async function routineHook(env, id, key, deps) {
  const want = await env.FNUG.get("rthook:key");
  if (!want || !key || !safeEqual(key, want)) return { status: 403, text: "nej" };
  const r = (await getRoutines(env)).find((x) => x.id === id);
  if (!r) return { status: 404, text: "ukendt rutine" };
  if (!r.on) return { status: 200, text: "rutinen er slået fra" };
  const last = Number(await env.FNUG.get("rt:last:" + r.id)) || 0;
  if (Date.now() - last < 60e3) return { status: 429, text: "vent lidt" };
  await env.FNUG.put("rt:last:" + r.id, String(Date.now()), { expirationTtl: 3600 });
  return { status: 200, text: "ok", msg: await triggerRoutine(env, r, deps, "Udløst via link") };
}
