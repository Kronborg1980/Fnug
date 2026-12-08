import { test } from "node:test";
import assert from "node:assert/strict";
import { pushSubscribe, pushSend } from "../extras.mjs";
import { makeEnv, mockFetch } from "./helpers.mjs";

// Rigtigt P-256-nøglepar, så krypteringen virker i testen
const b64u = (a) => Buffer.from(a).toString("base64url");
const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
const p256dh = b64u(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
const sub = (id) => ({ endpoint: "https://fcm.googleapis.com/fcm/send/" + id, keys: { p256dh, auth: b64u(Array(16).fill(2)) } });

test("push: tilmelding husker om det er Android", async () => {
  const env = makeEnv();
  await pushSubscribe(env, sub("a"), true);
  await pushSubscribe(env, sub("b"), false);
  const subs = JSON.parse(await env.FNUG.get("push:subs"));
  assert.deepEqual(subs.map((s) => s.android), [true, false]);
});

test("push: ingen dobbelt-besked – Chrome på Android springes over, når appen er aktiv", async () => {
  const env = makeEnv();
  await env.FNUG.put("push:subs", JSON.stringify([
    { ...sub("phone"), android: true },
    { ...sub("old") },                     // gammel uden markering
    { ...sub("pc"), android: false },
  ]));
  await env.FNUG.put("inbox:active", String(Date.now()));
  const f = mockFetch([{ match: /fcm\.googleapis/, reply: () => new Response("", { status: 201 }) }]);
  try {
    const r = await pushSend(env, [{ title: "Hej", body: "test" }]);
    assert.equal(f.calls.length, 1);
    assert.match(f.calls[0].url, /\/pc$/);
    assert.equal(r.filter((x) => x === "skipped").length, 2);
    assert.equal(JSON.parse(await env.FNUG.get("push:subs")).length, 3); // intet slettes
  } finally { f.restore(); }
});

test("push: uden aktiv app sendes til alle", async () => {
  const env = makeEnv();
  await env.FNUG.put("push:subs", JSON.stringify([{ ...sub("phone"), android: true }, { ...sub("pc"), android: false }]));
  const f = mockFetch([{ match: /fcm\.googleapis/, reply: () => new Response("", { status: 201 }) }]);
  try {
    await pushSend(env, [{ title: "Hej", body: "test" }]);
    assert.equal(f.calls.length, 2);
  } finally { f.restore(); }
});
