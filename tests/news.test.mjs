import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { parseRss, fetchNews, newsBrief, breakingCron, MAX_BREAKING_PER_DAY } from "../news.mjs";
import { makeEnv, mockFetch } from "./helpers.mjs";

let fm;
afterEach(() => fm && fm.restore());

const rss = (items) => `<?xml version="1.0"?><rss><channel>${items.map((i) => `<item><title><![CDATA[${i.t}]]></title><link>https://www.dr.dk/${encodeURIComponent(i.t)}</link><pubDate>${new Date(i.at).toUTCString()}</pubDate><description>&lt;p&gt;Tekst &amp; mere&lt;/p&gt;</description></item>`).join("")}</channel></rss>`;

test("RSS læses: CDATA, HTML-entiteter og datoer", () => {
  const at = Date.UTC(2026, 11, 8, 9, 0);
  const r = parseRss(rss([{ t: "Stort jordskælv – mange døde", at }]), "DR");
  assert.equal(r[0].title, "Stort jordskælv – mange døde");
  assert.equal(r[0].desc, "Tekst & mere");
  assert.equal(r[0].at, at);
});

test("nyheder hentes fra flere feeds uden dubletter, nyeste først", async () => {
  const now = Date.now();
  fm = mockFetch([
    { match: /dr\.dk/, reply: () => new Response(rss([{ t: "A nyhed", at: now - 60e3 }, { t: "B nyhed", at: now - 3600e3 }])) },
    { match: /news\.google/, reply: () => new Response(rss([{ t: "A nyhed", at: now - 60e3 }, { t: "Færøsk nyhed", at: now - 120e3 }])) },
  ]);
  const n = await fetchNews(makeEnv(), { hours: 12 });
  assert.deepEqual(n.map((x) => x.title), ["A nyhed", "Færøsk nyhed", "B nyhed"]);
});

test("morgenoverblik: AI vælger top 3; uden AI vises overskrifter alligevel", async () => {
  const now = Date.now();
  fm = mockFetch([
    { match: /generativelanguage/, reply: () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ top: [{ i: 1, line: "🇫🇴 Færøsk nyhed" }] }) }] } }] }) },
    { match: /./, reply: () => new Response(rss([{ t: "X", at: now - 60e3 }, { t: "Færøsk nyhed", at: now - 120e3 }])) },
  ]);
  const r = await newsBrief(makeEnv({ GEMINI_API_KEY: "x" }), { count: 3 });
  assert.equal(r.items[0].line, "🇫🇴 Færøsk nyhed");
  const r2 = await newsBrief(makeEnv(), { count: 2 }); // ingen nøgle → fallback
  assert.equal(r2.items.length, 2);
  assert.match(r2.items[0].line, /^📰/);
});

test("breaking: højst 2 om dagen, ikke om natten, ikke samme nyhed to gange", async () => {
  const env = makeEnv({ GEMINI_API_KEY: "x" });
  let n = 0;
  fm = mockFetch([
    { match: /generativelanguage/, reply: () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ breaking: true, i: 0, line: "Stor nyhed " + (++n) }) }] } }] }) },
    { match: /./, reply: () => new Response(rss([{ t: "Nyhed " + n, at: Date.now() - 60e3 }])) },
  ]);
  assert.equal((await breakingCron(env, { day: "2026-12-08", hm: "03:00" })).length, 0, "nat");
  const a = await breakingCron(env, { day: "2026-12-08", hm: "10:00" });
  assert.equal(a[0].title, "🚨 Breaking");
  const again = await breakingCron(env, { day: "2026-12-08", hm: "10:30" });
  assert.equal(again.length, 1, "ny nyhed er ok");
  for (let i = 0; i < 3; i++) await breakingCron(env, { day: "2026-12-08", hm: "11:00" });
  assert.equal(Number(await env.FNUG.get("news:brk:2026-12-08")), MAX_BREAKING_PER_DAY);
  await env.FNUG.put("set:newsAlerts", "off");
  assert.equal((await breakingCron(env, { day: "2026-12-09", hm: "10:00" })).length, 0, "slået fra");
});

test("breaking: AI siger nej → ingen besked og ingen KV-skrivning", async () => {
  const env = makeEnv({ GEMINI_API_KEY: "x" });
  fm = mockFetch([
    { match: /generativelanguage/, reply: () => ({ candidates: [{ content: { parts: [{ text: '{"breaking":false}' }] } }] }) },
    { match: /./, reply: () => new Response(rss([{ t: "Lille nyhed", at: Date.now() - 60e3 }])) },
  ]);
  env.FNUG.writes = 0;
  assert.equal((await breakingCron(env, { day: "2026-12-08", hm: "12:00" })).length, 0);
  assert.equal(env.FNUG.writes, 0);
});
