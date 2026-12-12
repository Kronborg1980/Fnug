import { test } from "node:test";
import assert from "node:assert/strict";
import { rainCron } from "../extras.mjs";

function kv(init = {}) {
  const m = new Map(Object.entries(init)); let writes = 0;
  return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { writes++; m.set(k, v); }, writes: () => writes };
}
const meteo = (arr) => async () => ({ ok: true, json: async () => ({ minutely_15: { precipitation: arr } }) });

test("regn-varsel: tørt nu, regn om 15-30 min → én besked, så stille i 3 timer", async () => {
  const FNUG = kv({ "loc:last": JSON.stringify({ lat: 57.6, lon: 9.96 }) });
  const env = { FNUG };
  const a = await rainCron(env, { hm: "12:00" }, meteo([0, 0, 0.8, 1.2, 0]));
  assert.equal(a.length, 1);
  assert.match(a[0].body, /20–30 min/);
  const b = await rainCron(env, { hm: "12:15" }, meteo([0, 0, 0.8, 1.2, 0]));
  assert.equal(b.length, 0);
  assert.equal(FNUG.writes(), 1);
});

test("regn-varsel: ingen besked hvis det allerede regner, om natten eller slået fra", async () => {
  const loc = { "loc:last": JSON.stringify({ lat: 57.6, lon: 9.96 }) };
  assert.equal((await rainCron({ FNUG: kv(loc) }, { hm: "12:00" }, meteo([0.5, 1, 1, 1, 1]))).length, 0);
  assert.equal((await rainCron({ FNUG: kv(loc) }, { hm: "23:30" }, meteo([0, 1, 1, 1, 1]))).length, 0);
  assert.equal((await rainCron({ FNUG: kv({ ...loc, "set:rain": "off" }) }, { hm: "12:00" }, meteo([0, 1, 1, 1, 1]))).length, 0);
  assert.equal((await rainCron({ FNUG: kv(loc) }, { hm: "12:00" }, meteo([0, 0, 0, 0.1, 0]))).length, 0);
});

import { moveCron } from "../extras.mjs";
const NOW = Date.parse("2026-12-12T15:05:00Z");
const hk = (steps, ago = 600e3) => ({ "health:2026-12-12": JSON.stringify({ steps, at: NOW - ago }) });

test("rør dig: bagud kl. 15 → én besked, ikke igen samme tjek", async () => {
  const FNUG = kv(hk(1500));
  const a = await moveCron({ FNUG }, { day: "2026-12-12", hm: "15:05" }, NOW);
  assert.equal(a.length, 1);
  assert.match(a[0].body, /1\.500 af 8\.000/);
  assert.equal((await moveCron({ FNUG }, { day: "2026-12-12", hm: "15:10" }, NOW)).length, 0);
  assert.equal(FNUG.writes(), 1);
});

test("rør dig: stille når godt på vej, gamle tal, mål nået, slået fra eller uden for tjek", async () => {
  const d = { day: "2026-12-12", hm: "15:05" };
  assert.equal((await moveCron({ FNUG: kv(hk(5000)) }, d, NOW)).length, 0);
  assert.equal((await moveCron({ FNUG: kv(hk(1000, 5 * 3600e3)) }, d, NOW)).length, 0);
  assert.equal((await moveCron({ FNUG: kv(hk(9000)) }, d, NOW)).length, 0);
  assert.equal((await moveCron({ FNUG: kv({ ...hk(1000), "set:move": "off" }) }, d, NOW)).length, 0);
  assert.equal((await moveCron({ FNUG: kv(hk(1000)) }, { day: "2026-12-12", hm: "16:00" }, NOW)).length, 0);
});

test("rør dig: kl. 20 aftentur hvis det kan nås, højst 2 om dagen", async () => {
  assert.match((await moveCron({ FNUG: kv(hk(5500)) }, { day: "2026-12-12", hm: "20:00" }, NOW))[0].body, /2\.500 skridt.*25 min/);
  assert.equal((await moveCron({ FNUG: kv(hk(500)) }, { day: "2026-12-12", hm: "20:00" }, NOW)).length, 0);
  const FNUG = kv({ ...hk(1000), "move:2026-12-12": JSON.stringify(["12:00", "15:00"]) });
  assert.equal((await moveCron({ FNUG }, { day: "2026-12-12", hm: "18:05" }, NOW)).length, 0);
});
