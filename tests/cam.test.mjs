import { test } from "node:test";
import assert from "node:assert/strict";
import { camAdd, camSummary } from "../cam.mjs";

function kv() { const m = new Map(); let w = 0; return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { w++; m.set(k, v); }, writes: () => w }; }

test("kamera: kun Eufy/Aqara gemmes, nyeste først", async () => {
  const env = { FNUG: kv() };
  assert.equal((await camAdd(env, { app: "Facebook", title: "x" })).ok, false);
  await camAdd(env, { app: "Eufy", title: "Indkørsel", text: "Person registreret", at: Date.now() - 1000 });
  await camAdd(env, { app: "Aqara", title: "Have", text: "Bevægelse", at: Date.now() });
  const s = await camSummary(env, { hours: 12 });
  assert.equal(s.count, 2);
  assert.equal(s.events[0].camera, "Have");
});

test("kamera: højst 80 KV-skriv pr. døgn", async () => {
  const env = { FNUG: kv() };
  for (let i = 0; i < 120; i++) await camAdd(env, { app: "Eufy", title: "Kam", text: "Bevægelse" });
  assert.equal(env.FNUG.writes(), 80);
});
