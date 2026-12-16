import { test } from "node:test";
import assert from "node:assert/strict";
import { withCreds, credStatus, credSave, credDelete } from "../creds.mjs";

function kv(init = {}) {
  const m = new Map(Object.entries(init));
  return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); }, delete: async (k) => m.delete(k), m };
}

test("logins: gemmes kun krypteret, lægges ind i env, og Cloudflare vinder", async () => {
  const FNUG = kv({ "mel:token": "gammel" });
  const env = { FNUG, TOKEN_KEY: "hemmelig" };
  await credSave(env, "melcloud", { MELCLOUD_EMAIL: "lasse@eksempel.dk", MELCLOUD_PASSWORD: "kode123" });
  const raw = FNUG.m.get("creds");
  assert.match(raw, /^enc1:/);
  assert.ok(!raw.includes("kode123"));
  assert.equal(FNUG.m.has("mel:token"), false); // nyt login → log ind forfra
  const e2 = await withCreds(env);
  assert.equal(e2.MELCLOUD_PASSWORD, "kode123");
  const e3 = await withCreds({ ...env, MELCLOUD_PASSWORD: "fra-cloudflare" });
  assert.equal(e3.MELCLOUD_PASSWORD, "fra-cloudflare");
});

test("logins: status viser aldrig værdierne – kun maskeret bruger", async () => {
  const env = { FNUG: kv(), TOKEN_KEY: "k" };
  await credSave(env, "anthbot", { ANTHBOT_USER: "lasse@eksempel.dk", ANTHBOT_PASSWORD: "hemmeligt", ANTHBOT_AREA: "298" });
  const st = await credStatus(env);
  const txt = JSON.stringify(st);
  assert.ok(!txt.includes("hemmeligt"));
  assert.ok(!txt.includes("lasse@"));
  assert.equal(st.services.anthbot.set, true);
  assert.equal(st.services.anthbot.user, "la…@eksempel.dk");
  assert.equal(st.services.melcloud.set, false);
});

test("logins: uden TOKEN_KEY gemmes intet, ukendt tjeneste afvises, slet virker", async () => {
  await assert.rejects(credSave({ FNUG: kv() }, "melcloud", { MELCLOUD_EMAIL: "a" }), /TOKEN_KEY/);
  const env = { FNUG: kv(), TOKEN_KEY: "k" };
  await assert.rejects(credSave(env, "hack", { X: "1" }), /Ukendt/);
  await credSave(env, "ifttt", { IFTTT_KEY: "abc", EVIL: "x" });
  assert.equal((await withCreds(env)).EVIL, undefined);
  await credDelete(env, "ifttt");
  assert.equal((await withCreds(env)).IFTTT_KEY, undefined);
});

import { sealedKV } from "../core.mjs";
test("KV: personlige data krypteres automatisk – gamle ukrypterede kan stadig læses", async () => {
  const raw = kv({ memory: '[{"text":"gammel"}]' });
  const k = sealedKV(raw, { TOKEN_KEY: "x" });
  assert.equal(await k.get("memory"), '[{"text":"gammel"}]');
  await k.put("memory", '[{"text":"Bjørk elsker lakrids"}]');
  assert.match(raw.m.get("memory"), /^enc1:/);
  assert.ok(!raw.m.get("memory").includes("lakrids"));
  assert.equal(await k.get("memory"), '[{"text":"Bjørk elsker lakrids"}]');
  await k.put("health:2026-12-16", '{"steps":5000}');
  assert.match(raw.m.get("health:2026-12-16"), /^enc1:/);
  await k.put("set:rain", "on");
  assert.equal(raw.m.get("set:rain"), "on"); // indstillinger er ikke følsomme
  assert.equal(sealedKV(raw, {}), raw); // uden TOKEN_KEY: uændret
});
