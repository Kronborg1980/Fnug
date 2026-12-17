import { test } from "node:test";
import assert from "node:assert/strict";
import { addParcels, looksLikeTracking, parse17, parse24, trackCron, trackUrl, TRACK_KEY } from "../track.mjs";
import { classifyMail } from "../parcels.mjs";

const mkEnv = (extra = {}) => { const kv = new Map(); const env = { ...extra, writes: 0, FNUG: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { env.writes++; kv.set(k, v); } } }; return env; };
const json = (o) => ({ ok: true, json: async () => o });

test("kun rigtige trackingnumre – ikke Gmail-id'er", () => {
  assert.ok(looksLikeTracking("00370712345678901234"));
  assert.ok(!looksLikeTracking("18c2f9a1b2c3d4e5".toUpperCase().slice(0, 8)));
  assert.equal(classifyMail({ id: "18c2f9a1b2c3d4e5", from: "GLS", subject: "Din pakke er på vej", snippet: "" }).track, null);
  const r = addParcels([], [{ track: "12345678901", carrier: "GLS", status: "onway" }, { track: null, id: "18c2f9a1b2c3d4e5" }]);
  assert.equal(r.added.length, 1);
});
test("læser 17TRACK og GLS", () => {
  const a = parse17({ data: { accepted: [{ number: "rr123", track_info: { latest_status: { status: "OutForDelivery" }, latest_event: { description: "Ude til levering", location: "Hjørring" } } }] } });
  assert.equal(a.RR123.status, "today"); assert.equal(a.RR123.where, "Hjørring");
  assert.equal(parse24({ data: { trackings: [{ shipment: { statusMilestone: "available_for_pickup" }, events: [{ status: "Klar i pakkeshop", location: "Hjørring" }] }] } }).status, "pickup");
  assert.match(trackUrl("PostNord", "AB 1"), /postnord.*AB%201/);
});
test("følger pakken via Ship24 og siger til når status skifter – kun én gang", async () => {
  const env = mkEnv({ SHIP24_KEY: "k" });
  await env.FNUG.put(TRACK_KEY, JSON.stringify(addParcels([], [{ track: "00370712345678901234", carrier: "PostNord", from: "Zalando", status: "onway" }]).list));
  let ms = "out_for_delivery"; const urls = [];
  const fetch = async (u, o) => { urls.push(u); assert.equal(o.headers.Authorization, "Bearer k"); return json({ data: { trackings: [{ shipment: { statusMilestone: ms }, events: [{ status: "Ude til levering", location: "Hjørring" }] }] } }); };
  const r1 = await trackCron(env, { fetch });
  assert.equal(r1.msgs.length, 1); assert.match(r1.msgs[0].body, /kommer i dag.*Hjørring/); assert.match(urls[0], /trackers\/track$/);
  assert.equal((await trackCron(env, { fetch })).msgs.length, 0); // under 2 timer → ingen nye kald
  ms = "delivered";
  const r3 = await trackCron(env, { fetch }, Date.now() + 3 * 3600e3);
  assert.match(r3.msgs[0].title, /leveret/); assert.match(urls.at(-1), /search\/00370712345678901234\/results/);
});
test("uden nøgle spørges ingen – Fnug bruger kun fragtmails", async () => {
  const env = mkEnv();
  await env.FNUG.put(TRACK_KEY, JSON.stringify([{ num: "00370712345678901234", carrier: "PostNord", status: "onway", added: Date.now(), at: Date.now(), checked: 0 }]));
  let calls = 0;
  const r = await trackCron(env, { fetch: async () => { calls++; return json({}); } });
  assert.equal(calls, 0); assert.equal(r.msgs.length, 0);
});
