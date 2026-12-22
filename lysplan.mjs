// 🕯️ Lys-planer: "Stuen fra solnedgang til 22:30". Tegnes i appen på et døgn og kører selv.
// KV: "lysplan" = [{ id, on, g|d, name, from, to, days, bri }] · "lysplan:ran" = hvilke skift der er kørt (én nøgle for alle)
// from/to er "HH:MM" eller følger solen: "set", "set+15", "rise-30". Klokken er husets (sol.mjs).
import { toMin } from "./sol.mjs";

const HM = /^([01]\d|2[0-3]):[0-5]\d$/, SUN = /^(set|rise)([+-]\d{1,3})?$/;
const s = (v, n) => String(v ?? "").trim().slice(0, n);
export const validTime = (t) => HM.test(t) || (SUN.test(t) && Math.abs(Number(String(t).match(SUN)[2] || 0)) <= 180);
export function resolveTime(t, sun) {
  if (HM.test(t)) return toMin(t);
  const m = SUN.exec(t); if (!m) return null;
  return (((toMin(sun[m[1]]) + Number(m[2] || 0)) % 1440) + 1440) % 1440;
}
export function cleanPlan(p, i = 0) {
  if (!p || !validTime(p.from) || !validTime(p.to) || p.from === p.to) return null;
  const g = s(p.g, 30), d = s(p.d, 140);
  if (!g && !d) return null;
  const bri = Math.round(Number(p.bri));
  return { id: s(p.id, 30).replace(/[^\w-]/g, "") || "p" + Date.now().toString(36) + i, on: p.on !== false, ...(g ? { g } : { d }), name: s(p.name, 40), from: p.from, to: p.to,
    days: [...new Set((Array.isArray(p.days) ? p.days : []).map(Number).filter((x) => x >= 0 && x <= 6))], bri: p.bri != null && bri >= 1 && bri <= 100 ? bri : null };
}
export async function getPlans(env) { try { return JSON.parse((await env.FNUG.get("lysplan")) || "[]"); } catch { return []; } }
export async function savePlans(env, list) {
  if (!Array.isArray(list)) throw new Error("Forkert format");
  const clean = list.slice(0, 40).map(cleanPlan).filter(Boolean), seen = new Set();
  for (const p of clean) { while (seen.has(p.id)) p.id += "x"; seen.add(p.id); }
  await env.FNUG.put("lysplan", JSON.stringify(clean));
  return clean;
}
const span = (p, sun) => { const a = resolveTime(p.from, sun); let b = resolveTime(p.to, sun); if (b <= a) b += 1440; return [a, b]; };
const target = (p) => (p.g ? "g:" + p.g : "d:" + p.d);
/** Er planen i gang lige nu? */
export function planActive(p, clock) {
  if (!p.on) return false;
  const [a, b] = span(p, clock.sun);
  return [0, -1].some((o) => (!p.days.length || p.days.includes((clock.weekday + o + 7) % 7)) && clock.min >= a + o * 1440 && clock.min < b + o * 1440);
}

/** Cron hvert 5. minut. deps: { groups, resolveKeys, setMany, skip:Set, logError } */
export async function planCron(env, clock, deps) {
  const plans = (await getPlans(env)).filter((p) => p.on);
  if (!plans.length) return 0;
  let ran = {}; try { ran = JSON.parse((await env.FNUG.get("lysplan:ran")) || "{}"); } catch {}
  let n = 0;
  for (const p of plans) {
    const [a, b] = span(p, clock.sun);
    for (const o of [0, -1]) {
      if (p.days.length && !p.days.includes((clock.weekday + o + 7) % 7)) continue;
      const base = o ? new Date(Date.parse(clock.day + "T12:00:00Z") - 86400e3).toISOString().slice(0, 10) : clock.day;
      for (const [edge, on] of [[a, true], [b, false]]) {
        const late = clock.min - (edge + o * 1440), mark = p.id + (on ? ":a" : ":b");
        if (late < 0 || late >= 10 || ran[mark] === base) continue;
        ran[mark] = base; n++;
        if (!on && plans.some((q) => q !== p && target(q) === target(p) && planActive(q, clock))) continue; // en anden plan holder lyset tændt
        const keys = p.g ? (deps.groups.find((g) => g.id === p.g) || { members: [] }).members : [p.d];
        const list = await deps.resolveKeys(keys.filter((k) => !(deps.skip && deps.skip.has(k))));
        const r = await deps.setMany(env, list, on ? { on: true, ...(p.bri ? { bri: p.bri } : {}) } : { on: false });
        if (r.fail.length && deps.logError) deps.logError(env, "lights", new Error("Lys-plan: " + r.fail.join(", ")));
      }
    }
  }
  if (n) {
    const ids = new Set(plans.map((p) => p.id));
    for (const k of Object.keys(ran)) if (!ids.has(k.split(":")[0])) delete ran[k];
    await env.FNUG.put("lysplan:ran", JSON.stringify(ran), { expirationTtl: 3 * 86400 });
  }
  return n;
}
