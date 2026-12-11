// Fnug – husk-liste, strøm (elpris + Growatt) og push-beskeder
import { sendWebPush, createVapidKeys, validateSubscription } from "./web-push.mjs";
import { logError, markHealth, guard, everyMinutes } from "./core.mjs";
import { memList, upcomingDates } from "./memory.mjs";
import { newsBrief, breakingCron } from "./news.mjs";
import { weeklyIdeas } from "./learning.mjs";
import { normalizeMinTelemetry, normalizeWitTelemetry, witLastData } from "./growatt-telemetry.mjs";

const TZ_DEFAULT = "Atlantic/Faroe";
const tzOf = (env) => env.TIMEZONE || TZ_DEFAULT;

const _fmtCache = new Map();
function fmtLocal(d, tz) {
  const date = d instanceof Date ? d : new Date(d);
  let f = _fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
    _fmtCache.set(tz, f);
  }
  return f.format(date);
}
const nowLocal = (env) => fmtLocal(new Date(), tzOf(env)).replace(" ", "T"); // "2026-12-07T18:15"

/* ================= Husk-liste ================= */

export async function getReminders(env) {
  return JSON.parse((await env.FNUG.get("reminders")) || "[]");
}
async function saveReminders(env, list) {
  await env.FNUG.put("reminders", JSON.stringify(list.slice(-300)));
}
// due: "2026-12-08T10:00" eller "2026-12-08" (=> kl. 09:00), lokal tid
function normDue(due) {
  if (!due) return null;
  let s = String(due).trim().replace(" ", "T");
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += "T09:00";
  const m = s.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/);
  return m ? m[1] : null;
}

export async function addReminder(env, { text, due }) {
  text = String(text || "").trim().slice(0, 300);
  if (!text) throw new Error("Tom påmindelse");
  const list = await getReminders(env);
  const item = { id: crypto.randomUUID().slice(0, 8), text, due: normDue(due), done: false, created: nowLocal(env), nags: 0 };
  list.push(item);
  await saveReminders(env, list);
  return item;
}

export async function updateReminder(env, { id, done, text, due }) {
  const list = await getReminders(env);
  const r = list.find((x) => x.id === id);
  if (!r) throw new Error("Findes ikke");
  if (done !== undefined) {
    r.done = !!done;
    r.doneAt = r.done ? nowLocal(env) : null;
  }
  if (text) r.text = String(text).slice(0, 300);
  if (due !== undefined) {
    r.due = normDue(due);
    r.nags = 0;
    r.lastNag = null;
  }
  await saveReminders(env, list);
  return r;
}

export async function deleteReminder(env, id) {
  const list = (await getReminders(env)).filter((x) => x.id !== id);
  await saveReminders(env, list);
  return { ok: true };
}

export async function openReminders(env) {
  const now = nowLocal(env);
  return (await getReminders(env))
    .filter((r) => !r.done)
    .map((r) => ({ ...r, overdue: !!(r.due && r.due <= now) }))
    .sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
}

/* ================= Elpris ================= */

let priceCache = null; // { at, hours }

// Kald til din Growatt-app: via service binding (GROWATT) hvis den findes, ellers almindelig fetch
export function growattApp(env, path, init = {}) {
  const base = env.GROWATT_APP_URL || "https://growatt-ai-public.kronborgnielsen.workers.dev";
  const req = new Request(base + path, init);
  return env.GROWATT ? env.GROWATT.fetch(req) : fetch(req);
}

async function fetchHourlyPrices(env) {
  if (priceCache && Date.now() - priceCache.at < 30 * 60000) return priceCache.hours;
  const area = env.ELPRIS_AREA === "DK2" ? "DK2" : "DK1";
  let points = [];
  // 1) Din egen Growatt-app (offentlig prisprognose)
  try {
    const r = await growattApp(env, `/api/public/price-forecast?area=${area}`, { signal: AbortSignal.timeout(12000) });
    const j = await r.json();
    if (j.ok) for (const d of j.days || []) for (const p of d.points || []) points.push({ t: Date.parse(p.time), spot: p.spot, forecast: d.kind === "forecast" });
  } catch (e) { console.warn("[fnug:prices] Growatt-prognose fejlede, bruger reserve", e && e.message); }
  // 2) Reserve: Elprisen Lige Nu (i dag + i morgen)
  if (!points.length) {
    for (const off of [0, 1]) {
      const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Copenhagen" }).format(new Date(Date.now() + off * 86400000));
      const [y, m, d] = day.split("-");
      try {
        const r = await fetch(`https://www.elprisenligenu.dk/api/v1/prices/${y}/${m}-${d}_${area}.json`, { signal: AbortSignal.timeout(10000) });
        if (!r.ok) continue;
        for (const row of await r.json()) points.push({ t: Date.parse(row.time_start), spot: row.DKK_per_kWh, forecast: false });
      } catch (e) { console.warn("[fnug:prices] reserve fejlede", e && e.message); }
    }
  }
  if (!points.length) await logError(env, "prices", "Ingen elpriser fra hverken Growatt-appen eller Elprisen Lige Nu");
  else await markHealth(env, "prices", true);
  // Saml til timer (kilden kan være kvarterspriser)
  const byHour = new Map();
  for (const p of points) {
    if (!Number.isFinite(p.t) || !Number.isFinite(p.spot)) continue;
    const h = Math.floor(p.t / 3600000) * 3600000;
    const cur = byHour.get(h) || { t: h, sum: 0, n: 0, forecast: false };
    cur.sum += p.spot;
    cur.n++;
    cur.forecast = cur.forecast || p.forecast;
    byHour.set(h, cur);
  }
  const hours = [...byHour.values()].map((h) => ({ t: h.t, spot: h.sum / h.n, forecast: h.forecast })).sort((a, b) => a.t - b.t);
  if (!hours.length) throw new Error("Elpriserne kunne ikke hentes lige nu");
  priceCache = { at: Date.now(), hours };
  return hours;
}

const ore = (spot) => Math.round(spot * 1.25 * 1000) / 10; // øre/kWh inkl. moms

