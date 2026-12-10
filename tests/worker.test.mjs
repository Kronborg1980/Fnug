import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import { makeEnv, mockFetch, req } from "./helpers.mjs";

let fm;
afterEach(() => fm && fm.restore());

const call = (env, path, opts) => worker.fetch(req(path, opts), env);

test("forside svarer uden app-kode", async () => {
  const r = await call(makeEnv(), "/", { token: null });
  assert.equal(r.status, 200);
});

test("API kræver app-kode", async () => {
  const r = await call(makeEnv(), "/status", { token: null });
  assert.equal(r.status, 401);
  const r2 = await call(makeEnv(), "/status", { token: "forkert" });
  assert.equal(r2.status, 401);
});

test("CORS og sikkerheds-headers er sat", async () => {
  const r = await call(makeEnv(), "/status");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), "https://kronborg1980.github.io");
  assert.equal(r.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(r.headers.get("Cache-Control"), "no-store");
});

test("ukendt sti giver 404, for stor besked 413", async () => {
  assert.equal((await call(makeEnv(), "/findes-ikke", { body: {} })).status, 404);
  assert.equal((await call(makeEnv(), "/chat", { body: "x".repeat(300 * 1024) })).status, 413);
});

test("husk-liste: tilføj, vis, markér klaret, slet", async () => {
  const env = makeEnv();
  const add = await (await call(env, "/reminders/add", { body: { text: "Køb mælk", due: "2030-01-01T10:00" } })).json();
  assert.equal(add.text, "Køb mælk");
  let list = (await (await call(env, "/reminders")).json()).reminders;
  assert.equal(list.length, 1);
  await call(env, "/reminders/update", { body: { id: add.id, done: true } });
  list = (await (await call(env, "/reminders")).json()).reminders;
  assert.equal(list[0].done, true);
  await call(env, "/reminders/delete", { body: { id: add.id } });
  list = (await (await call(env, "/reminders")).json()).reminders;
  assert.equal(list.length, 0);
});

test("tom påmindelse afvises med fejl, ikke crash", async () => {
  const r = await call(makeEnv(), "/reminders/add", { body: { text: "  " } });
  assert.equal(r.status, 500);
  assert.match((await r.json()).error, /Tom/);
});

async function envWithGmail(extra) {
  const env = makeEnv({ GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "sec", ...extra });
  await env.FNUG.put("accounts", JSON.stringify([{ id: "g1", type: "google", email: "test@example.com", label: "Gmail" }]));
  await env.FNUG.put("acct:g1", JSON.stringify({ refresh: "R1" }));
  return env;
}

test("godkendt mail sendes præcis én gang – også ved dobbelttryk", async () => {
  const env = await envWithGmail();
  await env.FNUG.put("acct:g1:access", "A1");
  await env.FNUG.put("pending:abc123", JSON.stringify({ name: "send_email", input: { account: "g1", to: "ven@example.com", subject: "Hej", body: "Test", reason: "Test-begrundelse" } }));
  let sends = 0;
  fm = mockFetch([{ match: /gmail\.googleapis\.com.*messages\/send/, reply: () => { sends++; return { id: "m1" }; } }]);
  const [a, b] = await Promise.all([call(env, "/confirm", { body: { id: "abc123" } }), call(env, "/confirm", { body: { id: "abc123" } })]);
  const ra = await a.json(), rb = await b.json();
  assert.equal(sends, 1, "mailen må kun sendes én gang");
  assert.equal([ra.ok, rb.ok].filter(Boolean).length, 1);
  const auditLog = JSON.parse(await env.FNUG.get("log:audit"));
  assert.equal(auditLog[0].why, "Test-begrundelse");
});

test("fejl ved afsendelse logges og vises – ingen falsk succes", async () => {
  const env = await envWithGmail();
  await env.FNUG.put("acct:g1:access", "A1");
  await env.FNUG.put("pending:abc124", JSON.stringify({ name: "send_email", input: { account: "g1", to: "ven@example.com", subject: "Hej", body: "x" } }));
  fm = mockFetch([{ match: /messages\/send/, reply: () => new Response(JSON.stringify({ error: { message: "Quota" } }), { status: 429 }) }]);
  const r = await (await call(env, "/confirm", { body: { id: "abc124" } })).json();
  assert.equal(r.ok, false);
  assert.ok(JSON.parse(await env.FNUG.get("log:errors")).length >= 1);
});

