import { test } from "node:test";
import assert from "node:assert/strict";
import { trygGet, trygSet, trygOnPresence, trygCamAlert, trygCron, lampWanted, sunsetFor } from "../tryghed.mjs";

const mkEnv = () => { const kv = new Map(); let writes = 0; return { kv, get writes() { return writes; }, FNUG: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { writes++; kv.set(k, v); }, delete: async (k) => kv.delete(k) } }; };

test("til/fra og lamper renses", async () => {
  const env = mkEnv();
  assert.equal((await trygGet(env)).on, false);
  const t = await trygSet(env, { on: true, lights: [{ id: "a", sku: "H1", name: "Stue" }, { bad: 1 }] });
  assert.equal(t.on, true); assert.equal(t.lights.length, 1); assert.ok(t.since > 0);
});
test("automatisk: tager hjemmefra → til, kommer hjem → fra", async () => {
  const env = mkEnv();
  assert.equal(await trygOnPresence(env, "home_leave"), null); // auto er slået fra
  await trygSet(env, { auto: true });
  assert.match((await trygOnPresence(env, "home_leave")).title, /til/);
  assert.equal((await trygGet(env)).on, true);
  assert.match((await trygOnPresence(env, "home_enter")).title, /Velkommen/);
  assert.equal((await trygGet(env)).on, false);
});
test("kamera-alarm kun når den er slået til", () => {
  assert.equal(trygCamAlert({ on: false }, { title: "Indkørsel" }), null);
  assert.match(trygCamAlert({ on: true }, { title: "Indkørsel", text: "Person" }).title, /Indkørsel/);
});
test("lys: slukket om dagen og efter 23:15, stuelampen tændt det meste af aftenen", () => {
  assert.equal(lampWanted("2026-12-17", "12:00", 0, "15:50"), false);
  assert.equal(lampWanted("2026-12-17", "23:30", 0, "15:50"), false);
  let on = 0; for (let m = 17 * 60; m < 23 * 60; m += 15) if (lampWanted("2026-12-17", `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`, 0, "15:50")) on++;
  assert.ok(on >= 12, "tændt " + on + " kvarterer");
  assert.equal(sunsetFor("2026-06-21"), "22:00"); assert.equal(sunsetFor("2026-06-21", "21:58"), "21:58");
});
test("cron: tænder lamper ved skift, sender 'Alt roligt' én gang", async () => {
  const env = mkEnv();
  await trygSet(env, { on: true, lights: [{ id: "a", sku: "H", name: "Stue" }] });
  const calls = [];
  const deps = { setDevice: async (e, d, x) => calls.push({ ...d, ...x }), camSummary: async () => ({ count: 0 }) };
  await trygCron(env, { day: "2026-12-17", hm: "17:00" }, deps);
  assert.ok(calls.length >= 1 && calls[0].on === true);
  const m1 = await trygCron(env, { day: "2026-12-17", hm: "21:30" }, deps);
  assert.match(m1[0].title, /Alt roligt/);
  assert.equal((await trygCron(env, { day: "2026-12-17", hm: "21:35" }, deps)).length, 0);
});
