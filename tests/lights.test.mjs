import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { controlLights, pickLights, normalizeLightInput } from "../lights.mjs";
import { makeEnv, mockFetch } from "./helpers.mjs";

let fm;
afterEach(() => fm && fm.restore());

const devices = [
  { sku: "H6001", device: "AA", deviceName: "Stue loftslys", capabilities: [{ instance: "powerSwitch" }] },
  { sku: "H6002", device: "BB", deviceName: "Køkken strip", capabilities: [{ instance: "powerSwitch" }] },
  { sku: "H5000", device: "CC", deviceName: "Sensor", capabilities: [{ instance: "temp" }] },
];
const routes = () => [
  { match: /user\/devices/, reply: () => ({ code: 200, data: devices }) },
  { match: /device\/control/, reply: () => ({ code: 200, msg: "success" }) },
];

test("rum matcher på navn, 'alt' tager alle", () => {
  assert.equal(pickLights(devices, "stuen").length, 1);
  assert.equal(pickLights(devices, "alt").length, 3);
  assert.equal(pickLights(devices, "garage").length, 0);
});

test("dæmp kræver 1-100", () => {
  assert.throws(() => normalizeLightInput({ action: "dim", brightness: 0 }));
  assert.throws(() => normalizeLightInput({ action: "dim" }));
  assert.throws(() => normalizeLightInput({ action: "blink" }));
  assert.equal(normalizeLightInput({ action: "dim", brightness: 50 }).brightness, 50);
});

test("slukker kun lys i stuen", async () => {
  fm = mockFetch(routes());
  const msg = await controlLights(makeEnv({ GOVEE_API_KEY: "k" }), { action: "off", room: "stuen" });
  const ctl = fm.calls.filter((c) => /device\/control/.test(c.url));
  assert.equal(ctl.length, 1);
  assert.equal(JSON.parse(ctl[0].opts.body).payload.device, "AA");
  assert.equal(ctl[0].opts.headers["Govee-API-Key"], "k");
  assert.match(msg, /slukket/);
});

test("dæmper til 50%", async () => {
  fm = mockFetch(routes());
  const msg = await controlLights(makeEnv({ GOVEE_API_KEY: "k" }), { action: "dim", room: "køkkenet", brightness: 50 });
  assert.match(msg, /50%/);
  assert.equal(fm.calls.filter((c) => /device\/control/.test(c.url)).length, 2);
});

test("mangler nøgle eller rum giver fejl", async () => {
  fm = mockFetch(routes());
  await assert.rejects(controlLights(makeEnv(), { action: "on" }), /GOVEE_API_KEY/);
  await assert.rejects(controlLights(makeEnv({ GOVEE_API_KEY: "k" }), { action: "on", room: "garage" }), /ingen lys/);
});
