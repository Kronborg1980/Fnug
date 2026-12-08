import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { tideTimes, findTideExtremes } from "../extras.mjs";
import { makeEnv, mockFetch } from "./helpers.mjs";

let fm;
afterEach(() => fm && fm.restore());

test("finder høj- og lavvande", () => {
  const times = [], h = [];
  for (let i = 0; i < 48; i++) { times.push(new Date(Date.UTC(2030, 0, 1, i)).toISOString().slice(0, 16)); h.push(Math.cos((2 * Math.PI * i) / 12.4)); }
  const e = findTideExtremes(times, h);
  assert.ok(e.length >= 6);
  assert.equal(e[0].type, "lav");
});

test("get_tides henter dagens tidevand for Tórshavn", async () => {
  const times = [], h = [];
  for (let i = 0; i < 72; i++) { times.push(new Date(Date.UTC(2030, 0, i < 24 ? 0 : i < 48 ? 1 : 2, i % 24)).toISOString().slice(0, 16)); h.push(Math.sin((2 * Math.PI * i) / 12.4)); }
  fm = mockFetch([{ match: /marine-api\.open-meteo\.com/, reply: () => ({ hourly: { time: times, sea_level_height_msl: h } }) }]);
  const r = await tideTimes(makeEnv(), { place: "Torshavn", date: "2030-01-01" });
  assert.equal(r.place, "Tórshavn");
  assert.ok(r.tides.length >= 3);
  assert.ok(r.tides.every((t) => t.time.startsWith("2030-01-01")));
  assert.match(fm.calls[0].url, /latitude=62\.01/);
});

test("get_tides: ukendt sted og fejl giver pæn besked", async () => {
  assert.match((await tideTimes(makeEnv(), { place: "Paris" })).error, /kender ikke/);
  fm = mockFetch([{ match: /marine-api/, reply: () => new Response("nej", { status: 500 }) }]);
  assert.match((await tideTimes(makeEnv(), {})).error, /Kunne ikke/);
});
