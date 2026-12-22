// 🛡️ "Vi er væk" – kamera-alarm med det samme, et hus der ser beboet ud, og en "Alt roligt"-besked om aftenen.
// KV: "tryg" = { on, auto, since, bed, liv, morgen, lights:[{id,sku,res,kind,name,dim,role}] }
//     "tryg:lamps" = hvad hver lampe sidst fik besked på (skrives kun når noget skifter) · "tryg:status" = dag for aftenbeskeden.
//
// Aftenen er en lille historie, ikke tilfældige blink: lys i stuen ved skumring, mad i køkkenet, børn i seng, tv-lys,
// en tur på badet, og til sidst flytter lyset op i soveværelset. Tiderne er nye hver dag, men faste for dagen,
// så appen kan vise præcis det, der kommer til at ske.
import { toMin, toHm, sunFallback } from "./sol.mjs";

const KEY = "tryg";
export const MAX_LAMPS = 12;
export const STATUS_AT = "21:30";
const START = 4 * 60;              // et "husdøgn" går fra 04:00 til 04:00
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMPTY = { on: false, auto: false, since: 0, bed: "22:45", liv: 1, morgen: true, lights: [] };

/* ---- Rum ---- */
export const ROLES = ["stue", "koekken", "boern", "bad", "gang", "sove", "kontor", "ude", "andet"];
export function guessRole(name) {
  const n = String(name || "").toLowerCase();
  if (/\bude|udend|have(lys|lamp)|\bhaven?\b|terrasse|garage|carport|indkørsel|hoveddør|facade|altan|outdoor|garden|driveway|porch|patio|\byard|front (door|light)|tree light|net light|ground light/.test(n)) return "ude";
  if (/køk|koek|kitchen|emhætte|spise/.test(n)) return "koekken";
  if (/sove|seng|bedroom/.test(n)) return "sove";
  if (/børn|barn|legerum|kids|nursery|pusle/.test(n)) return "boern";
  if (/\bbad|toilet|\bwc\b|bathroom/.test(n)) return "bad";
  if (/gang|entr|trappe|bryggers|hall|stair/.test(n)) return "gang";
  if (/kontor|office|arbejds|skrivebord/.test(n)) return "kontor";
  if (/stue|sofa|\btv\b|living|alrum/.test(n)) return "stue";
  return "andet";
}

/* ---- Indstillinger ---- */
export async function trygGet(env) {
  try { return { ...EMPTY, ...JSON.parse((await env.FNUG.get(KEY)) || "{}") }; } catch { return { ...EMPTY }; }
}
export function cleanLamp(l) {
  return { id: l.id.slice(0, 80), sku: String(l.sku || "").slice(0, 40), res: String(l.res || "").slice(0, 60), kind: ["aqara", "tuya", "ewe"].includes(l.kind) ? l.kind : "govee",
    name: String(l.name || "Lys").slice(0, 40), dim: !!l.dim, ...(ROLES.includes(l.role) ? { role: l.role } : {}) };
}
export async function trygSet(env, patch = {}) {
  const cur = await trygGet(env);
  const next = { ...cur };
  if (patch.on !== undefined) { next.on = !!patch.on; if (next.on && !cur.on) next.since = Date.now(); }
  if (patch.auto !== undefined) next.auto = !!patch.auto;
  if (patch.morgen !== undefined) next.morgen = !!patch.morgen;
  if (HM.test(patch.bed)) next.bed = patch.bed;
  if (patch.liv !== undefined && [0, 1, 2].includes(Number(patch.liv))) next.liv = Number(patch.liv);
  if (Array.isArray(patch.lights)) next.lights = patch.lights.filter((l) => l && typeof l.id === "string" && l.id).slice(0, MAX_LAMPS).map(cleanLamp);
  if (JSON.stringify(next) !== JSON.stringify(cur)) await env.FNUG.put(KEY, JSON.stringify(next));
  if (next.on !== cur.on) await env.FNUG.delete("tryg:lamps"); // ny tur → alle valgte lamper sættes fra bunden
  return next;
}