function cheapestWindow(hours, duration) {
  let best = null;
  for (let i = 0; i + duration <= hours.length; i++) {
    const w = hours.slice(i, i + duration);
    if (w[w.length - 1].t - w[0].t !== (duration - 1) * 3600000) continue;
    const avg = w.reduce((s, h) => s + h.spot, 0) / duration;
    if (!best || avg < best.avg) best = { avg, start: w[0].t, end: w[w.length - 1].t + 3600000, forecast: w.some((h) => h.forecast) };
  }
  return best;
}

// ---------- Tidevand (Open-Meteo Marine, ingen nøgle) ----------
export const TIDE_PLACES = {
  "tórshavn": [62.01, -6.77], "klaksvík": [62.23, -6.59], "tvøroyri": [61.55, -6.80], "vágur": [61.47, -6.81],
  "runavík": [62.11, -6.72], "fuglafjørður": [62.24, -6.81], "vestmanna": [62.16, -7.17], "sandur": [61.83, -6.81],
  "miðvágur": [62.05, -7.19], "sørvágur": [62.07, -7.30], "tjørnuvík": [62.29, -7.13], "gjógv": [62.32, -6.94],
};
const plainName = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ø/g, "o").replace(/ð/g, "d").replace(/æ/g, "ae").trim();

// Finder høj-/lavvande i en række timeværdier (med glat top via parabel)
export function findTideExtremes(times, heights) {
  const out = [];
  for (let i = 1; i < heights.length - 1; i++) {
    const a = heights[i - 1], b = heights[i], c = heights[i + 1];
    if (a == null || b == null || c == null) continue;
    const high = b > a && b >= c, low = b < a && b <= c;
    if (!high && !low) continue;
    const d = a - 2 * b + c;
    const off = d ? (0.5 * (a - c)) / d : 0;
    const t = new Date(new Date(times[i]).getTime() + off * 3600000);
    out.push({ type: high ? "høj" : "lav", time: t, height_m: Math.round((b - 0.25 * (a - c) * off) * 100) / 100 });
  }
  return out;
}

export async function tideTimes(env, { place = "Tórshavn", date } = {}) {
  const tz = tzOf(env);
  const key = Object.keys(TIDE_PLACES).find((k) => plainName(k) === plainName(place || "Tórshavn"));
  if (!key) return { error: `Jeg kender ikke "${place}". Prøv: ${Object.keys(TIDE_PLACES).join(", ")}.` };
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date || "") ? date : nowLocal(env).slice(0, 10);
  const [lat, lon] = TIDE_PLACES[key];
  try {
    const start = new Date(day + "T12:00:00Z");
    const from = new Date(start.getTime() - 86400000).toISOString().slice(0, 10);
    const to = new Date(start.getTime() + 86400000).toISOString().slice(0, 10);
    const r = await fetch(`https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}&hourly=sea_level_height_msl&start_date=${from}&end_date=${to}&timezone=UTC`, { cf: { cacheTtl: 3600 } });
    if (!r.ok) throw new Error("Tidevand HTTP " + r.status);
    const j = await r.json();
    const times = (j.hourly?.time || []).map((t) => t + "Z");
    const ext = findTideExtremes(times, j.hourly?.sea_level_height_msl || [])
      .map((e) => ({ type: e.type, time: fmtLocal(e.time, tz), height_m: e.height_m }))
      .filter((e) => e.time.startsWith(day));
    if (!ext.length) throw new Error("Ingen tidevandsdata");
    await markHealth(env, "tide", true);
    return { place: key[0].toUpperCase() + key.slice(1), date: day, tides: ext, note: "Beregnet model (vandstand i m ift. middelvande), kan afvige et par minutter/centimeter lokalt. Ikke til sejlads." };
  } catch (e) {
    await logError(env, "tide", e);
    return { error: "Kunne ikke hente tidevand lige nu." };
  }
}

export async function priceSummary(env, { duration_hours = 2, within_hours = 24 } = {}) {
  const tz = tzOf(env);
  const all = await fetchHourlyPrices(env);
  const curStart = Math.floor(Date.now() / 3600000) * 3600000;
  const ahead = all.filter((h) => h.t >= curStart && h.t < curStart + within_hours * 3600000);
  const cur = all.find((h) => h.t === curStart);
  // Fra døgnets start (lokal midnat) til nu – så man kan se, hvad strømmen kostede i nat
  const dayOf = (t) => new Intl.DateTimeFormat("sv-SE", { timeZone: tz }).format(new Date(t));
  const today = dayOf(Date.now());
  const earlier = all.filter((h) => h.t < curStart && dayOf(h.t) === today);
  const sorted = ahead.map((h) => h.spot).sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
  const level = !cur || median === null ? null : cur.spot <= sorted[Math.floor(sorted.length * 0.25)] ? "billig" : cur.spot >= sorted[Math.floor(sorted.length * 0.75)] ? "dyr" : "normal";
  const win = (n) => {
    const w = cheapestWindow(ahead, Math.max(1, Math.min(12, Math.round(n))));
    return w ? { start: fmtLocal(w.start, tz), end: fmtLocal(w.end, tz).slice(11), avg_ore: ore(w.avg), forecast: w.forecast } : null;
  };
  return {
    unit: "øre/kWh, spotpris inkl. moms – uden nettarif og elafgift (nettarif er typisk højest kl. 17–21)",
    area: env.ELPRIS_AREA || "DK1",
    now: cur ? { ore: ore(cur.spot), level } : null,
    cheapest: win(duration_hours),
    cheapest_2h: win(2),
    cheapest_4h: win(4),
    earlier_today: earlier.map((h) => ({ time: fmtLocal(h.t, tz).slice(11), ore: ore(h.spot) })),
    next_hours: ahead.slice(0, 24).map((h) => ({ time: fmtLocal(h.t, tz).slice(11), ore: ore(h.spot), forecast: h.forecast || undefined })),
  };
}

/* ================= Growatt: sol, forbrug, batteri ================= */

const GROWATT = "https://openapi.growatt.com";
let energyCache = null;

