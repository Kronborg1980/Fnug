// Nyheder til Fnug: overskrifter fra DR og færøske nyheder, kort morgen-overblik og "breaking" push.
// Ingen KV-skrivninger i det daglige tjek – kun når der faktisk sendes en breaking-besked.
import { logError } from "./core.mjs";

export const DEFAULT_FEEDS = [
  { name: "DR", url: "https://www.dr.dk/nyheder/service/feeds/senestenyt" },
  { name: "DR", url: "https://www.dr.dk/nyheder/service/feeds/allenyheder" },
  { name: "Færøerne", url: "https://news.google.com/rss/search?q=F%C3%A6r%C3%B8erne&hl=da&gl=DK&ceid=DK:da" },
];
export const MAX_BREAKING_PER_DAY = 4;

const decode = (s) => String(s || "")
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/<[^>]+>/g, "")
  .replace(/&amp;/g, "&")
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
  .replace(/\s+/g, " ").trim();
const tag = (xml, t) => { const m = xml.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, "i")); return m ? decode(m[1]) : ""; };

// Læs et RSS-feed til en liste af {title, link, at, source}
export function parseRss(xml, source = "") {
  const items = [];
  for (const m of String(xml || "").matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const it = m[0];
    const title = tag(it, "title");
    if (!title) continue;
    const at = Date.parse(tag(it, "pubDate") || tag(it, "dc:date")) || 0;
    const src = tag(it, "source") || source;
    items.push({ title: title.slice(0, 200), link: tag(it, "link"), at, source: src, desc: tag(it, "description").slice(0, 400) });
  }
  return items;
}

const feedsOf = (env) => {
  try { if (env.NEWS_FEEDS) return JSON.parse(env.NEWS_FEEDS); } catch {}
  return DEFAULT_FEEDS;
};

// Hent alle feeds (cachet 10 min hos Cloudflare), fjern dubletter, nyeste først
export async function fetchNews(env, { hours = 18, max = 40 } = {}) {
  const since = Date.now() - hours * 3600e3;
  const lists = await Promise.all(feedsOf(env).map(async (f) => {
    try {
      const r = await fetch(f.url, { headers: { "user-agent": "Fnug/1.0 (personlig nyhedslæser)" }, cf: { cacheTtl: 600, cacheEverything: true } });
      if (!r.ok) throw new Error(`${f.name}: HTTP ${r.status}`);
      return parseRss(await r.text(), f.name).map((x) => ({ ...x, feed: f.name }));
    } catch (e) {
      console.warn("[fnug:news]", e && e.message);
      return [];
    }
  }));
  const seen = new Set(), out = [];
  for (const it of lists.flat().sort((a, b) => b.at - a.at)) {
    const k = it.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").slice(0, 60);
    if (seen.has(k) || (it.at && it.at < since)) continue;
    seen.add(k);
    out.push(it);
  }
  if (!out.length && lists.flat().length === 0) await logError(env, "news", "Ingen nyhedsfeeds svarede");
  return out.slice(0, max);
}

export async function liteJSON(env, prompt, maxTokens = 600) {
  if (!env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY mangler");
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${env.LITE_MODEL || "gemini-3.1-flash-lite"}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": env.GEMINI_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", maxOutputTokens: maxTokens } }),
  });
  if (!r.ok) throw new Error("AI HTTP " + r.status);
  const d = await r.json();
  const t = (d.candidates?.[0]?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join("");
  return JSON.parse(t.replace(/^```json|```$/g, "").trim());
}

const list = (items) => items.map((x, i) => `${i}. [${x.feed}] ${x.title}${x.desc ? " – " + x.desc.slice(0, 220) : ""}`).join("\n");

