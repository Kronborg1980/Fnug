import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./helpers.mjs";
import { shopArea, inDenmark } from "../shop.mjs";

test("tilbud: på Færøerne bruges hjemmet, i Danmark din placering", async () => {
  const env = makeEnv({});
  await env.FNUG.put("home:loc", JSON.stringify({ lat: 57.46, lon: 9.98 }));
  await env.FNUG.put("loc:last", JSON.stringify({ lat: 62.01, lon: -6.77 })); // Tórshavn
  assert.deepEqual(await shopArea(env), { lat: 57.46, lon: 9.98, name: "hjemme" });
  await env.FNUG.put("loc:last", JSON.stringify({ lat: 55.68, lon: 12.57 })); // København
  assert.equal((await shopArea(env)).name, "din placering");
  await env.FNUG.put("shop:area", JSON.stringify({ lat: 56.1, lon: 10.2, name: "Aarhus" }));
  assert.equal((await shopArea(env)).name, "Aarhus", "valgt område vinder altid");
  assert.ok(inDenmark(57.46, 9.98)); assert.ok(!inDenmark(62.01, -6.77));
});