async function growattPost(env, path, body) {
  const r = await fetch(GROWATT + path, {
    method: "POST",
    headers: { token: env.GROWATT_API_TOKEN, accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(13000),
  });
  if (!r.ok) throw new Error("Growatt HTTP " + r.status);
  const j = await r.json();
  const code = Number(j?.code ?? j?.error_code ?? 0);
  // 10012 (v1) / 102 "FREQUENTLY_ACCESS" (v4): Growatt svarer kun ca. én gang i minuttet pr. nøgle
  if (code === 10012 || code === 102) { const e = new Error("Growatt svarer kun én gang i minuttet – prøv igen om lidt"); e.rateLimited = true; throw e; }
  if (code !== 0) throw new Error("Growatt afviste (kode " + code + ")");
  return j;
}

async function findDevice(env) {
  if (env.GROWATT_DEVICE_SN) return { sn: env.GROWATT_DEVICE_SN, type: (env.GROWATT_DEVICE_TYPE || "min").toLowerCase() };
  const saved = JSON.parse((await env.FNUG.get("growatt:device")) || "null");
  if (saved) return saved;
  const list = await growattPost(env, "/v4/new-api/queryDeviceList", { page: "1" });
  const found = [];
  const walk = (v, depth = 0) => {
    if (depth > 4 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
    if (typeof v.deviceSn === "string" && v.deviceType) found.push({ sn: v.deviceSn, type: String(v.deviceType).toLowerCase() });
    else Object.values(v).forEach((x) => walk(x, depth + 1));
  };
  walk(list.data);
  const dev = found.find((d) => ["min", "tlx", "wit", "sph", "mix"].includes(d.type)) || found[0];
  if (!dev) throw new Error("Fandt ingen inverter på din Growatt-konto");
  await env.FNUG.put("growatt:device", JSON.stringify(dev));
  return dev;
}

// Delt cache (Cloudflare Cache API – ingen KV-skrivninger), så widget, app, chat og cron ikke spørger Growatt hver for sig
const ENERGY_KEY = "https://fnug.cache/growatt/last";
async function energyCacheGet() {
  try {
    if (typeof caches === "undefined") return null;
    const r = await caches.default.match(ENERGY_KEY);
    return r ? await r.json() : null;
  } catch { return null; }
}
async function energyCachePut(entry) {
  try {
    if (typeof caches === "undefined") return;
    await caches.default.put(ENERGY_KEY, new Response(JSON.stringify(entry), { headers: { "content-type": "application/json", "cache-control": "max-age=3600" } }));
  } catch {}
}

export async function houseEnergy(env) {
  if (!env.GROWATT_API_TOKEN) throw new Error("GROWATT_API_TOKEN mangler i Fnugs worker");
  if (energyCache && Date.now() - energyCache.at < 90e3) return energyCache.data;
  const shared = await energyCacheGet();
  if (shared && Date.now() - shared.at < 90e3) { energyCache = shared; return shared.data; }
  try {
    return await fetchEnergy(env);
  } catch (e) {
    // Growatt siger "vent"? Brug det seneste tal (op til 30 min gammelt) i stedet for en fejl
    const last = energyCache && (!shared || energyCache.at > shared.at) ? energyCache : shared;
    if (e.rateLimited && last && Date.now() - last.at < 30 * 60e3) {
      return { ...last.data, stale_minutes: Math.round((Date.now() - last.at) / 60e3), note: "Seneste måling – Growatt svarer kun én gang i minuttet" };
    }
    throw e;
  }
}

async function fetchEnergy(env) {
  const dev = await findDevice(env);
  const type = dev.type === "tlx" ? "min" : dev.type;
  const j = await growattPost(env, "/v4/new-api/queryLastData", { deviceType: type, deviceSn: dev.sn });
  let t;
  if (type === "wit") t = normalizeWitTelemetry(witLastData(j));
  else {
    const d = j.data;
    const list = Array.isArray(d?.min) ? d.min : Array.isArray(d?.tlx) ? d.tlx : Array.isArray(d?.[type]) ? d[type] : Array.isArray(d) ? d : d ? [d] : [];
    t = normalizeMinTelemetry(list[0]);
  }
  const capacity = Number(env.BATTERY_KWH || 15);
  const data = {
    solar_kw: t.solarKw,
    house_kw: t.homeKw,
    grid_kw: t.gridKw,
    grid: t.gridDirection,
    battery_pct: t.socPct,
    battery_kw: t.batteryKw,
    battery: t.batteryDirection,
    battery_kwh_left: t.socPct != null ? Math.round((capacity * t.socPct) / 10) / 10 : null,
    battery_capacity_kwh: capacity,
    solar_today_kwh: t.pvTodayKwh,
    measured: t.measurementTime,
  };
  energyCache = { at: Date.now(), data };
  await energyCachePut(energyCache);
  return data;
}

/* ================= Push-beskeder ================= */

async function vapid(env) {
  let keys = JSON.parse((await env.FNUG.get("vapid")) || "null");
  if (!keys) {
    keys = await createVapidKeys();
    await env.FNUG.put("vapid", JSON.stringify(keys));
  }
  return keys;
}
export async function pushKey(env) {
  return { publicKey: (await vapid(env)).publicKey };
}
export async function pushSubscribe(env, sub, android) {
  const clean = { ...validateSubscription(sub), android: !!android };
  const subs = JSON.parse((await env.FNUG.get("push:subs")) || "[]").filter((s) => s.endpoint !== clean.endpoint);
  subs.push(clean);
  await env.FNUG.put("push:subs", JSON.stringify(subs.slice(-10)));
  return { ok: true, devices: subs.length };
}
// Beskeder gemmes også i en "indbakke", som Android-appen henter hvert kvarter
async function inboxAdd(env, msgs) {
  const list = JSON.parse((await env.FNUG.get("inbox")) || "[]");
  const now = Date.now();
  msgs.forEach((m, i) => {
    m.id = now + i;
    // Beskeder uden eget link åbner selve beskeden i appen (så den ikke forsvinder, når man trykker)
    // ALLE beskeder åbner selve beskeden i appen; et evt. link/en side vises som knap i beskeden
    const u = String(m.url || "");
    if (u && u !== "./" && u !== "./#nyheder" && !m.link) m.link = u;
    m.url = "./#besked=" + m.id;
    if (Array.isArray(m.actions)) m.actions = m.actions.filter((a) => a.action === "reply" || (m.open && a.action === "open"));
    list.push({ ...m, at: now + i });
  });
  await env.FNUG.put("inbox", JSON.stringify(list.filter((m) => now - m.at < 2 * 86400000).slice(-50)));
}
export async function inboxGet(env, since) {
  const active = Number((await env.FNUG.get("inbox:active")) || 0);
  if (Date.now() - active > 6 * 3600000) await env.FNUG.put("inbox:active", String(Date.now()));
  const list = JSON.parse((await env.FNUG.get("inbox")) || "[]");
  return { items: list.filter((m) => m.id > Number(since || 0)), now: Date.now() };
}
export async function hasListeners(env) {
  const subs = JSON.parse((await env.FNUG.get("push:subs")) || "[]");
  const active = Number((await env.FNUG.get("inbox:active")) || 0);
  return subs.length > 0 || Date.now() - active < 2 * 86400000;
}

// Er Fnug-appen på Android aktiv (henter indbakken)? Så viser den selv beskederne.
async function nativeActive(env) {
  const active = Number((await env.FNUG.get("inbox:active")) || 0);
  return Date.now() - active < 2 * 86400000;
}

export async function pushSend(env, msgs) {
  if (!msgs.length) return [];
  await inboxAdd(env, msgs);
  const subs = JSON.parse((await env.FNUG.get("push:subs")) || "[]");
  if (!subs.length) return [];
  const keys = await vapid(env);
  const results = [];
  const keep = [];
  // Undgå dobbelte beskeder: Chrome på Android springes over, når appen er aktiv.
  // Gamle tilmeldinger uden markering regnes som Android (de opdateres, når siden åbnes).
  const native = await nativeActive(env);
  for (const s of subs) {
    if (native && s.android !== false) { keep.push(s); results.push("skipped"); continue; }
    let expired = false;
    for (const m of msgs) {
      const r = await sendWebPush(s, keys, m);
      results.push(r.state);
      if (r.state === "failed") console.warn("[fnug:push]", r.detail || r.state);
      if (r.state === "expired") expired = true;
    }
    if (!expired) keep.push(s);
  }
  if (keep.length !== subs.length) await env.FNUG.put("push:subs", JSON.stringify(keep));
  return results;
}

/* ================= Cron (hver 5. minut) ================= */

export async function runCron(env, { listEvents, tools = [] }) {
  if (!(await hasListeners(env))) return;
  const tz = tzOf(env);
  const now = nowLocal(env);
  const msgs = [];

  // 1) Husk-liste: ved tidspunkt + "har du glemt det?" efter 2 timer (højst 3 gange)
  const list = await getReminders(env);
  let changed = false;
  for (const r of list) {
    if (r.done || !r.due || r.due > now) continue;
    const last = r.lastNag ? Date.parse(r.lastNagUtc || 0) : 0;
    if (!r.nags || (r.nags < 3 && Date.now() - last >= 2 * 3600000)) {
      msgs.push({ title: r.nags ? "Har du glemt det? 🐹" : "Husk 🐹", body: r.text, tag: "rem-" + r.id, url: "./#husk" });
      r.nags = (r.nags || 0) + 1;
      r.lastNag = now;
      r.lastNagUtc = new Date().toISOString();
      changed = true;
    }
  }
  if (changed) await saveReminders(env, list);

  // 2) Aftaler: besked ca. 10-15 min før
  try {
    const soon = fmtLocal(new Date(Date.now() + 16 * 60000), tz).replace(" ", "T");
    const events = await listEvents(now, soon);
    for (const e of events) {
      if (e.allDay || !e.start || e.error) continue;
      const start = e.start.replace(" ", "T");
      if (start <= now || start > soon) continue;
      const key = `evn:${e.id}:${start}`;
      if (await env.FNUG.get(key)) continue;
      await env.FNUG.put(key, "1", { expirationTtl: 86400 });
      const mins = Math.max(1, Math.round((Date.parse(start + ":00Z") - Date.parse(now + ":00Z")) / 60000));
      msgs.push({ title: `Om ${mins} min: ${e.title}`, body: e.location ? "📍 " + e.location : "Fnug minder dig om din aftale", tag: "ev-" + e.id, url: "./" });
    }
    const bad = events.find((e) => e.error);
    if (bad) await logError(env, "calendar", bad.error); else await markHealth(env, "calendar", true);
  } catch (e) { await logError(env, "calendar", e); }

  // 3) Morgenbrief én gang om dagen
  const day = now.slice(0, 10);
  const hm = now.slice(11, 16);
  if (hm >= (env.MORNING_TIME || "07:00") && hm < "11:00" && !(await env.FNUG.get("brief:" + day))) {
    await env.FNUG.put("brief:" + day, "1", { expirationTtl: 172800 });
    const parts = [];
    try {
      const ev = (await listEvents(day + "T00:00", day + "T23:59")).filter((e) => !e.error);
      parts.push(ev.length ? `${ev.length} aftale${ev.length > 1 ? "r" : ""} i dag – første: ${(ev[0].start || "").slice(11) || "hele dagen"} ${ev[0].title}` : "Ingen aftaler i dag");
    } catch {}
    const open = await openReminders(env);
    const todayTodo = open.filter((r) => r.due && r.due.slice(0, 10) <= day).length;
    if (todayTodo) parts.push(`${todayTodo} ting at huske`);
    try {
      const p = await priceSummary(env, { duration_hours: 2, within_hours: 16 });
      if (p.cheapest) parts.push(`Billigst strøm: ${p.cheapest.start.slice(11)}–${p.cheapest.end}`);
    } catch {}
    try {
      // Fødselsdage og andre datoer fra hukommelsen (i dag og de næste 3 dage)
      const soon = upcomingDates(await memList(env), day, 3);
      for (const m of soon.slice(0, 2)) parts.unshift(`${m.inDays === 0 ? "🎂 I dag" : m.inDays === 1 ? "🎂 I morgen" : `🎂 Om ${m.inDays} dage`}: ${m.text}`);
    } catch (e) { console.warn("[fnug:memory] datoer fejlede", e && e.message); }
    try {
      const night = JSON.parse((await env.FNUG.get("en:nightlog")) || "[]");
      if (night.length) { parts.push("I nat: " + [...new Set(night)].join(", ").toLowerCase()); await env.FNUG.delete("en:nightlog"); }
    } catch {}
    msgs.push({ title: "God morgen ☀️", body: parts.join(" · ") || "Fnug er klar til en ny dag", tag: "brief", url: "./" });
    // Morgennyheder som egen besked (de 3 vigtigste, kort)
    try {
      if ((await env.FNUG.get("set:newsAlerts")) !== "off") {
        const interests = (await memList(env)).filter((m) => m.cat === "præference").map((m) => m.text).slice(-8).join("; ");
        const nb = await newsBrief(env, { count: 6, interests });
        if (nb.items.length) msgs.push({ title: "📰 Morgennyheder", body: nb.items.map((n) => n.line).join("\n").slice(0, 700), tag: "news-morning", url: "./#nyheder", items: nb.items.map((n) => ({ line: n.line, sum: n.sum, link: n.link, source: n.source })) });
      }
    } catch (e) { await logError(env, "news", "Morgennyheder: " + (e && e.message)); }
  }

  msgs.push(...((await guard(env, "brain", () => brainCron(env, { day, hm }))) || []));
  if (everyMinutes(15)) {
    msgs.push(...((await guard(env, "weather", () => rainCron(env, { hm }))) || []));
    msgs.push(...((await guard(env, "prices", () => cheapPowerCron(env, { day, hm }))) || []));
  }
  if (everyMinutes(10) && env.GEMINI_API_KEY) msgs.push(...((await guard(env, "news", () => breakingCron(env, { day, hm }))) || []));
  if (env.GEMINI_API_KEY) msgs.push(...((await guard(env, "ai", () => weeklyIdeas(env, { day, hm, weekday: new Date(day + "T12:00:00Z").getUTCDay(), tools }))) || []));
  if (everyMinutes(30)) msgs.push(...((await guard(env, "github", () => appUpdateCron(env))) || []));
  msgs.push(...((await guard(env, "github", () => githubCron(env))) || []));
  msgs.push(...((await guard(env, "growatt", () => energyCron(env))) || []));
  msgs.push(...((await guard(env, "ai", () => languageCron(env))) || []));
  await guard(env, "push", () => pushSend(env, msgs));
}

/* ================= GitHub-overblik ================= */

async function gh(env, path) {
  const r = await fetch("https://api.github.com" + path, {
    headers: {
      accept: "application/vnd.github+json",
      "user-agent": "Fnug",
      ...(env.GITHUB_TOKEN ? { authorization: "Bearer " + env.GITHUB_TOKEN } : {}),
    },
  });
  if (!r.ok) throw new Error("GitHub svarede " + r.status + (r.status === 403 ? " (for mange opslag – tilføj GITHUB_TOKEN)" : ""));
  return r.json();
}

export async function githubOverview(env, { repo, limit = 8 } = {}) {
  const owner = env.GITHUB_OWNER || "Kronborg1980";
  const tz = tzOf(env);
  let repos = env.GITHUB_TOKEN
    ? await gh(env, "/user/repos?sort=pushed&per_page=40&affiliation=owner")
    : await gh(env, `/users/${owner}/repos?sort=pushed&per_page=40`);
  if (repo) repos = repos.filter((r) => r.name.toLowerCase().includes(String(repo).toLowerCase()));
  const pick = repos.slice(0, repo ? 3 : Math.min(limit, 12));
  const out = await Promise.all(
    pick.map(async (r) => {
      const item = {
        name: r.name,
        private: r.private,
        updated: fmtLocal(r.pushed_at, tz),
        open_issues: r.open_issues_count,
        site: r.has_pages ? `https://${owner.toLowerCase()}.github.io/${r.name}/` : undefined,
      };
      try {
        const c = await gh(env, `/repos/${r.full_name}/commits?per_page=1`);
        item.last_change = String(c[0]?.commit?.message || "").split("\n")[0].slice(0, 90);
      } catch {}
      try {
        const runs = await gh(env, `/repos/${r.full_name}/actions/runs?per_page=1`);
        const run = runs.workflow_runs?.[0];
        if (run) item.build = run.status !== "completed" ? "kører" : run.conclusion === "success" ? "ok" : "FEJL: " + run.name;
      } catch {}
      return item;
    })
  );
  return { total_repos: repos.length, repos: out };
}

// Hver ~30 min: giv besked hvis en build er fejlet siden sidst
export async function githubCron(env) {
  if (!env.GITHUB_TOKEN) return [];
  if (!everyMinutes(30)) return [];
  const msgs = await buildPrCron(env);

  const repos = (await gh(env, "/user/repos?sort=pushed&per_page=15&affiliation=owner")).filter((r) => Date.now() - Date.parse(r.pushed_at) < 3 * 86400000);
  for (const r of repos) {
    try {
      const runs = await gh(env, `/repos/${r.full_name}/actions/runs?per_page=1&status=completed`);
      const run = runs.workflow_runs?.[0];
      if (!run || run.conclusion === "success" || run.conclusion === "skipped") continue;
      const key = "gh:run:" + run.id;
      if (await env.FNUG.get(key)) continue;
      await env.FNUG.put(key, "1", { expirationTtl: 7 * 86400 });
      msgs.push({ title: `⚠️ ${r.name}`, body: `"${run.name}" fejlede: ${String(run.head_commit?.message || "").split("\n")[0].slice(0, 80)}`, tag: "gh-" + r.name, url: run.html_url });
    } catch {}
  }
  return msgs;
}

// Har Claude bygget noget? Giv besked én gang: enten "venter på dig" (åben PR) eller "Fnug kan nu …" (gået live automatisk)
export async function buildPrCron(env) {
  const repo = env.FNUG_REPO || "Kronborg1980/Fnug";
  const out = [];
  try {
    const prs = await gh(env, `/repos/${repo}/pulls?state=all&sort=updated&direction=desc&per_page=10`);
    for (const pr of prs) {
      if (!/^claude\//.test(pr.head?.ref || "")) continue;
      const title = pr.title.replace(/^🛠️\s*/, "");
      if (pr.state === "open") {
        const key = "gh:pr:" + pr.number;
        if (await env.FNUG.get(key)) continue;
        await env.FNUG.put(key, "1", { expirationTtl: 30 * 86400 });
        out.push({ title: "🛠️ Fnug venter på dit OK", body: `${title} – tjek og godkend på GitHub`, tag: "pr-" + pr.number, url: pr.html_url, actions: [{ action: "open", title: "Se forslaget" }] });
      } else if (pr.merged_at && Date.now() - Date.parse(pr.merged_at) < 3 * 86400e3) {
        const key = "gh:live:" + pr.number;
        if (await env.FNUG.get(key)) continue;
        await env.FNUG.put(key, "1", { expirationTtl: 30 * 86400 });
        out.push({ title: "✨ Fnug har lært noget nyt", body: `${title} – prøv det i chatten`, tag: "live-" + pr.number, url: "./" });
      }
    }
  } catch (e) { console.warn("[fnug:github] PR-tjek fejlede", e && e.message); }
  // Byggeopgaver: workflowet sætter label fnug-live / fnug-venter / fnug-fejl på issuet
  try {
    for (const b of await buildStatus(env, 8)) {
      const st = b.status;
      if (!["live", "venter", "fejl"].includes(st) || Date.now() - Date.parse(b.updated) > 3 * 86400e3) continue;
      const key = `gh:issue:${b.number}:${st}`;
      if (await env.FNUG.get(key)) continue;
      await env.FNUG.put(key, "1", { expirationTtl: 30 * 86400 });
      if (st === "live") out.push({ title: "✨ Fnug har lært noget nyt", body: `${b.title} – prøv det i chatten`, tag: "live-i" + b.number, url: "./" });
      else if (st === "venter") out.push({ title: "🛠️ Fnug venter på dit OK", body: `${b.title} – rører noget følsomt, så du skal godkende på GitHub`, tag: "wait-i" + b.number, url: b.url });
      else out.push({ title: "😕 Fnug kunne ikke bygge det", body: `${b.title} – se forklaringen på GitHub`, tag: "fail-i" + b.number, url: b.url });
    }
  } catch (e) { console.warn("[fnug:github] issue-tjek fejlede", e && e.message); }
  return out;
}

// Status på Fnugs byggeopgaver (til build_status-værktøjet og notifikationer)
export async function buildStatus(env, n = 5) {
  const repo = env.FNUG_REPO || "Kronborg1980/Fnug";
  const list = await gh(env, `/repos/${repo}/issues?labels=fnug-byg&state=all&sort=created&direction=desc&per_page=${n}`);
  return (list || []).map((i) => {
    const labels = (i.labels || []).map((l) => l.name);
    const status = labels.includes("fnug-live") ? "live" : labels.includes("fnug-venter") ? "venter" : labels.includes("fnug-fejl") ? "fejl" : i.state === "closed" ? "lukket" : "bygger";
    return { number: i.number, title: String(i.title || "").replace(/^🛠️\s*/, ""), status, created: i.created_at, updated: i.updated_at, url: i.html_url };
  });
}


// Ny Fnug-app klar? Push én gang pr. version (kun hvis Lasse har en ældre installeret). Uafhængig af GITHUB_TOKEN.
export async function appUpdateCron(env) {
  const msgs = [];
  // Ny Fnug-app klar? Push én gang pr. version (kun hvis Lasse har en ældre installeret)
  try {
    const r = await fetch("https://api.github.com/repos/Kronborg1980/Fnug/releases/latest", { headers: { "user-agent": "Fnug" }, cf: { cacheTtl: 1800 } });
    const rel = r.ok ? await r.json() : null;
    const code = Number(String(rel?.tag_name || "").split(".").pop());
    const mine = Number(await env.FNUG.get("app:code")) || 0;
    const apk = (rel?.assets || []).find((a) => a.name.endsWith(".apk"));
    if (apk && mine && code > mine && !(await env.FNUG.get("app:told:" + code))) {
      await env.FNUG.put("app:told:" + code, "1", { expirationTtl: 60 * 86400 });
      msgs.push({ title: "🎁 Ny Fnug-app klar", body: `Version ${rel.tag_name} – tryk for at hente og installere oven på den gamle`, tag: "app-update", url: apk.browser_download_url });
    }
  } catch (e) { console.warn("[fnug:update]", e && e.message); }
  return msgs;
}

/* ================= Sprogtræning ================= */

export async function languageCron(env) {
  const now = nowLocal(env);
  const day = now.slice(0, 10), hm = now.slice(11, 16);
  if (hm < (env.LANG_TIME || "19:30") || hm >= "22:00" || (await env.FNUG.get("lang:" + day))) return [];
  await env.FNUG.put("lang:" + day, "1", { expirationTtl: 172800 });
  const prompt = `Lav "dagens sætning" til en dansker, der lærer spansk og færøsk. Én hverdagssætning på hvert sprog (let-mellem niveau, variér emner), med dansk oversættelse. Svar KUN med JSON: {"es":"...","es_da":"...","fo":"...","fo_da":"..."}`;
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${env.LITE_MODEL || "gemini-3.1-flash-lite"}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": env.GEMINI_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", maxOutputTokens: 400 } }),
    });
    const d = await r.json();
    const t = (d.candidates?.[0]?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join("");
    const j = JSON.parse(t.replace(/^```json|```$/g, "").trim());
    const msgs = [];
    if (j.es) msgs.push({ title: "🇪🇸 Dagens spanske", body: `“${j.es}” – ${j.es_da}`, tag: "lang-es", url: env.HABLA_URL || "./#chat", actions: [{ action: "open", title: "Øv i Habla" }] });
    if (j.fo) msgs.push({ title: "🇫🇴 Dagens færøske", body: `“${j.fo}” – ${j.fo_da}`, tag: "lang-fo", url: env.TOSA_URL || "https://kronborg1980.github.io/Tosa/", actions: [{ action: "open", title: "Øv i Tosa" }] });
    return msgs;
  } catch (e) {
    await logError(env, "ai", "Dagens sætning: " + (e && e.message));
    return [];
  }
}

