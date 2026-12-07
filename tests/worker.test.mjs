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
  const waits = [];
  await worker.scheduled({}, env, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  assert.ok(Number(await env.FNUG.get("log:heartbeat")) > 0);
});
