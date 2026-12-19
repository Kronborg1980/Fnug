import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv, mockFetch } from "./helpers.mjs";
import { priceSummary } from "../extras.mjs";

test("strømprisen er hele prisen fra Growatt-appen, når Fnug er koblet på", async () => {
  const h = Math.floor(Date.now() / 3600000) * 3600000;
  const points = [0, 1, 2, 3].map((i) => ({ time: new Date(h + i * 3600000).toISOString(), ore: 130 - i * 4, spotOre: 106 - i * 4 }));
  const f = mockFetch([
    { match: /\/api\/full-prices/, reply: () => ({ ok: true, points }) },
    { match: /price-forecast/, reply: () => assert.fail("spot-prognosen skal ikke bruges") },
  ]);
  try {
    const s = await priceSummary(makeEnv({ GROWATT_APP_KEY: "fnug1.key" }));
    assert.equal(s.now.ore, 130);
    assert.match(s.unit, /hele prisen/);
  } finally { f.restore(); }
});