/* ================= Strøm-beskeder: husbatteri og bil ================= */

const dk = (n) => String(n ?? "–").replace(".", ",");
export async function energyCron(env) {
  if (!env.GROWATT_API_TOKEN || (await env.FNUG.get("set:energyAlerts")) === "off") return [];
  if (!everyMinutes(10)) return []; // hvert 10. minut (skåner Growatt – og ingen KV-skrivning for at huske det)
  let e;
  try { e = await houseEnergy(env); } catch (err) { await logError(env, "growatt", err); return []; }
  const prev = JSON.parse((await env.FNUG.get("en:state")) || "null") || {};
  const evKw = Number(env.EV_KW || 3.5);
  const charging = e.battery === "Opladning" && (e.battery_kw || 0) >= 0.5;
  const evNow = (e.house_kw || 0) >= evKw;
  const state = {
    charging,
    full: (e.battery_pct || 0) >= 99,
    evHits: evNow ? (prev.evHits || 0) + 1 : 0,
    ev: prev.ev || false,
    evStart: prev.evStart || null,
  };
  const out = [];
  const now = nowLocal(env);
  const hm = now.slice(11, 16);
  const quiet = hm >= (env.QUIET_FROM || "22:00") || hm < (env.QUIET_TO || "07:00");

  if (charging && !prev.charging) {
    const src = (e.solar_kw || 0) > (e.house_kw || 0) + 0.3 ? "fra solen ☀️" : String(e.grid || "").startsWith("Import") ? "fra nettet (billig strøm ⚡)" : "";
    out.push({ title: "🔋 Husbatteriet lader", body: `${dk(e.battery_kw)} kW ${src} – nu ${e.battery_pct} %`.replace(/\s+/g, " "), tag: "batt" });
  }
  if (state.full && !prev.full && (e.battery_pct || 0) >= 99) out.push({ title: "🔋 Husbatteriet er fuldt", body: `${dk(e.battery_kwh_left)} kWh klar til de dyre timer 💪`, tag: "batt" });
  if (env.GROWATT_APP_KEY) {
    const r = await carCron(env, prev.car);
    state.car = r.state;
    out.push(...r.msgs);
  } else if (!state.ev && state.evHits >= 2) {
    state.ev = true; state.evStart = now;
    out.push({ title: "🚗 Bilen lader (gæt)", body: `Huset bruger ${dk(e.house_kw)} kW – det ligner, at bilen lader.`, tag: "ev" });
  } else if (!env.GROWATT_APP_KEY && state.ev && (e.house_kw || 0) < 1.5) {
    state.ev = false;
    out.push({ title: "🚗 Bilen er færdig", body: `Opladningen ser ud til at være stoppet (startede ${String(state.evStart || "").slice(11)}).`, tag: "ev" });
  }
  if (JSON.stringify(state) !== JSON.stringify(prev)) await env.FNUG.put("en:state", JSON.stringify(state)); // kun ved ændring
  if (!out.length) return [];
  if (quiet) {
    // Gem til morgenbriefen i stedet for at vække dig
    const log = JSON.parse((await env.FNUG.get("en:nightlog")) || "[]");
    log.push(...out.map((m) => m.title.replace(/[🔋🚗]\s*/u, "")));
    await env.FNUG.put("en:nightlog", JSON.stringify(log.slice(-6)), { expirationTtl: 86400 });
    return [];
  }
  return out.map((m) => ({ ...m, url: "./" }));
}

