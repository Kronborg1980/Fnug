// Fnug bliver klogere: feedback (👍/👎), "det kunne jeg ikke"-øjeblikke og ugentlige forbedringsidéer.
import { logError } from "./core.mjs";
import { memAdd } from "./memory.mjs";

const getList = async (env, k) => { try { return JSON.parse((await env.FNUG.get(k)) || "[]"); } catch { return []; } };
const putList = (env, k, list, max) => env.FNUG.put(k, JSON.stringify(list.slice(-max)));

// 👍/👎 på et svar. En 👎 med en kommentar bliver til en stil-regel i hukommelsen ("🎨 Sådan vil jeg have svar").
export async function addFeedback(env, { good, note, question, answer }) {
  const item = { at: Date.now(), good: !!good, note: String(note || "").trim().slice(0, 200), q: String(question || "").slice(0, 200), a: String(answer || "").slice(0, 300) };
  const list = await getList(env, "learn:feedback");
  list.push(item);
  await putList(env, "learn:feedback", list, 100);
  let rule = null;
  if (!item.good && item.note) {
    try { rule = (await memAdd(env, { text: item.note, cat: "stil", src: "feedback" })).item; }
    catch (e) { console.warn("[fnug:learn] stil-regel ikke gemt", e && e.message); }
  }
  return { ok: true, rule };
}

// Når Fnug ikke kunne hjælpe (manglende værktøj, fejl) – bruges til ugentlige idéer
export function detectMiss(reply, toolErrors = []) {
  const t = String(reply || "").toLowerCase();
  if (/kan (jeg )?ikke (endnu|det)|det kan jeg ikke|har ikke adgang|ikke muligt for mig|skal jeg få det bygget/.test(t)) return "kunne ikke";
  if (toolErrors.length) return "fejl: " + toolErrors.slice(0, 2).join("; ").slice(0, 120);
  return null;
}
export async function logMiss(env, question, reason) {
  const list = await getList(env, "learn:misses");
  list.push({ at: Date.now(), q: String(question || "").slice(0, 200), reason: String(reason || "").slice(0, 140) });
  await putList(env, "learn:misses", list, 60);
}

export async function getIdeas(env) { return getList(env, "learn:ideas"); }
export async function dropIdea(env, id) {
  const list = (await getIdeas(env)).filter((x) => x.id !== id);
  await env.FNUG.put("learn:ideas", JSON.stringify(list));
  return list;
}

async function liteJSON(env, prompt) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${env.LITE_MODEL || "gemini-3.1-flash-lite"}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": env.GEMINI_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", maxOutputTokens: 900 } }),
  });
  if (!r.ok) throw new Error("AI HTTP " + r.status);
  const d = await r.json();
  const t = (d.candidates?.[0]?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join("");
  return JSON.parse(t.replace(/^```json|```$/g, "").trim());
}

// Søndag aften: kig på ugens "kunne ikke"-øjeblikke og 👎 og foreslå 1-3 forbedringer Fnug kan bygge
export async function weeklyIdeas(env, { day, hm, weekday, tools = [] }) {
  if (weekday !== 0 || hm < (env.IDEAS_TIME || "18:00") || hm >= "21:00") return [];
  if (await env.FNUG.get("learn:ideas-week:" + day)) return [];
  await env.FNUG.put("learn:ideas-week:" + day, "1", { expirationTtl: 3 * 86400 });
  const weekAgo = Date.now() - 7 * 86400e3;
  const misses = (await getList(env, "learn:misses")).filter((m) => m.at > weekAgo);
  const bad = (await getList(env, "learn:feedback")).filter((f) => f.at > weekAgo && !f.good);
  if (!misses.length && !bad.length) return [];
  let j;
  try {
    j = await liteJSON(env, `Du er produktudvikler på "Fnug", en personlig dansk AI-hjælper (mail, kalender, husk-liste, strøm/solceller, bil, træning, nyheder, alarmer).
Fnug kan allerede: ${tools.join(", ")}.
Her er ugens situationer, hvor Fnug ikke kunne hjælpe, og svar brugeren ikke var glad for:
${misses.map((m) => `- Spurgte: "${m.q}" (${m.reason})`).join("\n")}
${bad.map((f) => `- 👎 på svar til "${f.q}"${f.note ? ` – kommentar: "${f.note}"` : ""}`).join("\n")}
Foreslå 1-3 KONKRETE nye funktioner eller forbedringer, som ville have hjulpet. Kun ting der kan bygges i en Cloudflare Worker uden nye betalte tjenester. Undgå noget Fnug allerede kan.
Svar KUN med JSON: {"ideas":[{"title":"kort titel","why":"én sætning: hvorfor (henvis til hvad han spurgte om)","spec":"hvad funktionen skal gøre, konkret"}]}`);
  } catch (e) {
    await logError(env, "ai", "Ugens idéer: " + (e && e.message));
    return [];
  }
  const ideas = (j.ideas || []).slice(0, 3).map((x) => ({ id: crypto.randomUUID().slice(0, 8), at: Date.now(), title: String(x.title || "").slice(0, 80), why: String(x.why || "").slice(0, 200), spec: String(x.spec || "").slice(0, 1200) })).filter((x) => x.title && x.spec);
  if (!ideas.length) return [];
  const all = [...(await getIdeas(env)), ...ideas].slice(-9);
  await env.FNUG.put("learn:ideas", JSON.stringify(all));
  return [{ title: `💡 Fnug har ${ideas.length} idé${ideas.length > 1 ? "er" : ""} til at blive bedre`, body: ideas.map((i) => i.title).join(" · ").slice(0, 160), tag: "ideas", url: "./#ideer" }];
}
