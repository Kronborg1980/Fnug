import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeEnv, mockFetch } from "./helpers.mjs";
import { priceSummary, fetchFullPrices, resetPriceCache, lastFullPriceError } from "../extras.mjs";
import { selfTest } from "../selftest.mjs";

const H = () => Math.floor(Date.now() / 3600000) * 3600000;
const fullPoints = () => [0, 1, 2, 3].map((i) => ({ time: new Date(H() + i * 3600000).toISOString(), ore: 130 - i * 4 }));
const spotDays = () => ({ ok: true, days: [{ kind: "actual", points: [0, 1, 2, 3].map((i) => ({ time: new Date(H() + i * 3600000).toISOString(), spot: 0.1776 })) }] });
beforeEach(() => resetPriceCache());

test("fulde priser: gemmes i KV, men kun én gang for de samme timer", async () => {
  const env = makeEnv({ GROWATT_APP_KEY: "fnug1.key" });
  const f = mockFetch([{ match: /\/api\/full-prices/, reply: () => ({ ok: true, points: fullPoints() }) }]);
  try {
    assert.equal((await priceSummary(env)).now.ore, 130);
    const w = env.FNUG.writes;
    resetPriceCache();
    assert.equal((await priceSummary(env)).full, true);
    assert.equal(env.FNUG.writes, w, "ingen ny skrivning, når der ikke er nye timer");
  } finally { f.restore(); }
});

test("fulde priser: fejler Growatt-appen, bruges de gemte fulde priser – ikke spotprisen", async () => {
  const env = makeEnv({ GROWATT_APP_KEY: "fnug1.key" });
  let fail = false;
  const f = mockFetch([
    { match: /\/api\/full-prices/, reply: () => fail ? new Response(JSON.stringify({ error: "hænger" }), { status: 500 }) : { ok: true, points: fullPoints() } },
    { match: /price-forecast/, reply: () => spotDays() },
  ]);
  try {
    await priceSummary(env); // gemmer
    resetPriceCache(); fail = true;
    const s = await priceSummary(env);
    assert.equal(s.full, true); assert.equal(s.now.ore, 130);
    assert.match(lastFullPriceError().msg, /fejl 500: hænger/);
    const health = JSON.parse(await env.FNUG.get("log:health"));
    assert.equal(health.fullprices.fails, 1);
  } finally { f.restore(); }
});

test("fulde priser: uden gemte priser falder Fnug tilbage til spot og siger det", async () => {
  const env = makeEnv({ GROWATT_APP_KEY: "fnug1.key" });
  const f = mockFetch([
    { match: /\/api\/full-prices/, reply: () => new Response(JSON.stringify({ error: "Fnug-nøglen er ugyldig" }), { status: 401 }) },
    { match: /price-forecast/, reply: () => spotDays() },
  ]);
  try {
    const s = await priceSummary(env);
    assert.equal(s.full, false); assert.equal(s.now.ore, 22.2); assert.match(s.unit, /spotpris/);
    assert.match(lastFullPriceError().msg, /afviser Fnug-nøglen/);
  } finally { f.restore(); }
});

test("fulde priser: tydelige grunde – manglende nøgle, timeout, tomt svar", async () => {
  await assert.rejects(fetchFullPrices(makeEnv({})), /GROWATT_APP_KEY mangler/);
  let f = mockFetch([{ match: /\/api\/full-prices/, reply: (u, o) => new Promise((_, rej) => { const e = new Error("The operation was aborted due to timeout"); e.name = "TimeoutError"; rej(e); }) }]);
  try { await assert.rejects(fetchFullPrices(makeEnv({ GROWATT_APP_KEY: "k" })), /svarede ikke inden 12 sek/); } finally { f.restore(); }
  f = mockFetch([{ match: /\/api\/full-prices/, reply: () => ({ ok: true, points: [] }) }]);
  try { await assert.rejects(fetchFullPrices(makeEnv({ GROWATT_APP_KEY: "k" })), /ingen priser/); } finally { f.restore(); }
});

test("Test alt viser grunden, når de fulde priser fejler", async () => {
  const r = await selfTest(makeEnv({ GROWATT_APP_KEY: "k" }), { fetchFullPrices: async () => { throw new Error("Growatt-appen svarede ikke inden 20 sek"); }, fetch: async () => new Response("{}", { status: 599 }) });
  const t = r.results.find((x) => /Fulde elpriser/.test(x.name));
  assert.ok(t, "testen findes"); assert.equal(t.ok, false); assert.match(t.msg, /20 sek/);
});
