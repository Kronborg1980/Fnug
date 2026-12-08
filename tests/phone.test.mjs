import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { cleanDevice, getCalls, getSms } from "../phone.mjs";
import worker from "../worker.js";
import { makeEnv, mockFetch, req } from "./helpers.mjs";

let fm;
afterEach(() => fm && fm.restore());
const now = Date.now();
const device = {
  calls: [{ name: "Mor", number: "+4512345678", type: "ubesvaret", at: now - 3600e3, sec: 0, new: true }, { name: "", number: "+298123456", type: "indgående", at: now - 7200e3, sec: 180 }],
  sms: [{ from: "Mor", to: "mig", text: "Kommer I til middag på søndag?", at: now - 600e3, read: false },
        { from: "MitID", to: "mig", text: "Din engangskode er 482913", at: now - 300e3 },
        { from: "Bank", to: "mig", text: "Overførsel fra konto 1234 5678 9012 modtaget", at: now - 900e3 }],
};

test("koder og kontonumre skjules også på serveren", () => {
  const d = cleanDevice(device);
  assert.equal(d.sms[1].text, "[kode/sikkerhedsbesked skjult]");
  assert.doesNotMatch(d.sms[2].text, /1234 5678/);
  assert.equal(cleanDevice(null), null);
  assert.equal(cleanDevice({ foo: 1 }), null);
});

test("opkald: ubesvarede og søgning på navn", () => {
  const d = cleanDevice(device);
  assert.equal(getCalls(d, { missed_only: true }).count, 1);
  assert.equal(getCalls(d, { name: "mor" }).calls[0].hvem, "Mor");
  assert.match(getCalls(null, {}).error, /Giv adgang/);
});

test("SMS: fra en person, søgeord og ulæste", () => {
  const d = cleanDevice(device);
  assert.equal(getSms(d, { from: "mor" }).sms[0].tekst, "Kommer I til middag på søndag?");
  assert.equal(getSms(d, { query: "middag" }).count, 1);
  assert.equal(getSms(d, { unread_only: true }).count, 1);
});

test("chat: telefonens data bruges i værktøjet og gemmes ikke i KV", async () => {
  const env = makeEnv({ GEMINI_API_KEY: "x" });
  let n = 0, toolOut = "";
  fm = mockFetch([{ match: /generativelanguage/, reply: (u, o) => {
    if (++n === 1) return { candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "get_calls", args: { missed_only: true } } }] } }] };
    toolOut = JSON.stringify(JSON.parse(o.body).contents.at(-1));
    return { candidates: [{ content: { role: "model", parts: [{ text: "Mor har ringet 📞" }] } }] };
  } }]);
  const r = await (await worker.fetch(req("/chat", { body: { messages: [{ role: "user", parts: [{ text: "har jeg missede opkald?" }] }], device } }), env)).json();
  assert.equal(r.reply, "Mor har ringet 📞");
  assert.match(toolOut, /Mor/);
  for (const k of env.FNUG.m.keys()) assert.doesNotMatch(String(env.FNUG.m.get(k).val), /middag på søndag|\+4512345678/, "telefondata må ikke ligge i KV: " + k);
});
