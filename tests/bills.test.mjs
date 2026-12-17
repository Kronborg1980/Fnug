import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanBills, billsReport, mergeBills, billsMessage, billsScan, toDkk } from "../bills.mjs";

const B = (vendor, amount, date, kind = "abonnement", period = null, cur = "DKK") => ({ id: vendor + date, vendor, amount, currency: cur, date, kind, period });

test("rydder AI-fund op", () => {
  const r = cleanBills([{ n: 0, vendor: "Netflix", amount: "149", currency: "dkk", date: "2026-12-03", kind: "abonnement", period: "måned" }, { vendor: "X", amount: -1, date: "2026-12-01" }, { vendor: "Y", amount: 5, date: "igår" }], [{ id: "m1" }]);
  assert.equal(r.length, 1); assert.equal(r[0].id, "m1"); assert.equal(r[0].currency, "DKK");
});
test("finder abonnementer, prisstigning og fornyelse", () => {
  const items = [
    B("Netflix", 129, "2026-10-03"), B("Netflix", 129, "2026-11-03"), B("Netflix", 149, "2026-12-03"),
    B("Spotify", 119, "2026-11-10", "abonnement", "måned"),
    B("Antivirus", 499, "2026-01-02", "regning", "år"),
    B("Elgiganten", 2999, "2026-12-05", "køb"),
  ];
  const r = billsReport(items, "2026-12-17");
  assert.ok(r.subs.find((x) => x.vendor === "Netflix"));
  assert.ok(!r.subs.find((x) => x.vendor === "Elgiganten"), "engangskøb er ikke abonnement");
  assert.equal(r.rises[0].vendor, "Netflix"); assert.equal(r.rises[0].to, 149);
  assert.equal(r.renewals[0].vendor, "Antivirus");
  assert.ok(r.perMonth > 250 && r.perMonth < 320, "pr. md " + r.perMonth);
  assert.match(billsMessage(r).body, /Netflix er steget/);
});
test("sammenfletning og valuta", () => {
  const m = mergeBills([B("A", 1, "2025-01-01")], [B("B", 2, "2026-12-01")], "2026-12-17");
  assert.deepEqual(m.map((x) => x.vendor), ["B"]);
  assert.equal(toDkk(10, "EUR"), 74.6);
});
test("scan sender kun nye mails til AI'en og gemmer læste", async () => {
  const kv = new Map(); const env = { FNUG: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => kv.set(k, v) } };
  let asked = 0;
  const deps = { mailList: async () => [{ id: "a", from: "Netflix <x@netflix.com>", subject: "Kvittering", snippet: "149 kr" }, { id: "b", from: "Nyhed", subject: "Tilbud" }], ai: async () => { asked++; return JSON.stringify([{ n: 0, vendor: "Netflix", amount: 149, currency: "DKK", date: "2026-12-03", kind: "abonnement", period: "måned" }]); } };
  const r1 = await billsScan(env, "2026-12-17", deps, { force: true });
  assert.equal(r1.items.length, 1); assert.equal(asked, 1);
  await billsScan(env, "2026-12-17", deps, { force: true });
  assert.equal(asked, 1, "ingen nye mails → ingen AI");
});
