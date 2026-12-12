import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyMail, mergeParcels, parcelCron } from "../parcels.mjs";

function kv(init = {}) {
  const m = new Map(Object.entries(init)); let w = 0;
  return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { w++; m.set(k, v); }, writes: () => w };
}
const M = (from, subject, snippet = "", id = Math.random().toString(36)) => ({ id, from, subject, snippet });

test("pakker: kender status og fragtfirma", () => {
  assert.equal(classifyMail(M("PostNord <no-reply@postnord.dk>", "Din pakke leveres i dag")).status, "today");
  assert.equal(classifyMail(M("GLS", "Pakke klar til afhentning i pakkeshop")).status, "pickup");
  assert.equal(classifyMail(M("Zalando <info@zalando.dk>", "Din ordre er afsendt", "Din pakke er på vej med DAO")).carrier, "DAO");
  assert.equal(classifyMail(M("Nyhedsbrev", "Vi er på vej mod jul – 20% rabat")), null);
});

test("pakker: flere mails om samme pakke → nyeste status", () => {
  const list = mergeParcels([
    M("PostNord", "Pakke 00370712345678901234 er på vej"),
    M("PostNord", "Pakke 00370712345678901234 leveres i dag"),
    M("Bring", "Din pakke er leveret"),
  ]);
  assert.equal(list.length, 2);
  assert.equal(list.find((p) => p.carrier === "PostNord").status, "today");
});

test("pakker: besked én gang ved 'i dag', stille om natten og når slået fra", async () => {
  const FNUG = kv();
  const deps = { mailList: async () => [M("PostNord", "Din pakke leveres i dag", "", "a1")] };
  const a = await parcelCron({ FNUG }, { hm: "09:00" }, deps);
  assert.equal(a.length, 1);
  assert.match(a[0].body, /PostNord.*kommer i dag/);
  assert.equal((await parcelCron({ FNUG }, { hm: "09:30" }, deps)).length, 0);
  assert.equal(FNUG.writes(), 2);
  assert.equal((await parcelCron({ FNUG: kv() }, { hm: "23:00" }, deps)).length, 0);
  assert.equal((await parcelCron({ FNUG: kv({ "set:parcels": "off" }) }, { hm: "09:00" }, deps)).length, 0);
});