/** Hjem/ude fra telefonens geofence. Kun når "automatisk" er slået til. */
export async function trygOnPresence(env, event) {
  const t = await trygGet(env);
  if (!t.auto) return null;
  if (event === "home_leave" && !t.on) { await trygSet(env, { on: true }); return { title: "🛡️ Vi er væk er slået til", body: "I er taget hjemmefra. Jeg holder øje med kameraet og får huset til at se beboet ud i aften.", tag: "tryg" }; }
  if (event === "home_enter" && t.on) { await trygSet(env, { on: false }); return { title: "🏡 Velkommen hjem", body: "Vi er væk er slået fra igen.", tag: "tryg" }; }
  return null;
}

/** Kamera ser noget, mens I er væk → alarm med det samme */
export function trygCamAlert(t, ev = {}) {
  if (!t.on) return null;
  const cam = ev.title || ev.app || "Kameraet";
  return { title: `🚨 Bevægelse: ${String(cam).slice(0, 40)}`, body: `${String(ev.text || "Kameraet så noget").slice(0, 120)} – mens I er væk. Tryk for at se.`, tag: "tryg-cam-" + Math.floor(Date.now() / 60000), url: "./#w=cam", urgent: true };
}

/* ---- Aftenens historie ---- */
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; h = Math.imul(h, 3266489909); return (h ^ (h >>> 16)) >>> 0; }
const lampKey = (l) => [l.kind || "govee", l.id, l.res || ""].join(":");
export const roleOf = (l, groups = []) => {
  if (ROLES.includes(l.role)) return l.role;
  const g = groups.find((x) => (x.members || []).includes(lampKey(l)));
  const r = g ? (ROLES.includes(g.type) ? g.type : guessRole(g.name)) : "andet";
  return r !== "andet" ? r : guessRole(l.name);
};

/**
 * Hele husdøgnet for alle lamper: [{ key, name, role, segs: [[fra, til, lysstyrke|null], …] }]
 * Minutter fra midnat; efter midnat tælles videre (25:30 = 1530). Alt ligger på hele 5 minutter, som baggrundsjobbet kører.
 */
