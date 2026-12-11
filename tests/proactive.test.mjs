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
