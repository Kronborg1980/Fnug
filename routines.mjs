// 🏡 Rutiner: ét ord, et klokkeslæt eller et IFTTT-link → flere ting på én gang.
// Lasse laver dem selv i appen. Hver rutine kører enten "spørg først" (kort/besked med Ja) eller "kør selv"
// (kun hvis han selv har valgt det for netop den rutine). Gemmes i KV "routines" – skrives kun når han gemmer.
import { allDevices, setDevice, findGroup, groupSet } from "./groups.mjs";
import { ecoConfigured, ecoControl } from "./ecovacs.mjs";
import { aqaraRunScene } from "./aqara.mjs";

export const STEP_TYPES = ["lights_off", "group", "scene", "vacuum", "car_cheap", "ifttt", "notify", "tomorrow", "shop"];

export const DEFAULT_ROUTINES = [
  { id: "godnat", icon: "🌙", name: "Godnat", words: "godnat, sove, i seng", mode: "ask", on: true,
    when: { type: "time", at: "22:00", days: [] },
    steps: [{ t: "lights_off" }, { t: "car_cheap", until: "07:00" }, { t: "tomorrow" }] },
  { id: "hjemmefra", icon: "👋", name: "Jeg tager hjemmefra", words: "hjemmefra, går ud, ud af døren, tager afsted", mode: "ask", on: true,
    when: { type: "manual" }, steps: [{ t: "lights_off" }, { t: "vacuum", action: "start" }] },
  { id: "kommerhjem", icon: "🏡", name: "Jeg kommer hjem", words: "kommer hjem, på vej hjem, kører hjem", mode: "ask", on: true,
    when: { type: "manual" }, steps: [{ t: "vacuum", action: "home" }, { t: "shop" }] },
  { id: "bil", icon: "🚗", name: "Billig opladning om natten", words: "lad bilen billigt", mode: "auto", on: true,
    when: { type: "time", at: "21:30", days: [] }, steps: [{ t: "car_cheap", until: "07:00" }] },
];

const s = (v, n) => String(v ?? "").trim().slice(0, n);
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

function cleanStep(x) {
  const t = String(x && x.t);
  if (!STEP_TYPES.includes(t)) return null;
  if (t === "group") return s(x.group, 30) ? { t, group: s(x.group, 30), on: x.on !== false } : null;
  if (t === "scene") return s(x.id, 60) ? { t, id: s(x.id, 60), name: s(x.name, 40) } : null;
  if (t === "vacuum") return { t, action: x.action === "home" ? "home" : "start" };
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
  const when = w.type === "time" && HM.test(w.at)
    ? { type: "time", at: w.at, days: (Array.isArray(w.days) ? w.days : []).map(Number).filter((d) => d >= 0 && d <= 6).slice(0, 7) }
    : { type: "manual" };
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
    case "group": return `💡 ${x.on ? "Tænd" : "Sluk"} ${x.group}`;
    case "scene": return `✨ Aqara-scene: ${x.name || x.id}`;
    case "vacuum": return x.action === "home" ? "🧹 Send robotstøvsugeren hjem" : "🧹 Start robotstøvsugeren";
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
  return true;
}

export function describeRoutine(r, env = {}) {
  return { icon: r.icon, title: "Rutine: " + r.name, lines: r.steps.filter((x) => usable(x, env)).map((x) => stepText(x, env)), body: "" };
}

// deps: { carStatus, carCommand, carUntilMs, listEvents, tz, shopGet, fetch, allDevices, setDevice, findGroup, groupSet, ecoControl, aqaraRunScene }
export async function runRoutine(env, r, deps = {}) {
  if (!r || !Array.isArray(r.steps)) throw new Error("Ukendt rutine");
  const d = { allDevices, setDevice, findGroup, groupSet, ecoControl, aqaraRunScene, fetch: (...a) => fetch(...a), ...deps };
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
        done.push(await d.groupSet(env, g, x.on));
      } else if (x.t === "scene") {
        await d.aqaraRunScene(env, x.id);
        done.push(`✨ ${x.name || "Scene"} kørt`);
      } else if (x.t === "vacuum") {
        const v = await d.ecoControl(env, { action: x.action });
        done.push(`🧹 ${v.robot} ${v.did}`);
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
  if (!want || !key || key.length !== want.length || key !== want) return { status: 403, text: "nej" };
  const r = (await getRoutines(env)).find((x) => x.id === id);
  if (!r) return { status: 404, text: "ukendt rutine" };
  if (!r.on) return { status: 200, text: "rutinen er slået fra" };
  const last = Number(await env.FNUG.get("rt:last:" + r.id)) || 0;
  if (Date.now() - last < 60e3) return { status: 429, text: "vent lidt" };
  await env.FNUG.put("rt:last:" + r.id, String(Date.now()), { expirationTtl: 3600 });
  return { status: 200, text: "ok", msg: await triggerRoutine(env, r, deps, "Udløst via link") };
}