export function simDay(day, opts, lamps, sun, groups = []) {
  const o = { ...EMPTY, ...opts }, liv = Number(o.liv) || 0;
  const wd = new Date(day + "T12:00:00Z").getUTCDay(), lateNight = wd === 5 || wd === 6, sleepIn = wd === 6 || wd === 0;
  const s = sun || sunFallback(day);
  const R = (tag) => hash(`${day}|${tag}`) / 4294967296;
  const B = (tag, a, b) => a + R(tag) * (b - a);
  let bed = toMin(HM.test(o.bed) ? o.bed : EMPTY.bed);
  if (bed < 12 * 60) bed += 1440;                                   // sengetid efter midnat
  bed += (lateNight ? 45 : 0) + B("bed", -20, 20);
  const dark = toMin(s.set) + B("dark", -15, 20), light = toMin(s.rise) + 10;
  const wake = sleepIn ? B("wake", 460, 530) : B("wake", 370, 400);
  const counts = {};

  return lamps.map((l) => {
    const role = roleOf(l, groups), n = (counts[role] = (counts[role] ?? -1) + 1), k = lampKey(l);
    const r = (tag, a, b) => B(`${k}|${tag}`, a, b), p = (tag) => R(`${k}|${tag}`);
    const segs = [];
    const eve = (a, b, bri = null) => push(Math.max(a, dark), b, bri);
    const burst = (tag, at, a, b, bri) => eve(at, at + r(tag, a, b), bri);
    function push(a, b, bri = null) { const A = Math.round(a / 5) * 5; let E = Math.round(b / 5) * 5; if (b - a < 3) return; if (E <= A) E = A + 5; segs.push([A, E, l.dim ? bri : null]); }

    if (role === "stue" && n === 0) {
      const tv = r("tv", 1205, 1255), end = bed - r("end", 5, 15);
      eve(dark, Math.min(tv, end), 85); if (tv < end) eve(tv, end, 45);
    } else if (role === "stue" || role === "andet") {
      const a = dark + r("a", 10, 55), b = bed - r("b", 15, 75);
      if (liv && p("gap") < 0.35 && b - a > 120) { const g = r("g", a + 45, b - 50); eve(a, g, 60); eve(g + r("gl", 20, 40), b, 50); } else eve(a, b, 55);
    } else if (role === "koekken") {
      eve(r("d1", 990, 1030), r("d2", 1110, 1145), 100);              // aftensmad
      if (n === 0) {
        burst("kaf", r("kafat", 1185, 1245), 10, 20, 80);             // kaffe
        if (liv > 1) burst("snk", r("snkat", 1265, 1300), 5, 10, 70);
        burst("ryd", bed - r("rydat", 22, 34), 5, 10, 70);            // rydder op
      }
    } else if (role === "boern") {
      eve(r("b1", 1065, 1100), r("b2", 1155, 1190), 60);              // i seng
    } else if (role === "bad") {
      const c = 1 + liv, span = (bed - 50 - dark) / c;
      if (span > 25) for (let i = 0; i < c; i++) burst("t" + i, dark + span * i + r("at" + i, 5, span - 12), 5, 12, 80);
      push(bed - 12, bed - 1, 70);                                    // tandbørstning
      if (p("nat") < 0.3 && bed + 90 < 1620) push(r("natat", bed + 90, 1620), r("natat", bed + 90, 1620) + 5, 20);
    } else if (role === "gang") {
      eve(dark + r("h", 0, 15), dark + r("h2", 25, 50), 70);
      for (let i = 0; i <= liv; i++) burst("t" + i, r("at" + i, dark + 60, Math.max(dark + 61, bed - 40)), 5, 10, 60);
      eve(bed - 10, bed + 5, 50);
    } else if (role === "sove") {
      if (liv) burst("tøj", r("tojat", 1120, 1220), 8, 15, 60);
      push(Math.max(bed - 6, dark), Math.max(bed - 6, dark) + r("laes", 12, 32), 35); // læser lidt
    } else if (role === "kontor") {
      if (p("k") < 0.45 + liv * 0.2) { const a = r("ka", 1140, 1215); eve(a, a + r("kl", 35, 80), 75); }
    } else if (role === "ude") {
      eve(dark - 5, bed + r("u", 5, 20));
    }
    // Morgen – kun hvis det stadig er mørkt
    if (o.morgen) {
      const end = Math.min(light, wake + 80), m = (a, b, bri) => { if (Math.min(b, end) - a >= 4) push(a, Math.min(b, end), bri); };
      if (role === "sove") m(wake, wake + r("m", 10, 20), 40);
      else if (role === "bad") m(wake + 6, wake + r("m", 16, 24), 80);
      else if (role === "gang") m(wake + 20, wake + 30, 60);
      else if (role === "koekken" && n === 0) m(wake + r("m", 18, 26), wake + 75, 90);
      else if (role === "stue" && n === 0 && p("ms") < 0.6) m(wake + 28, wake + 70, 60);
    }
    // Saml det, der rører hinanden
    segs.sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const x of segs) { const q = out[out.length - 1]; if (q && x[0] <= q[1] && x[2] === q[2]) q[1] = Math.max(q[1], x[1]); else if (q && x[0] < q[1]) { if (x[1] > q[1]) out.push([q[1], x[1], x[2]]); } else out.push([...x]); }
    return { key: k, name: l.name, role, segs: out };
  });
}
/** Husdøgn og minut: kl. 01:30 hører til aftenen før */
export function simClock({ day, min }) {
  if (min >= START) return { day, min };
  return { day: new Date(Date.parse(day + "T12:00:00Z") - 86400e3).toISOString().slice(0, 10), min: min + 1440 };
}
export function laneAt(lane, min) { const x = lane.segs.find((q) => min >= q[0] && min < q[1]); return x ? { on: true, bri: x[2] } : { on: false, bri: null }; }

