import { test } from "node:test";
import assert from "node:assert/strict";
import { makePlan, shopAdd, shopGet, shopCompare, setShopArea } from "../shop.mjs";
import { makeEnv } from "./helpers.mjs";

const o = (store, price, title = "x") => ({ store, price, title, size: "", till: "2026-12-14" });

test("indkøb: tilføj uden dubletter", async () => {
  const env = makeEnv();
  await shopAdd(env, ["Mælk", "æg"]);
  const r = await shopAdd(env, "mælk, kaffe og smør");
  assert.deepEqual(r.added, ["kaffe", "smør"]);
  assert.equal((await shopGet(env)).length, 4);
});

test("indkøb: én butik vs. to butikker", () => {
  const items = ["mælk", "kaffe", "æg"];
  const picks = { mælk: [o("Netto", 10), o("Rema", 9)], kaffe: [o("Netto", 40), o("Lidl", 20)], æg: [o("Rema", 25)] };
  const p = makePlan(items, picks);
  assert.equal(p.one.found, 2);
  assert.ok(p.two, "to butikker er besværet værd (flere varer / sparer meget)");
  assert.equal(p.two.found, 3);
  assert.deepEqual(p.missing, []);
});

test("indkøb: sammenligning bruger ugens tilbud og AI'ens valg af rigtige varer", async () => {
  const env = makeEnv();
  await setShopArea(env, { lat: 57.59, lon: 9.96, name: "Hirtshals" });
  await shopAdd(env, ["mælk", "kaffe"]);
  const fake = async (u) => {
    const q = decodeURIComponent(new URL(u).searchParams.get("query"));
    const data = q === "mælk"
      ? [{ heading: "Letmælk", branding: { name: "Netto" }, pricing: { price: 9.95 }, run_till: "2099-01-01" }, { heading: "Chokolademælk", branding: { name: "Rema 1000" }, pricing: { price: 5 }, run_till: "2099-01-01" }]
      : [{ heading: "Kaffe 400 g", branding: { name: "Rema 1000" }, pricing: { price: 35 }, run_till: "2099-01-01" }];
    return new Response(JSON.stringify(data));
  };
  const r = await shopCompare(env, { fetch: fake, liteJSON: async () => ({ m: { 0: [0], 1: [0] } }) });
  assert.equal(r.area, "Hirtshals");
  const all = [...(r.plan.two ? Object.values(r.plan.two.by) : Object.values(r.plan.one.by))].flat();
  assert.ok(all.some((x) => x.title === "Letmælk"), "chokolademælk er ikke mælk");
  assert.ok(!all.some((x) => x.title === "Chokolademælk"));
});

test("butikker i nærheden: kun dem med koordinater", async () => {
  const { nearbyStores } = await import("../shop.mjs");
  const FNUG = { get: async (k) => (k === "shop:area" ? JSON.stringify({ lat: 57.59, lon: 9.96, name: "Hirtshals" }) : null) };
  const stores = await nearbyStores({ FNUG }, async (url) => {
    assert.match(url, /stores\?r_lat=57.59/);
    return { ok: true, json: async () => [{ id: 1, branding: { name: "Netto" }, latitude: 57.5, longitude: 9.9 }, { id: 2, dealer: { name: "Rema" }, latitude: null }] };
  });
  assert.deepEqual(stores.map((s) => s.name), ["Netto"]);
});
