// Fnugs hukommelse: ting Lasse har fortalt, som Fnug skal huske på tværs af samtaler.
// Ligger i KV-nøglen "memory". Lasse kan se, rette og slette alt i appen (⚙️ → 🧠).

export const MEM_MAX = 250;          // maks. antal ting
export const MEM_TEXT_MAX = 220;     // maks. tegn pr. ting
export const MEM_CATS = {
  person: "👥 Personer",
  dato: "🎂 Datoer",
  vane: "🔁 Vaner",
  præference: "💛 Kan lide / ikke lide",
  hjem: "🏡 Hjem og ting",
  fakta: "📌 Andet",
  stil: "🎨 Sådan vil jeg have svar",
};

// Ting Fnug aldrig må gemme (kodeord, kortnumre, CPR, koder …)
const BLOCK = [
  /\b(kodeord|password|adgangskode|pinkode|pin-kode|pin kode|pin)\b/i,
  /\b\d{6}-?\d{4}\b/,                              // CPR
  /\b(?:\d[ -]?){13,19}\b/,                        // kortnummer / kontonummer
  /\b(api[- ]?nøgle|api[- ]?key|token|secret|hemmelig nøgle)\b/i,
  /\bAIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}/,
];
export function isSensitive(text) {
  return BLOCK.some((r) => r.test(String(text || "")));
}

const norm = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim();
const words = (s) => new Set(norm(s).split(" ").filter((w) => w.length > 2));
// Hvor ens er to tekster? (0..1) – bruges til at undgå dubletter og finde "den samme" ting
export function similarity(a, b) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
}

export async function memList(env) {
  try { return JSON.parse((await env.FNUG.get("memory")) || "[]"); } catch { return []; }
}
async function memSave(env, list) {
  await env.FNUG.put("memory", JSON.stringify(list.slice(-MEM_MAX)));
}

const cleanDate = (d) => {
  const m = String(d || "").match(/^(?:(\d{4})-)?(\d{1,2})-(\d{1,2})$/);
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return null;
  return `${m[1] ? m[1] + "-" : ""}${String(+m[2]).padStart(2, "0")}-${String(+m[3]).padStart(2, "0")}`;
};

// Gem en ting. Er der allerede noget næsten ens, opdateres det i stedet (ingen dubletter).
export async function memAdd(env, { text, cat, date, src = "chat" }) {
  text = String(text || "").replace(/\s+/g, " ").trim().slice(0, MEM_TEXT_MAX);
  if (!text) throw new Error("Tom hukommelse");
  if (isSensitive(text)) throw new Error("Det gemmer jeg ikke – kodeord, kortnumre, CPR og nøgler skal ikke ligge i min hukommelse 🔒");
  if (!MEM_CATS[cat]) cat = date ? "dato" : "fakta";
  const d = cleanDate(date);
  const list = await memList(env);
  const same = list.find((m) => similarity(m.text, text) >= 0.8);
  if (same) {
    if (same.text === text && same.cat === cat && (same.date || null) === d) return { item: same, updated: false, unchanged: true };
    Object.assign(same, { text, cat, date: d, at: Date.now() });
    await memSave(env, list);
    return { item: same, updated: true };
  }
  const item = { id: crypto.randomUUID().slice(0, 8), text, cat, date: d, at: Date.now(), src };
  list.push(item);
  await memSave(env, list);
  return { item, updated: false };
}

export async function memUpdate(env, id, patch) {
  const list = await memList(env);
  const m = list.find((x) => x.id === id);
  if (!m) throw new Error("Findes ikke");
  if (patch.text !== undefined) {
    const t = String(patch.text).replace(/\s+/g, " ").trim().slice(0, MEM_TEXT_MAX);
    if (!t) throw new Error("Tom hukommelse");
    if (isSensitive(t)) throw new Error("Det gemmer jeg ikke 🔒");
    m.text = t;
  }
  if (patch.cat !== undefined && MEM_CATS[patch.cat]) m.cat = patch.cat;
  if (patch.date !== undefined) m.date = cleanDate(patch.date);
  m.at = Date.now();
  await memSave(env, list);
  return m;
}

// Slet via id, eller via tekst (den der ligner mest)
export async function memForget(env, { id, text }) {
  const list = await memList(env);
  let idx = id ? list.findIndex((m) => m.id === id) : -1;
  if (idx < 0 && text) {
    let best = 0;
    list.forEach((m, i) => { const s = similarity(m.text, text); if (s > best) { best = s; idx = i; } });
    if (best < 0.5) idx = -1;
  }
  if (idx < 0) return null;
  const [gone] = list.splice(idx, 1);
  await memSave(env, list);
  return gone;
}

export async function memClear(env) {
  await env.FNUG.delete("memory");
}

export function memSearch(list, query) {
  const q = String(query || "").trim();
  if (!q) return list.slice(-30);
  return list.map((m) => ({ m, s: Math.max(similarity(m.text, q), norm(m.text).includes(norm(q)) ? 1 : 0) }))
    .filter((x) => x.s > 0.3).sort((a, b) => b.s - a.s).slice(0, 15).map((x) => x.m);
}

// Datoer (fødselsdage, årsdage …) der falder inden for de næste `days` dage. today = "YYYY-MM-DD".
export function upcomingDates(list, today, days = 7) {
  const [y, mo, d] = today.split("-").map(Number);
  const base = Date.UTC(y, mo - 1, d);
  const out = [];
  for (const m of list) {
    if (!m.date) continue;
    const [mm, dd] = m.date.slice(-5).split("-").map(Number);
    let t = Date.UTC(y, mm - 1, dd);
    if (t < base) t = Date.UTC(y + 1, mm - 1, dd);
    const inDays = Math.round((t - base) / 86400000);
    if (inDays <= days) out.push({ ...m, inDays });
  }
  return out.sort((a, b) => a.inDays - b.inDays);
}

// Kort tekst til AI'ens systemprompt (nyeste først, grupperet)
export function memForPrompt(list, max = 120) {
  list = list.filter((m) => m.cat !== "stil");
  if (!list.length) return "(intet endnu)";
  const recent = list.slice(-max);
  const by = {};
  for (const m of recent) (by[m.cat] ||= []).push(m);
  return Object.entries(MEM_CATS).filter(([k]) => by[k]).map(([k, label]) =>
    `${label}:\n` + by[k].map((m) => `- [${m.id}] ${m.text}${m.date ? ` (dato: ${m.date})` : ""}`).join("\n")).join("\n");
}

// Lasses ønsker til Fnugs svar (fra 👎-kommentarer eller "svar kortere" osv.)
export function styleForPrompt(list) {
  const s = list.filter((m) => m.cat === "stil").slice(-12);
  return s.length ? s.map((m) => `- ${m.text}`).join("\n") : "(ingen endnu)";
}