test("udløbet Google-login giver tydelig besked og logges", async () => {
  const env = await envWithGmail();
  fm = mockFetch([{ match: /oauth2\.googleapis\.com\/token/, reply: () => new Response(JSON.stringify({ error: "invalid_grant", error_description: "Token has been expired or revoked." }), { status: 400 }) }]);
  const d = await (await call(env, "/diag", { body: {} })).json();
  const g = d.checks.find((c) => c.name === "Gmail");
  assert.equal(g.ok, false);
  assert.match(g.detail, /forbindes igen/);
  assert.equal(d.areas.find((a) => a.area === "gmail").fails, 1);
});

test("med TOKEN_KEY bliver gamle tokens krypteret ved første brug", async () => {
  const env = await envWithGmail({ TOKEN_KEY: "k" });
  fm = mockFetch([{ match: /oauth2\.googleapis\.com\/token/, reply: () => ({ access_token: "NEW", expires_in: 3600 }) }]);
  await call(env, "/diag", { body: {} });
  const saved = JSON.parse(await env.FNUG.get("acct:g1"));
  assert.match(saved.refresh, /^enc1:/);
  assert.match(await env.FNUG.get("acct:g1:access"), /^enc1:/);
});

test("ukendt eller ugyldigt handlings-id afvises", async () => {
  const env = makeEnv();
  assert.equal((await (await call(env, "/confirm", { body: { id: "findes-ikke" } })).json()).ok, false);
  assert.equal((await (await call(env, "/confirm", { body: { id: "../../x" } })).json()).ok, false);
});

test("health-data gemmes og kræver gyldig dato", async () => {
  const env = makeEnv();
  assert.equal((await call(env, "/health", { body: { steps: 100 } })).status, 400);
  assert.equal((await call(env, "/health", { body: { date: "2026-12-07", steps: 5200 } })).status, 200);
  assert.equal(JSON.parse(await env.FNUG.get("health:2026-12-07")).steps, 5200);
});

test("baggrundsjob skriver hjerteslag og crasher ikke uden integrationer", async () => {
  const env = makeEnv();
  const waits = [], realNow = Date.now, t = Date.UTC(2026, 11, 8, 12, 0, 0); // et helt halvtimes-slot
  Date.now = () => t;
  try {
    await worker.scheduled({}, env, { waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
  } finally { Date.now = realNow; }
  assert.equal(Number(await env.FNUG.get("log:heartbeat")), t);
});

test("chat: 'sæt en alarm til 9' giver et alarm-kort (AI mocket)", async () => {
  const env = makeEnv({ GEMINI_API_KEY: "x" });
  let n = 0;
  fm = mockFetch([{ match: /generativelanguage/, reply: () => (++n === 1
    ? { candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "set_alarm", args: { kind: "alarm", time: "9", label: "Vågn op" } } }] } }] }
    : { candidates: [{ content: { role: "model", parts: [{ text: "Alarmen er sat til 09:00 ⏰" }] } }] }) }]);
  const r = await (await call(env, "/chat", { body: { messages: [{ role: "user", parts: [{ text: "Hey Fnug, sæt en alarm til klokken 09" }] }] } })).json();
  assert.equal(r.reply, "Alarmen er sat til 09:00 ⏰");
  assert.deepEqual(r.cards[0], { type: "alarm", kind: "alarm", hour: 9, minute: 0, time: "09:00", label: "Vågn op", days: [] });
});

test("chat: ugyldig alarm afvises af værktøjet", async () => {
  const env = makeEnv({ GEMINI_API_KEY: "x" });
  let n = 0, toolResult = "";
  fm = mockFetch([{ match: /generativelanguage/, reply: (u, o) => {
    if (++n === 1) return { candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "set_alarm", args: { kind: "alarm", time: "25:99" } } }] } }] };
    toolResult = JSON.stringify(JSON.parse(o.body).contents.at(-1));
    return { candidates: [{ content: { role: "model", parts: [{ text: "Det tidspunkt findes ikke." }] } }] };
  } }]);
  const r = await (await call(env, "/chat", { body: { messages: [{ role: "user", parts: [{ text: "alarm 25:99" }] }] } })).json();
  assert.equal(r.cards.length, 0);
  assert.match(toolResult, /Ugyldigt klokkeslæt/);
});

