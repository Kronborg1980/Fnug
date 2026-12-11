import test from "node:test";
import assert from "node:assert/strict";
import { selfTest } from "../selftest.mjs";

function kv(init = {}) {
  const m = new Map(Object.entries(init)); let writes = 0;
  return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { writes++; m.set(k, v); }, delete: async (k) => m.delete(k), writes: () => writes };
}

test("selvtest: rapporterer hver del og skriver intet", async () => {
  const FNUG = kv({ "smshook:key": "x", "shop:area": JSON.stringify({ lat: 57.5, lon: 9.9, name: "Hirtshals" }) });
  const env = { FNUG, GEMINI_API_KEY: "k", GOVEE_API_KEY: "g" };
  const r = await selfTest(env, {
    unseal: async (_e, x) => x,
    fetch: async () => ({ ok: true }),
    lightsPanel: async () => ({ items: [{ on: true }, { on: false }] }),
    searchOffers: async () => [{ title: "Mælk" }],
  });
  const by = Object.fromEntries(r.results.map((x) => [x.name, x]));
  assert.equal(by["AI (Gemini)"].ok, true);
  assert.equal(by["Govee"].msg, "2 lys · 1 tændt");
  assert.equal(by["SMS fra MacroDroid"].ok, null);
  assert.equal(by["Browser"].ok, false);
  assert.match(by["Tilbud (eTilbudsavis)"].msg, /Hirtshals/);
  assert.equal(FNUG.writes(), 0);
});

test("selvtest: en fejlende del vælter ikke resten", async () => {
  const env = { FNUG: kv(), GEMINI_API_KEY: "k", GOVEE_API_KEY: "g", BROWSER: {} };
  const r = await selfTest(env, {
    unseal: async (_e, x) => x,
    fetch: async () => ({ ok: false, status: 401 }),
    lightsPanel: async () => { throw new Error("Govee nede"); },
    puppeteer: { launch: async () => ({ newPage: async () => ({ goto: async () => {}, title: async () => "Example" }), close: async () => {} }) },
  });
  const by = Object.fromEntries(r.results.map((x) => [x.name, x]));
  assert.equal(by["Govee"].ok, false);
  assert.equal(by["Govee"].msg, "Govee nede");
  assert.equal(by["Browser"].ok, true);
  assert.equal(by["AI (Gemini)"].msg, "Fejl 401");
});