// De vigtigste nyheder lige nu, kort på dansk (til morgenbrief og chat)
export async function newsBrief(env, { count = 6, interests = "" } = {}) {
  const items = await fetchNews(env, { hours: 18, max: 40 });
  if (!items.length) return { items: [], error: "Kunne ikke hente nyheder lige nu" };
  try {
    const j = await liteJSON(env, `Du er nyhedsredaktør for en dansk mand, der bor på Færøerne.${interests ? " Han interesserer sig for: " + interests + "." : ""}
Vælg de ${count} VIGTIGSTE nyheder herunder (store begivenheder i Danmark/verden, og færøske nyheder hvis der er nogen væsentlige). Undgå sladder og småting. Bland gerne emner (indland, udland, Færøerne, økonomi, tech).
For hver: "line" = én kort, neutral dansk overskrift (højst 90 tegn) med en passende emoji først. "sum" = 1–2 sætninger på dansk (højst 220 tegn), der forklarer hvad der er sket, og hvorfor det betyder noget. Brug kun fakta fra teksten.
Nyheder:
${list(items)}
Svar KUN med JSON: {"top":[{"i":<nummer>,"line":"...","sum":"..."}]}`, 1400);
    const top = (j.top || []).filter((t) => items[t.i]).slice(0, count).map((t) => ({ line: String(t.line).slice(0, 110), sum: String(t.sum || "").slice(0, 260), title: items[t.i].title, link: items[t.i].link, source: items[t.i].feed }));
    return { items: top };
  } catch (e) {
    await logError(env, "news", "Nyhedsoverblik: " + (e && e.message));
    return { items: items.slice(0, count).map((x) => ({ line: "📰 " + x.title, sum: x.desc || "", title: x.title, link: x.link, source: x.feed })) };
  }
}

// Breaking news: store nyheder fra de seneste ~15 min, højst 4 om dagen, ikke om natten
export async function breakingCron(env, { day, hm }) {
  if ((await env.FNUG.get("set:newsAlerts")) === "off") return [];
  if (hm < (env.QUIET_TO || "07:00") || hm >= (env.QUIET_FROM || "22:00")) return [];
  const sentToday = Number(await env.FNUG.get("news:brk:" + day)) || 0;
  if (sentToday >= MAX_BREAKING_PER_DAY) return [];
  const fresh = (await fetchNews(env, { hours: 0.5, max: 15 })).filter((x) => x.at && Date.now() - x.at < 15 * 60e3);
  if (!fresh.length) return [];
  let j;
  try {
    j = await liteJSON(env, `Er en af disse nye nyheder breaking news, som en dansk mand på Færøerne gerne vil have besked om med det samme på telefonen?
Ja til: store ulykker/katastrofer, krig/angreb/terror, regeringskrise eller valg udskrevet, statsminister/minister går af, kongehuset (store begivenheder), store afgørelser der berører mange danskere (fx skatter, renter, grænser, strejker), store hændelser på Færøerne, eller verdensbegivenheder alle taler om.
Nej til: almindelig politik, sport, kendte, små kriminalsager, lokale småting.
I tvivl: nej.
${list(fresh)}
Svar KUN med JSON: {"breaking":true|false,"i":<nummer>,"line":"kort dansk overskrift højst 90 tegn","sum":"2-3 sætninger på dansk om hvad der er sket (højst 300 tegn)"}`, 400);
  } catch (e) {
    console.warn("[fnug:news] breaking-tjek fejlede", e && e.message);
    return [];
  }
  const it = j && j.breaking && fresh[j.i];
  if (!it) return [];
  const key = "news:seen:" + it.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").slice(0, 50);
  if (await env.FNUG.get(key)) return [];
  await env.FNUG.put(key, "1", { expirationTtl: 2 * 86400 });
  await env.FNUG.put("news:brk:" + day, String(sentToday + 1), { expirationTtl: 2 * 86400 });
  const line = String(j.line || it.title).slice(0, 140), sum = String(j.sum || it.desc || "").slice(0, 320);
  return [{ title: "🚨 Breaking", body: line + (sum ? "\n" + sum : ""), tag: "news-brk-" + Date.now(), url: it.link || "./", items: [{ line, sum, link: it.link, source: it.feed }] }];
}