test("byg-ny-funktion: kræver godkendelse og opretter et GitHub-issue med label", async () => {
  const env = makeEnv({ GITHUB_ISSUES_TOKEN: "ghx" });
  await env.FNUG.put("pending:bld1", JSON.stringify({ name: "build_feature", input: { title: "Vandingsplan", request: "kan du vande haven", spec: "Tænd vandingen via ...", reason: "Lasse bad om det" } }));
  let sent;
  fm = mockFetch([{ match: /api\.github\.com\/repos\/Kronborg1980\/Fnug\/issues$/, reply: (u, o) => { sent = JSON.parse(o.body); return { number: 42 }; } }]);
  const r = await (await call(env, "/confirm", { body: { id: "bld1" } })).json();
  assert.equal(r.ok, true);
  assert.match(r.message, /Fnug knokler/);
  assert.deepEqual(sent.labels, ["fnug-byg"]);
  assert.match(sent.body, /kan du vande haven/);
  assert.match(sent.body, /godkendelseskortet/);
});

test("byg-ny-funktion uden token giver forståelig fejl", async () => {
  const env = makeEnv();
  await env.FNUG.put("pending:bld2", JSON.stringify({ name: "build_feature", input: { title: "x", request: "y", spec: "z" } }));
  const r = await (await call(env, "/confirm", { body: { id: "bld2" } })).json();
  assert.equal(r.ok, false);
  assert.match(r.message, /GITHUB_ISSUES_TOKEN/);
});

test("KV-budget: et helt døgn baggrundsjob skriver under 150 gange (gratis grænse er 1.000)", async () => {
  const env = makeEnv({ GEMINI_API_KEY: "x" });
  await env.FNUG.put("set:mailAlerts", "off");
  const start = Date.UTC(2026, 11, 8, 0, 0, 0);
  const realNow = Date.now;
  fm = mockFetch([{ match: /./, reply: () => ({}) }]);
  env.FNUG.writes = 0;
  try {
    for (let i = 0; i < 288; i++) {
      const t = start + i * 300000;
      Date.now = () => t;
      const waits = [];
      await worker.scheduled({ scheduledTime: t }, env, { waitUntil: (p) => waits.push(p) });
      await Promise.all(waits);
    }
  } finally { Date.now = realNow; }
  console.log("KV pr. døgn – skriv:", env.FNUG.writes, "læs:", env.FNUG.reads, JSON.stringify(Object.entries(env.FNUG.readKeys).sort((a,b)=>b[1]-a[1]).slice(0,15)), JSON.stringify(env.FNUG.writeKeys));
  assert.ok(env.FNUG.writes < 150, `for mange KV-skrivninger: ${env.FNUG.writes}`);
});

test("KV-budget: et døgn hvor ALT fejler (Growatt travl, Gmail nede) skriver stadig under 150 gange", async () => {
  const env = makeEnv({ GEMINI_API_KEY: "x", GROWATT_TOKEN: "x", GITHUB_TOKEN: "x" });
  await env.FNUG.put("accounts", JSON.stringify([{ id: "g1", type: "google", email: "a@b" }]));
  await env.FNUG.put("acct:g1", JSON.stringify({ refresh: "r" }));
  const start = Date.UTC(2026, 11, 8, 0, 0, 0);
  const realNow = Date.now;
  fm = mockFetch([{ match: /./, reply: () => new Response(JSON.stringify({ error: "nede", result: 102 }), { status: 500 }) }]);
  env.FNUG.writes = 0; env.FNUG.writeKeys = {};
  try {
    for (let i = 0; i < 288; i++) {
      const t = start + i * 300000;
      Date.now = () => t;
      const waits = [];
      await worker.scheduled({ scheduledTime: t }, env, { waitUntil: (p) => waits.push(p) });
      await Promise.all(waits);
    }
  } finally { Date.now = realNow; }
  console.log("KV ved fejl-døgn – skriv:", env.FNUG.writes, JSON.stringify(env.FNUG.writeKeys));
  assert.ok(env.FNUG.writes < 150, `for mange KV-skrivninger: ${env.FNUG.writes}`);
});

