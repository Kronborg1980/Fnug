import { test } from "node:test";
import assert from "node:assert/strict";
import { birthdayCron, personFrom } from "../birthdays.mjs";

function kv(init = {}) {
  const m = new Map(Object.entries(init)); let w = 0;
  return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { w++; m.set(k, v); }, writes: () => w };
}

test("fødselsdag: navn ud af teksten", () => {
  assert.equal(personFrom("Mors fødselsdag"), "Mors");
  assert.equal(personFrom("🎂 Birna har fødselsdag"), "Birna");
});

test("fødselsdag: 5 dage før → én besked med gaveidéer fra det Fnug ved", async () => {
  const mem = [
    { id: "a1", text: "Tania har fødselsdag", cat: "dato", date: "03-17" },
    { id: "a2", text: "Tania elsker strik og god te", cat: "fakta" },
    { id: "a3", text: "Bjørk har fødselsdag", cat: "dato", date: "05-01" },
  ];
  const FNUG = kv({ memory: JSON.stringify(mem) });
  let asked = "";
  const deps = { ai: async (p) => { asked = p; return "• Strikkegarn\n• Te-sæt\n• Hyggesokker"; }, listEvents: async () => [] };
  const a = await birthdayCron({ FNUG }, { day: "2027-03-12", hm: "09:05" }, deps);
  assert.equal(a.length, 1);
  assert.match(a[0].title, /Om 5 dage: Tania/);
  assert.match(a[0].body, /Te-sæt/);
  assert.match(asked, /strik og god te/);
  assert.equal((await birthdayCron({ FNUG }, { day: "2027-03-12", hm: "09:05" }, deps)).length, 0);
  assert.equal((await birthdayCron({ FNUG }, { day: "2027-03-12", hm: "14:00" }, deps)).length, 0);
});

test("fødselsdag: også fra kalenderen", async () => {
  const FNUG = kv({ memory: "[]" });
  const a = await birthdayCron({ FNUG }, { day: "2027-06-03", hm: "09:00" }, { listEvents: async () => [{ id: "e1", title: "Birnas fødselsdag" }] });
  assert.equal(a.length, 1);
  assert.match(a[0].title, /Birnas/);
});
