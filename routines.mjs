// 🌙 Rutiner: ét ord → flere ting på én gang. Kræver altid Lasses Ja (vises som ét kort med alle trin).
import { allDevices, setDevice } from "./groups.mjs";
import { ecoConfigured, ecoControl } from "./ecovacs.mjs";

export const ROUTINES = {
  godnat: { icon: "🌙", title: "Godnat", steps: ["lights_off", "car_cheap", "tomorrow"] },
  hjemmefra: { icon: "👋", title: "Jeg tager hjemmefra", steps: ["lights_off", "vacuum_start"] },
};

const ALIASES = [
  [/god ?nat|sove|seng|i seng/i, "godnat"],
  [/hjemmefra|ud af døren|går ud|tager afsted|forlader|ude/i, "hjemmefra"],
];
export function findRoutine(name) {
  const n = String(name || "").toLowerCase().trim();
  if (ROUTINES[n]) return n;
  for (const [re, k] of ALIASES) if (re.test(n)) return k;
  return null;
}

const STEP_TEXT = {
  lights_off: "💡 Sluk alle lys og stik der er tændt",
  car_cheap: "🚗 Bilen lader på den billigste strøm inden kl. 07 (hvis den ikke allerede lader)",
  vacuum_start: "🧹 Start robotstøvsugeren",
  tomorrow: "📅 Vis morgendagens første aftale",
};
export function describeRoutine(key, env) {
  const r = ROUTINES[key];
  const lines = r.steps
    .filter((s) => (s === "vacuum_start" ? ecoConfigured(env) : s === "car_cheap" ? !!env.GROWATT_APP_KEY : true))
    .map((s) => STEP_TEXT[s]);
  return { icon: r.icon, title: "Rutine: " + r.title, lines, body: "" };
}

// deps: { carStatus, carCommand, carUntilMs, listEvents, tz }
export async function runRoutine(env, key, deps = {}) {
  const r = ROUTINES[key];
  if (!r) throw new Error("Ukendt rutine – prøv 'godnat' eller 'jeg tager hjemmefra'");
  const done = [];
  for (const step of r.steps) {
    try {
      if (step === "lights_off") {
        const { items } = await (deps.allDevices || allDevices)(env);
        const on = items.filter((d) => d.on && d.online !== false);
        let n = 0;
        for (const d of on) { try { await (deps.setDevice || setDevice)(env, d, { on: false }); n++; } catch {} }
        done.push(on.length ? `💡 Slukkede ${n} af ${on.length}` : "💡 Alt var allerede slukket");
      } else if (step === "vacuum_start" && ecoConfigured(env)) {
        const v = await (deps.ecoControl || ecoControl)(env, { action: "start" });
        done.push(`🧹 ${v.robot} ${v.did}`);
      } else if (step === "car_cheap" && env.GROWATT_APP_KEY && deps.carStatus) {
        const s = await deps.carStatus(env, {});
        if (!s.linked) continue;
        if (s.charging === true || s.mode === "cheap" || s.mode === "grid") done.push("🚗 Bilen er allerede sat til at lade");
        else { const note = await deps.carCommand(env, { mode: "cheap" }, deps.carUntilMs("07:00", deps.tz)); done.push("🚗 " + note); }
      } else if (step === "tomorrow" && deps.listEvents) {
        const ev = (await deps.listEvents()).filter((e) => !e.error && String(e.start).length > 10);
        done.push(ev[0] ? `📅 I morgen: ${String(ev[0].start).slice(11, 16)} ${ev[0].title}` : "📅 Ingen aftaler i morgen – sov godt");
      }
    } catch (e) {
      done.push(`⚠️ ${STEP_TEXT[step] ? STEP_TEXT[step].replace(/^\S+\s/, "") : step}: ${String(e.message || e).slice(0, 80)}`);
    }
  }
  return `${r.icon} ${r.title}\n` + done.join("\n");
}