test("KV-budget: appen sender sundhed hvert minut i en time → højst ~6 skrivninger", async () => {
  const env = makeEnv();
  const realNow = Date.now; let t = Date.UTC(2026, 11, 8, 10, 0, 0);
  env.FNUG.writes = 0;
  try {
    for (let i = 0; i < 60; i++) {
      Date.now = () => t; t += 60e3;
      await call(env, "/health", { body: { date: "2026-12-08", steps: 1000 + i * 20 } });
    }
  } finally { Date.now = realNow; }
  assert.ok(env.FNUG.writes <= 7, `for mange: ${env.FNUG.writes}`);
});

test("hurtigere chat: lav tænkning sendes med, og værktøjer kører samtidig", async () => {
  const env = makeEnv({ GEMINI_API_KEY: "x" });
  let n = 0, cfg;
  fm = mockFetch([{ match: /generativelanguage/, reply: (u, o) => {
    cfg = JSON.parse(o.body).generationConfig;
    return ++n === 1
      ? { candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "say_aloud", args: { text: "Birna" } } }, { functionCall: { name: "recall", args: { query: "Birna" } } }] } }] }
      : { candidates: [{ content: { role: "model", parts: [{ text: "Birna 🌸" }] } }] };
  } }]);
  const r = await (await call(env, "/chat", { body: { messages: [{ role: "user", parts: [{ text: "sig min datters navn" }] }] } })).json();
  assert.deepEqual(cfg.thinkingConfig, { thinkingLevel: "low" });
  assert.deepEqual(r.cards[0], { type: "speak", text: "Birna" });
});

test("model med brugt kvote springes over ved næste besked", async () => {
  const env = makeEnv({ GEMINI_API_KEY: "x", MODEL: "gemini-test-primary" });
  const seen = [];
  fm = mockFetch([{ match: /generativelanguage/, reply: (u) => {
    const m = u.match(/models\/([^:]+):/)[1]; seen.push(m);
    if (m === "gemini-test-primary") return new Response("{}", { status: 429 });
    return { candidates: [{ content: { role: "model", parts: [{ text: "ok" }] } }] };
  } }]);
  await call(env, "/chat", { body: { messages: [{ role: "user", parts: [{ text: "a" }] }] } });
  await call(env, "/chat", { body: { messages: [{ role: "user", parts: [{ text: "b" }] }] } });
  assert.deepEqual(seen, ["gemini-test-primary", "gemini-3.1-flash-lite", "gemini-3.1-flash-lite"]);
});

test("Growatt kode 102 (for mange forespørgsler) giver venlig besked, ikke 'nedbrud'", async () => {
  const env = makeEnv({ GROWATT_API_TOKEN: "t", GROWATT_DEVICE_SN: "SN1" });
  fm = mockFetch([{ match: /openapi\.growatt\.com/, reply: () => ({ code: 102, message: "FREQUENTLY_ACCESS" }) }]);
  const { houseEnergy } = await import("../extras.mjs");
  await assert.rejects(houseEnergy(env), /én gang i minuttet/);
});

test("skridt i baggrunden: fletter med dagens træning/søvn og skriver kun ved ændring", async () => {
  const env = makeEnv();
  await call(env, "/health", { body: { date: "2026-12-08", steps: 1000, sleepMin: 420, exercise: [{ title: "Løb", min: 30 }] } });
  env.FNUG.writes = 0;
  await call(env, "/health", { body: { date: "2026-12-08", steps: 3500, partial: true } });
  const rec = JSON.parse(await env.FNUG.get("health:2026-12-08"));
  assert.equal(rec.steps, 3500);
  assert.equal(rec.sleepMin, 420);
  assert.equal(rec.exercise[0].title, "Løb");
  assert.equal(env.FNUG.writes, 1, "kun dagens nøgle");
  await call(env, "/health", { body: { date: "2026-12-08", steps: 3500, partial: true } });
  assert.equal(env.FNUG.writes, 1, "uændret → ingen skrivning");
});

