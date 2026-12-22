// 🌅 Husets egen tid. Lasse kan være på Færøerne (eller på havet), mens huset står et andet sted – så lys, planer og
// "vi er væk" skal følge klokken og solen DER, hvor huset er. Kendes fra "Mit hjem" (KV home:loc).
// KV: "home:tz" = husets tidszone · "sunh:<dag>" = solen ved huset (hentes én gang om dagen)

const SUNSET = ["16:15", "17:15", "18:15", "20:15", "21:15", "22:00", "21:50", "20:50", "19:40", "18:30", "16:30", "15:50"]; // ca. i Danmark
const SUNRISE = ["08:35", "07:45", "06:35", "06:15", "05:05", "04:30", "04:50", "05:45", "06:45", "07:45", "07:45", "08:35"];
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

export const toMin = (hm) => { const [h, m] = String(hm).split(":").map(Number); return h * 60 + m; };
export const toHm = (min) => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

const fmt = new Map();
export function localParts(now, tz) {
  if (!fmt.has(tz)) fmt.set(tz, new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));
  const s = fmt.get(tz).format(new Date(now)).replace(",", "");
  return { day: s.slice(0, 10), hm: s.slice(11, 16) };
}
/** Hvor mange minutter tidszonen er foran UTC lige nu */
export function offsetMin(now, tz) {
  const p = localParts(now, tz), t = Math.floor(now / 60000) * 60000;
  return Math.round((Date.parse(`${p.day}T${p.hm}:00Z`) - t) / 60000);
}
export function sunFallback(day) { const m = Number(String(day).slice(5, 7)) - 1; return { rise: SUNRISE[m] || "07:30", set: SUNSET[m] || "16:30" }; }

export async function fetchSun(loc, get = (...a) => fetch(...a)) {
  const r = await get(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&daily=sunrise,sunset&forecast_days=1&timezone=auto`, { signal: AbortSignal.timeout(6000) });
  const j = await r.json(), d = j.daily || {};
  const rise = String(d.sunrise?.[0] || "").slice(11, 16), set = String(d.sunset?.[0] || "").slice(11, 16);
  if (!HM.test(rise) || !HM.test(set)) throw new Error("Solen kunne ikke hentes");
  return { rise, set, tz: typeof j.timezone === "string" ? j.timezone : null, off: Number.isFinite(j.utc_offset_seconds) ? j.utc_offset_seconds / 60 : null };
}

/** { tz, day, hm, min, weekday, sun:{rise,set}, known } – klokken ved huset */
export async function homeClock(env, { now = Date.now(), fetch: get } = {}) {
  const base = env.TIMEZONE || "Atlantic/Faroe";
  let tz = (await env.FNUG.get("home:tz")) || base, sun = null, p;
  try { p = localParts(now, tz); } catch { tz = base; p = localParts(now, tz); }
  let loc = null;
  try { loc = JSON.parse((await env.FNUG.get("home:loc")) || "null"); } catch {}
  if (!loc && env.HOME_LAT) loc = { lat: env.HOME_LAT, lon: env.HOME_LON };
  if (loc) {
    try { sun = JSON.parse((await env.FNUG.get("sunh:" + p.day)) || "null"); } catch {}
    if (!sun) {
      try {
        sun = await fetchSun(loc, get);
        if (sun.tz && sun.tz !== tz) { localParts(now, sun.tz); tz = sun.tz; p = localParts(now, tz); await env.FNUG.put("home:tz", tz); }
        await env.FNUG.put("sunh:" + p.day, JSON.stringify({ rise: sun.rise, set: sun.set }), { expirationTtl: 2 * 86400 });
      } catch { sun = null; }
    }
  }
  const s = sun && HM.test(sun.set) && HM.test(sun.rise) ? { rise: sun.rise, set: sun.set } : sunFallback(p.day);
  return { tz, day: p.day, hm: p.hm, min: toMin(p.hm), weekday: new Date(p.day + "T12:00:00Z").getUTCDay(), sun: s, known: !!loc };
}
