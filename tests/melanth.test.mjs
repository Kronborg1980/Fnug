import { test } from "node:test";
import assert from "node:assert/strict";
import { melList, melControl, melText } from "../melcloud.mjs";
import { anthStatus, anthControl, anthShape, md5 } from "../anthbot.mjs";

function kv(init = {}) {
  const m = new Map(Object.entries(init)); let w = 0;
  return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { w++; m.set(k, v); }, writes: () => w, m };
}
const res = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

test("MELCloud: logger ind, finder enheden i etagerne og viser status", async () => {
  const env = { FNUG: kv(), MELCLOUD_EMAIL: "a", MELCLOUD_PASSWORD: "b" };
  const calls = [];
  const f = async (url, o = {}) => {
    calls.push(url);
    if (url.endsWith("/Login/ClientLogin")) return res({ LoginData: { ContextKey: "KEY" } });
    assert.equal(o.headers["X-MitsContextKey"], "KEY");
    return res([{ Structure: { Devices: [], Areas: [], Floors: [{ Devices: [{ DeviceID: 7, BuildingID: 3, DeviceName: "Stue", Device: { DeviceType: 0, Power: true, OperationMode: 1, RoomTemperature: 20.5, SetTemperature: 22, OutdoorTemperature: -2 } }], Areas: [] }] } }]);
  };
  const list = await melList(env, f);
  assert.equal(list.length, 1);
  assert.match(melText(list[0]), /Stue: tændt \(varme\) · inde 20,5°, sat til 22° · ude -2°/);
  assert.equal(env.FNUG.writes(), 1);
  await melList(env, f);
  assert.equal(calls.filter((u) => u.includes("Login")).length, 1); // nøglen genbruges
});

test("MELCloud: 'varmere' sætter temperatur + flag og tænder", async () => {
  const env = { FNUG: kv({ "mel:token": "KEY" }), MELCLOUD_EMAIL: "a", MELCLOUD_PASSWORD: "b" };
  let sent = null;
  const f = async (url, o = {}) => {
    if (url.includes("ListDevices")) return res([{ Structure: { Devices: [{ DeviceID: 7, BuildingID: 3, DeviceName: "Stue", Device: { DeviceType: 0 } }], Areas: [], Floors: [] } }]);
    if (url.includes("Device/Get")) return res({ DeviceType: 0, Power: false, SetTemperature: 21, EffectiveFlags: 0 });
    if (url.includes("SetAta")) { sent = JSON.parse(o.body); return res(sent); }
  };
  const r = await melControl(env, { action: "warmer", value: 2 }, f);
  assert.equal(r.did, "sat til 23°");
  assert.equal(sent.SetTemperature, 23);
  assert.equal(sent.Power, true);
  assert.equal(sent.EffectiveFlags, 0x05);
  assert.equal(sent.HasPendingCommand, true);
});

test("MELCloud: luft/vand bruger store flag korrekt", async () => {
  const env = { FNUG: kv({ "mel:token": "KEY" }), MELCLOUD_EMAIL: "a", MELCLOUD_PASSWORD: "b" };
  let sent = null;
  const f = async (url, o = {}) => {
    if (url.includes("ListDevices")) return res([{ Structure: { Devices: [{ DeviceID: 1, BuildingID: 2, DeviceName: "Hus", Device: { DeviceType: 1 } }], Areas: [], Floors: [] } }]);
    if (url.includes("Device/Get")) return res({ DeviceType: 1, Power: true, SetTemperatureZone1: 20 });
    if (url.includes("SetAtw")) { sent = JSON.parse(o.body); return res(sent); }
  };
  await melControl(env, { action: "temp", value: 22.3 }, f);
  assert.equal(sent.SetTemperatureZone1, 22.5);
  assert.equal(sent.EffectiveFlags, 0x200000080);
});

test("Anthbot: md5 som appen", () => {
  assert.equal(md5("abc"), "900150983cd24fb0d6963f7d28e17f72");
});

test("Anthbot: status læses fra skyggen", () => {
  assert.deepEqual(anthShape({ robot_sta: { value: "globalmowing" }, elec: { value: 76 } }), { status: "klipper", raw: "globalmowing", battery: 76, error: null });
  assert.equal(anthShape({ mode: { value: 5 } }).status, "kører hjem");
  assert.equal(anthShape({ robot_sta: "charge", error: { value: 1 } }).error, "lavt batteri");
});

function anthFake(log) {
  return async (url, o = {}) => {
    log.push([url, o.body]);
    if (url.endsWith("/api/v1/login")) return res({ code: 0, data: { access_token: "T" } });
    if (url.endsWith("/device/bind/list")) return res({ code: 0, data: [{ sn: "SN1", alias: "Forhave" }, { sn: "SN2", alias: "Baghave" }] });
    if (url.endsWith("/iot/sts/arn")) { const b = JSON.parse(o.body); assert.match(b.verification_token, /^[0-9a-f]{32}\d{10}$/); return res({ code: 0, data: { access_key_id: "AK", secret_access_key: "SK", session_token: "ST", region_name: "eu-central-1", endpoint: "x-ats.iot.eu-central-1.amazonaws.com", expiration: Math.floor(Date.now() / 1000) + 3600 } }); }
    if (url.includes("/shadow?name=property")) { assert.match(o.headers.Authorization, /^AWS4-HMAC-SHA256 Credential=AK\//); return res({ state: { reported: { robot_sta: { value: "charge" }, elec: { value: 100 } } } }); }
    if (url.includes("/topics/")) return res({ message: "OK" });
    throw new Error("uventet " + url);
  };
}

test("Anthbot: logger ind, henter klippere og status", async () => {
  const env = { FNUG: kv(), ANTHBOT_USER: "u", ANTHBOT_PASSWORD: "p" };
  const log = [];
  const list = await anthStatus(env, anthFake(log));
  assert.equal(list.length, 2);
  assert.equal(list[0].status, "lader");
  assert.equal(list[0].battery, 100);
  assert.equal(JSON.parse(log[0][1]).areaCode, "45");
});

test("Anthbot: start sender app_state + mow_start til den rigtige klipper", async () => {
  const env = { FNUG: kv(), ANTHBOT_USER: "u", ANTHBOT_PASSWORD: "p" };
  const log = [];
  const msg = await anthControl(env, { action: "start", name: "bag" }, anthFake(log));
  assert.match(msg, /Baghave starter/);
  const pubs = log.filter(([u]) => u.includes("/topics/"));
  assert.equal(pubs.length, 2);
  assert.match(pubs[0][0], /%24aws%2Fthings%2FSN2%2Fshadow%2Fname%2Fservice%2Fupdate/);
  assert.deepEqual(JSON.parse(pubs[1][1]), { state: { desired: { cmd: "mow_start", data: 1 } } });
  const dock = []; await anthControl(env, { action: "dock" }, anthFake(dock));
  assert.deepEqual(dock.filter(([u]) => u.includes("/topics/")).map(([, b]) => JSON.parse(b).state.desired), [{ cmd: "charge_start" }, { cmd: "charge_start" }]);
});