/** De næste aftener til appen, så man kan se at de er forskellige */
export function simPreview(t, clock, groups = [], days = 3) {
  const first = simClock(clock);
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(Date.parse(first.day + "T12:00:00Z") + i * 86400e3).toISOString().slice(0, 10);
    return { day, lanes: simDay(day, t, t.lights, clock.sun, groups) };
  });
}

/** Sæt de valgte lamper, som planen siger lige nu. Kun ændringer sendes; fejler en lampe, prøves den højst 3 gange. */
export async function trygApply(env, t, clock, deps, { slow = false } = {}) {
  if (!t.on || !t.lights.length) return 0;
  const c = simClock(clock), at = Math.floor(c.min / 5) * 5;
  const lanes = simDay(c.day, t, t.lights, clock.sun, deps.groups || []);
  let st = {}; try { st = JSON.parse((await env.FNUG.get("tryg:lamps")) || "{}"); } catch {}
  const first = !Object.keys(st).length, before = JSON.stringify(st);
  let n = 0;
  for (let i = 0; i < lanes.length; i++) {
    const w = laneAt(lanes[i], at), v = w.on ? "1" + (w.bri ? ":" + w.bri : "") : "0", old = st[lanes[i].key];
    if (old && old.v === v && (!old.f || old.f >= 3)) continue;
    if (slow && !first && n && deps.wait) await deps.wait(2500 + (hash(c.day + at + i) % 9000)); // ét menneske – ikke alt på samme sekund
    try { await deps.setDevice(env, t.lights[i], w.on ? { on: true, ...(w.bri ? { bri: w.bri } : {}) } : { on: false }); st[lanes[i].key] = { v }; n++; }
    catch (e) { st[lanes[i].key] = { v, f: old && old.v === v ? (old.f || 0) + 1 : 1 }; if (deps.logError) deps.logError(env, "lights", e); }
  }
  if (JSON.stringify(st) !== before) await env.FNUG.put("tryg:lamps", JSON.stringify(st), { expirationTtl: 40 * 86400 });
  return n;
}

/**
 * Køres af cron hvert 5. minut. clock = homeClock() (husets tid og sol). deps: { setDevice, camSummary, groups, wait }
 * Svar: beskeder der skal pushes.
 */
export async function trygCron(env, clock, deps) {
  const t = await trygGet(env);
  if (!t.on) return [];
  const msgs = [];
  await trygApply(env, t, clock, deps, { slow: true });
  const m = toMin(clock.hm);
  if (m >= toMin(STATUS_AT) && m < toMin(STATUS_AT) + 10 && (await env.FNUG.get("tryg:status")) !== clock.day) {
    await env.FNUG.put("tryg:status", clock.day, { expirationTtl: 2 * 86400 });
    const hours = Math.max(1, Math.min(24, Math.round((Date.now() - (t.since || Date.now())) / 3600e3)));
    const cam = deps.camSummary ? await deps.camSummary(env, { hours }) : { count: 0 };
    msgs.push(cam.count
      ? { title: "🛡️ Status hjemme", body: `Kameraet har set ${cam.count} ting siden I tog afsted. Tryk for at se dem.`, tag: "tryg-status", url: "./#w=cam" }
      : { title: "🛡️ Alt roligt derhjemme", body: `Ingen bevægelse på kameraet${t.lights.length ? ", og huset ser beboet ud" : ""}. God aften 🐹`, tag: "tryg-status" });
  }
  return msgs;
}
export { toHm };
