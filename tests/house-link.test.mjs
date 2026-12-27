import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./helpers.mjs";
import { wallToMs, growattAgeMin, houseLink, houseLinkCron, durationText } from "../house-link.mjs";

const T = "Europe/Copenhagen";
const wall = (ms) => new Intl.DateTimeFormat("sv-SE", { timeZone: T, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(ms));

test("husets puls: dansk vægur → rigtig tid (vinter og sommer)", () => {
  assert.equal(wallToMs("2026-12-27 21:05:00", T), Date.UTC(2026, 11, 27, 20, 5));
  assert.equal(wallToMs("2026-07-01 12:00:00", T), Date.UTC(2026, 6, 1, 10, 0));
  assert.equal(wallToMs("ikke en tid"), null);
  const now = Date.UTC(2026, 11, 27, 21, 0);
  assert.equal(growattAgeMin({ measured: wall(now - 7 * 60000) }, now, T), 7);
});

test("husets puls: frisk Growatt → huset svarer (Aqara spørges ikke engang)", async () => {
  const now = Date.now(); let asked = false;
  const r = await houseLink({ energy: { measured: wall(now - 5 * 60000) }, aqara: async () => { asked = true; return []; }, now, houseTz: T });
  assert.equal(r.down, false); assert.equal(asked, false);
});

test("husets puls: gammel Growatt + alle Aqara offline → ingen kontakt, siden sidste måling", async () => {
  const now = Date.now(), last = now - 47 * 60000;
  const r = await houseLink({ energy: { measured: wall(last) }, aqara: async () => [{ online: false }, { online: false }], now, houseTz: T });
  assert.equal(r.down, true); assert.ok(Math.abs(r.since - last) < 1000); assert.match(r.reason, /Hverken Growatt eller Aqara/);
});

test("husets puls: kun Growatt nede, Aqara svarer → ikke huset (ingen falsk alarm)", async () => {
  const now = Date.now();
  const r = await houseLink({ energy: { measured: wall(now - 60 * 60000) }, aqara: async () => [{ online: true }, { online: false }], now, houseTz: T });
  assert.equal(r.down, false); assert.match(r.reason, /Growatt, der driller/);
});

test("husets puls: Growatt fejler helt + alle Aqara offline → ingen kontakt", async () => {
  const r = await houseLink({ energy: null, aqara: async () => [{ online: false }], houseTz: T });
  assert.equal(r.down, true);
});

test("husets puls: besked når kontakten forsvinder og kommer igen – KV kun ved ændring", async () => {
  const env = makeEnv({}); const now = Date.now();
  const down = { energy: { measured: wall(now - 40 * 60000) }, aqara: async () => [{ online: false }], now, houseTz: T, tz: "Atlantic/Faroe" };
  let r = await houseLinkCron(env, down);
  assert.equal(r.msgs.length, 1); assert.match(r.msgs[0].title, /Ingen kontakt til huset/);
  const w = env.FNUG.writes;
  r = await houseLinkCron(env, { ...down, now: now + 5 * 60000 });
  assert.equal(r.msgs.length, 0); assert.equal(env.FNUG.writes, w, "ingen skrivning, mens det står på");
  r = await houseLinkCron(env, { energy: { measured: wall(now + 80 * 60000) }, now: now + 81 * 60000, houseTz: T, tz: "Atlantic/Faroe" });
  assert.equal(r.msgs.length, 1); assert.match(r.msgs[0].title, /Huset er tilbage/); assert.match(r.msgs[0].body, /efter 2 t 1 min/);
  assert.equal(durationText(90 * 60000), "1 t 30 min");
});

test("widget: ingen kontakt til huset står øverst, og huset vises som Offline", async () => {
  const { default: worker } = await import("../worker.js");
  const { mockFetch, req } = await import("./helpers.mjs");
  const env = makeEnv({});
  await env.FNUG.put("house:link", JSON.stringify({ down: true, since: Date.UTC(2026, 11, 27, 21, 5), at: Date.now() }));
  const f = mockFetch([{ match: /./, reply: () => ({}) }]);
  try {
    const r = await worker.fetch(req("/widget", { body: {} }), env);
    const j = await r.json();
    assert.match(j.line, /Ingen kontakt til huset siden \d\d:\d\d/);
    assert.equal(j.mood, "alert"); assert.equal(j.house_down, true);
    assert.deepEqual(j.chips.find((c) => c.k === "house"), { k: "house", t: "🏠 Offline", v: "Offline", l: "🏠 Huset", tone: "bad" });
  } finally { f.restore(); }
});