/* ================= YouTube (opskrifter og træning) ================= */

export async function youtubeSearch(env, { query, max = 3 }) {
  query = String(query || "").trim();
  if (!query) throw new Error("Mangler søgeord");
  const searchUrl = "https://www.youtube.com/results?search_query=" + encodeURIComponent(query);
  if (!env.YOUTUBE_API_KEY) return { videos: [], search_link: searchUrl, note: "Ingen YouTube-nøgle – giv søgelinket." };
  const r = await fetch("https://www.googleapis.com/youtube/v3/search?" + new URLSearchParams({
    part: "snippet", type: "video", maxResults: String(Math.min(Number(max) || 3, 5)), q: query,
    relevanceLanguage: "da", safeSearch: "strict", videoEmbeddable: "true", key: env.YOUTUBE_API_KEY,
  }));
  const j = await r.json();
  if (!r.ok) return { videos: [], search_link: searchUrl, note: "YouTube svarede ikke – giv søgelinket." };
  return {
    videos: (j.items || []).map((it) => ({
      title: decodeHtml(it.snippet?.title || ""),
      channel: it.snippet?.channelTitle,
      url: "https://www.youtube.com/watch?v=" + it.id?.videoId,
    })),
    search_link: searchUrl,
  };
}
function decodeHtml(s) { return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">"); }


