// 🎂 Fødselsdage: 5 dage før giver Fnug besked med 3 gaveidéer – ud fra det han ved om personen.
// Kilder: datoer i Fnugs hukommelse + aftaler i kalenderen med "fødselsdag" i titlen. Kører én gang om dagen kl. 9.
import { memList, upcomingDates, isSensitive } from "./memory.mjs";

const BDAY = /fødselsdag|birthday|bursdag|🎂|årsdag|bryllupsdag/i;
const DAYS_BEFORE = 5;

export function personFrom(text) {
  return String(text || "")
    .replace(/🎂/g, "")
    .replace(/\b(har\s+)?(fødselsdag|birthday|bursdag|årsdag|bryllupsdag)\b/gi, "")
    .replace(/\b(den|d\.)\s+\d{1,2}\.?(\s*\w+)?/gi, "")
    .replace(/[-–:,.!]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "nogen";
}

function addDays(day, n) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// deps: { listEvents(fromIso, toIso), ai(prompt) → tekst | null }
export async function birthdayCron(env, { day, hm }, deps = {}) {
  if (hm < "09:00" || hm >= "09:10") return [];
  if ((await env.FNUG.get("set:bdays")) === "off") return [];
  const mem = await memList(env);
  const found = [];
  for (const m of upcomingDates(mem, day, DAYS_BEFORE)) {
    if (m.inDays === DAYS_BEFORE && BDAY.test(m.text + " " + (m.cat || ""))) found.push({ key: "m" + m.id, who: personFrom(m.text), text: m.text });
  }
  if (deps.listEvents) {
    const t = addDays(day, DAYS_BEFORE);
    try {
      for (const e of await deps.listEvents(t + "T00:00", t + "T23:59")) {
        if (!e.error && BDAY.test(e.title || "")) found.push({ key: "c" + (e.id || e.title), who: personFrom(e.title), text: e.title });
      }
    } catch {}
  }
  const msgs = [];
  const year = day.slice(0, 4);
  for (const f of found.slice(0, 3)) {
    const k = `bday:${f.key}:${year}`.slice(0, 200);
    if (await env.FNUG.get(k)) continue;
    await env.FNUG.put(k, "1", { expirationTtl: 30 * 86400 });
    // Hvad ved Fnug om personen? (aldrig følsomme ting)
    const name = f.who.split(" ")[0].toLowerCase();
    const about = mem.filter((m) => name.length > 2 && m.text.toLowerCase().includes(name) && !isSensitive(m.text)).map((m) => m.text).slice(0, 8);
    let ideas = "";
    if (deps.ai) {
      try {
        ideas = await deps.ai(`Foreslå 3 korte, konkrete gaveidéer på dansk (én linje hver, start med "• ", ingen priser over 500 kr) til ${f.who}. ${about.length ? "Det ved vi: " + about.join("; ") : "Vi ved ikke så meget – hold det bredt og hyggeligt."} Svar kun med de 3 linjer.`);
      } catch {}
    }
    msgs.push({
      title: `🎂 Om ${DAYS_BEFORE} dage: ${f.who}`,
      body: (String(ideas || "").trim().split("\n").filter((l) => l.trim()).slice(0, 3).join("\n") || "Tid til at finde en gave 🎁") + "\n🐹 Spørg mig, hvis du vil have flere idéer",
      tag: "bday-" + f.key.slice(0, 30), url: "./#chat",
    });
  }
  return msgs;
}