test("beskeder: tryk på en notifikation åbner selve beskeden i appen (og nyhederne gemmes med links)", async () => {
  const env = makeEnv();
  const { pushSend } = await import("../extras.mjs");
  const msgs = [
    { title: "📰 Morgennyheder", body: "a\nb", url: "./#nyheder", items: [{ line: "a", link: "https://dr.dk/a" }] },
    { title: "God morgen ☀️", body: "x", url: "./" },
    { title: "⚠️ Build", body: "y", url: "https://github.com/x" },
  ];
  await pushSend(env, msgs);
  assert.match(msgs[0].url, /^\.\/#besked=\d+$/);
  assert.match(msgs[1].url, /^\.\/#besked=\d+$/);
  assert.match(msgs[2].url, /^\.\/#besked=\d+$/, "også beskeder med link åbner i appen");
  assert.equal(msgs[2].link, "https://github.com/x", "linket bliver en knap i beskeden");
  const inbox = JSON.parse(await env.FNUG.get("inbox"));
  assert.equal(inbox[0].items[0].link, "https://dr.dk/a");
});

test("chat: nye beskeder får tidsstempel, så Fnug kan regne med tid", async () => {
  const env = makeEnv({ GEMINI_API_KEY: "x" });
  let sent;
  fm = mockFetch([{ match: /generativelanguage/, reply: (u, o) => { sent = JSON.parse(o.body); return new Response(JSON.stringify({ candidates: [{ content: { role: "model", parts: [{ text: "[ons. 9. dec. 16.40] Hej" }] } }] })); } }]);
  const r = await call(env, "/chat", { body: { messages: [{ role: "user", parts: [{ text: "hvor længe siden?" }] }] } });
  const j = await r.json();
  assert.match(sent.contents.at(-1).parts[0].text, /^\[[^\]]+\d{2}[.:]\d{2}\] hvor længe siden\?$/);
  assert.equal(j.reply, "Hej", "Fnug skriver ikke tidsstempler i svaret");
});

test("hjernegymnastik: påmindelse åbner NeuroMatrix, én gang pr. tidspunkt, kan slås fra", async () => {
  const env = makeEnv();
  const { brainCron } = await import("../extras.mjs");
  const a = await brainCron(env, { day: "2026-12-10", hm: "10:05" });
  assert.equal(a.length, 1);
  assert.equal(a[0].open, "neuromatrix://quick");
  assert.equal((await brainCron(env, { day: "2026-12-10", hm: "10:10" })).length, 0, "ikke to gange");
  assert.equal((await brainCron(env, { day: "2026-12-10", hm: "12:00" })).length, 0);
  assert.equal((await brainCron(env, { day: "2026-12-10", hm: "14:31" })).length, 1);
  await env.FNUG.put("set:brain", "0");
  assert.equal((await brainCron(env, { day: "2026-12-10", hm: "19:31" })).length, 0, "slået fra");
});

test("sundhed: ur + telefon dobbelttæller ikke skridt", async () => {
  const env = makeEnv();
  await call(env, "/health", { body: { date: "2026-12-09", steps: 6280, sources: [{ pkg: "com.android.healthconnect.phone", name: "x", steps: 3490 }, { pkg: "com.sec.android.app.shealth", name: "Samsung Health", steps: 3160 }] } });
  const rec = JSON.parse(await env.FNUG.get("health:2026-12-09"));
  assert.equal(rec.steps, 3490);
});

test("lys-kort: generelle spørgsmål giver altid kortet, bestemte rum gør ikke", async () => {
  const { wantsDevices } = await import("../worker.js");
  for (const t of ["Hvad er tændt", "sluk mine lys", "[tor. 10. dec. 12.49] hvad er tændt?", "tænd alle", "Vis mine lys og stik", "sluk lyset"]) assert.ok(wantsDevices(t), t);
  for (const t of ["sluk lyset i stuen", "hvor varmt er der", "tænd kaffemaskinen"]) assert.ok(!wantsDevices(t), t);
});

test("grupper: gemmes rent og kan findes på navn", async () => {
  const env = makeEnv();
  const { saveGroups, findGroup } = await import("../groups.mjs");
  const g = await saveGroups(env, [{ name: " Stuen ", members: ["govee:A:", "govee:A:", "aqara:D:4.1.85"] }, { name: "", members: [] }]);
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].members, ["govee:A:", "aqara:D:4.1.85"]);
  assert.equal((await findGroup(env, "stuen")).name, "Stuen");
  assert.equal(await findGroup(env, "køkken"), null);
});
