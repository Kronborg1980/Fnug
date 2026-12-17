// 🛡️ Tryghedstilstand – når I er væk: kamera-alarm med det samme, lys der tænder og slukker
// som om nogen er hjemme, og en "Alt roligt"-besked om aftenen.
// KV: "tryg" = { on, auto, since, lights:[{id,sku,name}] }  ·  "tryg:status" = dag for aftenbeskeden.
// Lyset styres ud fra klokken (samme svar hver gang) – så der skal ikke gemmes noget hvert kvarter.

const KEY = "tryg";
const SUNSET = ["16:15", "17:15", "18:15", "20:15", "21:15", "22:00", "21:50", "20:50", "19:40", "18:30", "16:30", "15:50"]; // ca. i Danmark
export const LIGHTS_OFF_AT = "23:15";
export const STATUS_AT = "21:30";

export async function trygGet(env) {
  try { return { on: false, auto: false, since: 0, lights: [], ...JSON.parse((await env.FNUG.get(KEY)) || "{}") }; } catch { return { on: false, auto: false, since: 0, lights: [] }; }
}

export async function trygSet(env, patch = {}) {
  const cur = await trygGet(env);
  const next = { ...cur };
  if (patch.on !== undefined) { next.on = !!patch.on; if (next.on && !cur.on) next.since = Date.now(); }
  if (patch.auto !== undefined) next.auto = !!patch.auto;
  if (Array.isArray(patch.lights)) next.lights = patch.lights
    .filter((l) => l && typeof l.id === "string" && l.id)
    .slice(0, 6)
    .map((l) => ({ id: l.id.slice(0, 80), sku: String(l.sku || "").slice(0, 40), res: String(l.res || "").slice(0, 40), kind: l.kind === "aqara" ? "aqara" : "govee", name: String(l.name || "Lys").slice(0, 40) }));
  if (JSON.stringify(next) !== JSON.stringify(cur)) await env.FNUG.put(KEY, JSON.stringify(next));
  return next;
}

/** Hjem/ude fra telefonens geofence. Kun når "automatisk" er slået til. */
export async function trygOnPresence(env, event) {
  const t = await trygGet(env);
  if (!t.auto) return null;
  if (event === "home_leave" && !t.on) { await trygSet(env, { on: true }); return { title: "🛡️ Tryghed slået til", body: "I er taget hjemmefra – jeg holder øje med kameraet og tænder lys i aftes.", tag: "tryg" }; }
  if (event === "home_enter" && t.on) { await trygSet(env, { on: false }); return { title: "🏡 Velkommen hjem", body: "Tryghedstilstand er slået fra.", tag: "tryg" }; }
  return null;
}

/** Kamera ser noget, mens I er væk → alarm med det samme */
export function trygCamAlert(t, ev = {}) {
  if (!t.on) return null;
  const cam = ev.title || ev.app || "Kameraet";
  return { title: `🚨 Bevægelse: ${String(cam).slice(0, 40)}`, body: `${String(ev.text || "Kameraet så noget").slice(0, 120)} – mens I er væk. Tryk for at se.`, tag: "tryg-cam-" + Math.floor(Date.now() / 60000), url: "./#w=cam", urgent: true };
}

const toMin = (hm) => { const [h, m] = String(hm).split(":").map(Number); return h * 60 + m; };
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

/** Skal lampe nr. i være tændt i dette kvarter? Tændt mellem solnedgang og 23:15, skifter lidt tilfældigt. */
export function lampWanted(day, hm, i, sunset) {
  const m = toMin(hm), start = toMin(sunset) + 20, end = toMin(LIGHTS_OFF_AT);
  if (m < start || m >= end) return false;
  const slot = Math.floor(m / 15);
  if (i === 0) return hash(`${day}|${slot >> 2}|0`) % 5 !== 0; // "stuelampen" er tændt det meste af tiden (skifter højst hver time)
  return hash(`${day}|${slot}|${i}`) % 3 === 0;
}

export function sunsetFor(day, cached) {
  if (cached && /^\d\d:\d\d$/.test(cached)) return cached;
  return SUNSET[Number(String(day).slice(5, 7)) - 1] || "16:30";
}

/**
 * Køres af cron hvert 5. minut. deps: { setDevice, camSummary }
 * Svar: beskeder der skal pushes.
 */
export async function trygCron(env, { day, hm }, deps) {
  const t = await trygGet(env);
  if (!t.on) return [];
  const msgs = [];
  // Lys: kun når kvarteret skifter (hm slutter på :00/:15/:30/:45 ± 4 min) – og kun lamper hvis ønske er ændret
  const m = toMin(hm);
  if (t.lights.length && m % 15 < 5) {
    let sun = null;
    try { sun = JSON.parse((await env.FNUG.get("sun:" + day)) || "null"); } catch {}
    const ss = sunsetFor(day, sun && sun.set);
    const prevHm = `${String(Math.floor((m - 15 + 1440) % 1440 / 60)).padStart(2, "0")}:${String((m - 15 + 1440) % 60).padStart(2, "0")}`;
    const fresh = Date.now() - (t.since || 0) < 16 * 60e3; // lige slået til → sæt alle lamper én gang
    for (let i = 0; i < t.lights.length; i++) {
      const want = lampWanted(day, hm, i, ss), before = lampWanted(day, prevHm, i, ss);
      if (want === before && !(fresh && want)) continue;
      // Govee, Mi/Aqara – alle lys fra "Lys"-siden
      try { await deps.setDevice(env, t.lights[i], { on: want }); } catch (e) { if (deps.logError) deps.logError(env, "lights", e); }
    }
  }
  // Aftenbesked
  if (m >= toMin(STATUS_AT) && m < toMin(STATUS_AT) + 10 && (await env.FNUG.get("tryg:status")) !== day) {
    await env.FNUG.put("tryg:status", day, { expirationTtl: 2 * 86400 });
    const hours = Math.max(1, Math.min(24, Math.round((Date.now() - (t.since || Date.now())) / 3600e3)));
    const cam = deps.camSummary ? await deps.camSummary(env, { hours }) : { count: 0 };
    msgs.push(cam.count
      ? { title: "🛡️ Status hjemme", body: `Kameraet har set ${cam.count} ting siden I tog afsted. Tryk for at se dem.`, tag: "tryg-status", url: "./#w=cam" }
      : { title: "🛡️ Alt roligt derhjemme", body: `Ingen bevægelse på kameraet${t.lights.length ? ", og lyset tænder og slukker som om I er hjemme" : ""}. God aften 🐹`, tag: "tryg-status" });
  }
  return msgs;
}