/* ================= Bil (via din Growatt-app) ================= */

async function evCall(env, method, body, car) {
  if (!env.GROWATT_APP_KEY) throw new Error("Fnug er ikke koblet til Growatt-appen endnu (GROWATT_APP_KEY mangler)");
  const r = await growattApp(env, "/api/ev/mode", {
    method,
    headers: { "x-fnug-key": env.GROWATT_APP_KEY, "content-type": "application/json", ...(car === "mor" ? { "x-ev-profile": "p2" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(j.error || "Growatt-appen svarede " + r.status);
  return j;
}

export async function carStatus(env, { car } = {}) {
  const tz = tzOf(env);
  const j = await evCall(env, "GET", null, car);
  const t = (ms) => (ms ? fmtLocal(ms, tz) : null);
  return {
    car: car === "mor" ? "mors bil" : "Lasses bil",
    linked: j.linked, kind: j.kind, mode: j.mode, charging: j.charging ?? (j.mode === "grid" || j.mode === "solar" ? "måske" : false),
    note: j.note, plan_start: t(j.planStart), plan_end: t(j.planEnd), until: t(j.until),
    need_kwh: j.needKwh ?? null, car_kw: j.carKw ?? null,
  };
}

export async function carCommand(env, input, untilMs) {
  const mode = { cheap: "cheap", now: "grid", solar: "solar", stop: "off" }[input.mode];
  if (!mode) throw new Error("Ukendt valg");
  const body = { mode };
  if (mode === "cheap") body.untilAt = untilMs;
  const j = await evCall(env, "POST", body, input.car);
  return j.note || "Klaret";
}

// Rigtig bil-status til push-beskeder (erstatter gættet, når nøglen findes)
export async function carCron(env, prev) {
  if (!env.GROWATT_APP_KEY) return { msgs: [], state: prev };
  let j;
  try { j = await evCall(env, "GET"); await markHealth(env, "car", true); } catch (e) { await logError(env, "car", e); return { msgs: [], state: prev }; }
  const tz = tzOf(env);
  const state = { mode: j.mode, charging: !!j.charging || j.mode === "grid", planStart: j.planStart || null };
  const msgs = [];
  const clock = (ms) => fmtLocal(ms, tz).slice(11);
  if (prev && prev.mode !== undefined) {
    if (state.mode === "cheap" && prev.mode !== "cheap" && j.planStart) msgs.push({ title: "🚗 Opladning planlagt", body: j.note || `Bilen lader ${clock(j.planStart)}–${clock(j.planEnd)}`, tag: "ev" });
    if (state.charging && !prev.charging) msgs.push({ title: "🚗 Bilen lader nu", body: j.note || "Opladningen er startet.", tag: "ev" });
    if (!state.charging && prev.charging && state.mode === "off") msgs.push({ title: "🚗 Bilen er færdig", body: j.note || "Opladningen er stoppet.", tag: "ev" });
  }
  return { msgs, state };
}


// 🧠 Hjernegymnastik: påmindelse et par gange om dagen, der åbner NeuroMatrix direkte i en runde med 3 opgaver
export const BRAIN_TIMES = { 1: ["19:00"], 2: ["10:00", "19:00"], 3: ["10:00", "14:30", "19:30"] };
const BRAIN_LINES = [
  "3 hurtige opgaver – ca. 2 minutter. Klar? 🐹",
  "Tid til lidt hjernegymnastik! Hvad kommer mon næste gang i rækken?",
  "2 minutters træning til hjernen – hold din 🔥 kørende",
  "Fnug har 3 nye mønstre til dig 🧩",
  "En lille pause med logik? 3 opgaver venter",
  "Hjernen er en muskel 💪 – 3 hurtige opgaver",
];
export async function brainCron(env, { day, hm }) {
  const n = Number((await env.FNUG.get("set:brain")) ?? 3);
  const times = BRAIN_TIMES[n] || [];
  const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const now = mins(hm);
  for (const t of times) {
    if (now < mins(t) || now >= mins(t) + 15) continue;
    const key = `brain:${day}:${t}`;
    if (await env.FNUG.get(key)) return [];
    await env.FNUG.put(key, "1", { expirationTtl: 2 * 86400 });
    const line = BRAIN_LINES[(mins(t) + Number(day.slice(8, 10))) % BRAIN_LINES.length];
    return [{ title: "🧠 Hjernegymnastik", body: line, tag: "brain", open: "neuromatrix://quick", url: "./", link: "neuromatrix://quick", actions: [{ action: "open", title: "🧠 Start" }] }];
  }
  return [];
}

// ================= Proaktiv Fnug =================
// ☔ Regn om lidt: tjek hvert 15. min (07–22) om der kommer regn inden for 45 min, mens det er tørt nu. Højst hver 3. time.
export async function rainCron(env, { hm }, fetchImpl = fetch) {
  if (hm < "07:00" || hm > "22:00") return [];
  if ((await env.FNUG.get("set:rain")) === "off") return [];
  if (await env.FNUG.get("rain:sent")) return [];
  const loc = JSON.parse((await env.FNUG.get("loc:last")) || "null") || (env.HOME_LAT ? { lat: env.HOME_LAT, lon: env.HOME_LON } : null);
  if (!loc) return [];
  const r = await fetchImpl(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&minutely_15=precipitation&forecast_minutely_15=4&past_minutely_15=1&timezone=UTC`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) return [];
  const p = ((await r.json()).minutely_15 || {}).precipitation || [];
  if (p.length < 4) return [];
  const [past, ...next] = p; // første = det seneste kvarter
  if (past > 0.05) return [];
  const idx = next.findIndex((x) => x >= 0.3);
  if (idx < 0 || idx > 2) return [];
  await env.FNUG.put("rain:sent", "1", { expirationTtl: 3 * 3600 });
  const mins = (idx + 1) * 15;
  return [{ title: "☔ Regn om lidt", body: `Det begynder at regne om ca. ${mins - 10}–${mins} min. Tag paraply eller jakke med 🐹`, tag: "rain" }];
}

// ⚡ Billig strøm i løbet af dagen: én besked når dagens billigste 2-timers vindue (07–23) starter
export async function cheapPowerCron(env, { day, hm }) {
  if (hm < "07:00" || hm > "22:30") return [];
  if ((await env.FNUG.get("set:cheap")) === "off") return [];
  const key = "cheap:" + day;
  if (await env.FNUG.get(key)) return [];
  const hours = await fetchHourlyPrices(env);
  const tz = tzOf(env);
  const localDay = (t) => new Intl.DateTimeFormat("sv-SE", { timeZone: tz }).format(new Date(t));
  const localHm = (t) => new Intl.DateTimeFormat("da-DK", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(new Date(t)).replace(".", ":");
  const today = hours.filter((h) => localDay(h.t) === day && localHm(h.t) >= "07:00" && localHm(h.t) <= "21:00");
  const w = cheapestWindow(today, 2);
  if (!w) return [];
  const now = Date.now();
  if (now < w.start || now > w.start + 15 * 60000) return [];
  // Kun hvis det er en mærkbar forskel fra dagens gennemsnit
  const avg = today.reduce((s, h) => s + h.spot, 0) / today.length;
  if (w.avg > avg * 0.85) { await env.FNUG.put(key, "1", { expirationTtl: 2 * 86400 }); return []; }
  await env.FNUG.put(key, "1", { expirationTtl: 2 * 86400 });
  return [{ title: "⚡ Billig strøm nu", body: `${localHm(w.start)}–${localHm(w.end)} er dagens billigste (ca. ${Math.round(ore(w.avg))} øre). Godt tidspunkt til opvasker, vaskemaskine eller tørretumbler.`, tag: "cheap-now", url: "./#w=price" }];
}
