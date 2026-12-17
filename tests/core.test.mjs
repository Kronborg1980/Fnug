import { test } from "node:test";
import assert from "node:assert/strict";
import { safeEqual, seal, unseal, isSealed, checkAuth, AUTH_MAX_FAILS, readBody, MAX_BODY, logError, guard, brokenToAlert, markHealth, audit, diagnose } from "../core.mjs";
import { makeEnv, req } from "./helpers.mjs";

test("safeEqual sammenligner korrekt", () => {
  assert.equal(safeEqual("abc", "abc"), true);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("abc", "abcd"), false);
  assert.equal(safeEqual("", ""), true);
  assert.equal(safeEqual(undefined, "x"), false);
});

test("tokens krypteres og låses op igen med TOKEN_KEY", async () => {
  const env = makeEnv({ TOKEN_KEY: "hemmelig-nøgle" });
  const s = await seal(env, "1//refresh-token");
  assert.ok(isSealed(s));
  assert.ok(!s.includes("refresh-token"), "klartekst må ikke stå i KV");
  assert.equal(await unseal(env, s), "1//refresh-token");
  // to krypteringer af samme værdi giver forskellig tekst (tilfældig IV)
  assert.notEqual(await seal(env, "x"), await seal(env, "x"));
});

test("uden TOKEN_KEY gemmes klartekst, og gamle værdier kan stadig læses", async () => {
  const env = makeEnv();
  assert.equal(await seal(env, "abc"), "abc");
  assert.equal(await unseal(env, "abc"), "abc");
});

test("forkert TOKEN_KEY giver en forståelig fejl", async () => {
  const s = await seal(makeEnv({ TOKEN_KEY: "a" }), "tok");
  await assert.rejects(unseal(makeEnv({ TOKEN_KEY: "b" }), s), /forbind kontoen igen/);
  await assert.rejects(unseal(makeEnv(), s), /TOKEN_KEY mangler/);
});

test("checkAuth: rigtig kode ok, forkert kode 401, blokering efter for mange forsøg", async () => {
  const env = makeEnv();
  assert.equal((await checkAuth(req("/x"), env)).ok, true);
  const bad = await checkAuth(req("/x", { token: "forkert" }), env);
  assert.equal(bad.status, 401);
  for (let i = 1; i < AUTH_MAX_FAILS; i++) await checkAuth(req("/x", { token: "forkert" }), env);
  const blocked = await checkAuth(req("/x"), env); // selv rigtig kode blokeres fra samme IP
  assert.equal(blocked.status, 429);
  const other = await checkAuth(req("/x", { ip: "9.9.9.9" }), env); // andre IP'er påvirkes ikke
  assert.equal(other.ok, true);
});

test("checkAuth uden APP_TOKEN afviser alt", async () => {
  const env = makeEnv({ APP_TOKEN: "" });
  assert.equal((await checkAuth(req("/x", { token: "" }), env)).ok, false);
});

test("readBody: tom, gyldig, ugyldig og for stor", async () => {
  assert.deepEqual(await readBody(req("/x")), {});
  assert.deepEqual(await readBody(req("/x", { body: { a: 1 } })), { a: 1 });
  await assert.rejects(readBody(req("/x", { body: "{ikke json" })), (e) => e.status === 400);
  await assert.rejects(readBody(req("/x", { body: "x".repeat(MAX_BODY + 10) })), (e) => e.status === 413);
});

test("fejllog gemmer ikke samme fejl igen og igen (sparer KV)", async () => {
  const env = makeEnv();
  await logError(env, "gmail", new Error("boom"));
  await logError(env, "gmail", new Error("boom"));
  assert.equal(env.FNUG.writeKeys["log:errors"], 1, "samme fejl inden for en time skrives ikke igen");
  await logError(env, "growatt", "timeout");
  const list = JSON.parse(await env.FNUG.get("log:errors"));
  assert.equal(list.length, 2);
  assert.equal(list[0].area, "growatt");
});

test("guard logger fejl i stedet for at kaste dem", async () => {
  const env = makeEnv();
  const r = await guard(env, "github", async () => { throw new Error("nede"); });
  assert.equal(r, null);
  assert.match(await env.FNUG.get("log:errors"), /nede/);
  assert.equal(await guard(env, "github", async () => 42), 42);
  const h = JSON.parse(await env.FNUG.get("log:health"));
  assert.equal(h.github.fails, 0, "succes nulstiller fejltæller");
});

test("brokenToAlert melder kun én gang efter 3 fejl i træk", async () => {
  const env = makeEnv();
  for (let i = 0; i < 2; i++) await logError(env, "growatt", "x" + i);
  assert.equal((await brokenToAlert(env)).length, 0);
  await logError(env, "growatt", "x3");
  const a = await brokenToAlert(env);
  assert.equal(a.length, 1);
  assert.equal(a[0].name, "Growatt / strøm");
  assert.equal((await brokenToAlert(env)).length, 0, "ikke igen");
  await markHealth(env, "growatt", true);
  for (let i = 0; i < 3; i++) await logError(env, "growatt", "y" + i);
  assert.equal((await brokenToAlert(env)).length, 1, "melder igen efter at den har virket");
});

test("diagnose samler status, opsætning, fejl og handlingslog", async () => {
  const env = makeEnv({ GEMINI_API_KEY: "x" });
  await env.FNUG.put("log:heartbeat", String(Date.now()));
  await audit(env, { kind: "handling", what: "Send mail", why: "test", ok: true });
  await logError(env, "ai", "kvote");
  const d = await diagnose(env, [{ name: "Gmail", ok: true }]);
  assert.equal(d.cron.ok, true);
  assert.equal(d.config["Gemini (AI)"], true);
  assert.equal(d.config["Growatt"], false);
  assert.equal(d.audit[0].why, "test");
  assert.equal(d.areas[0].area, "ai");
  assert.equal(d.checks[0].ok, true);
});

test("KV-budget: to integrationer der fejler hele døgnet skriver under 120 gange (før: 1.152)", async () => {
  const env = makeEnv(); const real = Date.now; const err = console.error; console.error = () => {};
  let t = Date.UTC(2026, 11, 8);
  try {
    for (let i = 0; i < 288; i++) {
      Date.now = () => t; t += 300000;
      await guard(env, "growatt", async () => { throw new Error("102 travlt"); });
      await guard(env, "gmail", async () => { throw new Error("nede"); });
    }
  } finally { Date.now = real; console.error = err; }
  assert.ok(env.FNUG.writes < 120, `for mange: ${env.FNUG.writes}`);
  assert.equal(JSON.parse(await env.FNUG.get("log:health")).growatt.fails >= 3, true, "alarmen kan stadig udløses");
});

test("kald uden app-kode tæller ikke som gætteforsøg", async () => {
  const kv = new Map();
  const env2 = { APP_TOKEN: "hemmelig", FNUG: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => kv.set(k, v), delete: async (k) => kv.delete(k) } };
  const mk = (tok) => new Request("https://x/y", { headers: tok ? { Authorization: "Bearer " + tok, "CF-Connecting-IP": "9.9.9.9" } : { "CF-Connecting-IP": "9.9.9.9" } });
  for (let i = 0; i < AUTH_MAX_FAILS + 5; i++) assert.equal((await checkAuth(mk(""), env2)).status, 401);
  assert.equal((await checkAuth(mk("hemmelig"), env2)).ok, true);
});
